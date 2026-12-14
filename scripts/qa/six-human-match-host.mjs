import { join } from 'node:path'
import { mkdirSync, lstatSync, realpathSync } from 'node:fs'
import { createHumanPvpQueue } from './six-human-queue.mjs'
import { openHumanPvpRoom } from './six-human-pvp.mjs'
import { openRankedAiPvpRoom } from './six-human-ranked-room.mjs'

// HUMAN_PVP_QA_ONLY. This wraps the exact match result; it has no web audience or identity fallback.
export function openMatchedHumanPvp({ enabled=false, db, lookup, directory, turnMs=30000, fallback=null, deadlineMirror=null, maxWaitMs, rankReview=null, scheduler={} }={}) {
  if (!enabled || process.env.NODE_ENV!=='development' || typeof directory!=='string')
    throw Error('human PvP QA disabled')
  mkdirSync(directory,{recursive:true})
  if (lstatSync(directory).isSymbolicLink()) throw Error('Room storage must be a local directory')
  const root=realpathSync(directory)
  const {clock=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}=scheduler
  const rankedLookup=(account,ids)=>{
    const profile=lookup(account,ids)
    if(!profile||!rankReview)return profile
    return {...profile,rank:rankReview.rankFor(profile.season,account)??profile.rank}
  }
  const queue=createHumanPvpQueue(db,{lookup:rankedLookup,fallback,deadlineMirror,maxWaitMs,clock})
  const rooms=new Map(),timers=new Map(),notices=new Map()
  const load=battleId=>{
    if(!/^[0-9a-f-]{36}$/.test(battleId)) throw Error('Non-server QA room ID')
    if(rooms.has(battleId)) return rooms.get(battleId)
    const entry=queue.loadAdmission(battleId)
    if(entry?.opponentKind==='ranked-ai'){
      if(!fallback&&!deadlineMirror)throw Error('Ranked AI only available with approved host configuration')
      const room=openRankedAiPvpRoom({enabled:true,admission:entry,filename:join(root,battleId+'.sqlite'),turnMs})
      rooms.set(battleId,room)
      return room
    }
    if(!entry || entry.player.role!=='human' || entry.enemy.role!=='human' ||
        entry.player.account===entry.enemy.account) throw Error('Missing human admission')
    const pets=['player','enemy'].flatMap(side=>entry[side].pets.map(({hp,speed,skills},slot)=>({
      id:side+slot,side,hp,max:hp,speed,skills,shield:0,
    })))
    const room=openHumanPvpRoom({enabled:true,accounts:[entry.player.account,entry.enemy.account],
      roomId:battleId, state:{pets,energy:{player:45,enemy:45}}, filename:join(root,battleId+'.sqlite'),turnMs})
    rooms.set(battleId,room)
    return room
  }
  const clear=account=>{clearTimer(timers.get(account));timers.delete(account)}
  const schedule=(account,expiresAt,atExpiry=false)=>{
    clear(account)
    if(!fallback&&!deadlineMirror)return
    const at=atExpiry||deadlineMirror?expiresAt:expiresAt-(maxWaitMs??120000)+fallback.afterMs+1
    const timer=setTimer(()=>{
      if(timers.get(account)!==timer)return
      timers.delete(account)
      if(clock()<at){schedule(account,expiresAt,atExpiry);return}
      try {
        const result=queue.settle(account)
        if(result.status==='matched'){notices.delete(account);load(result.battleId)}
        else if(result.status==='no-match'){
          if(deadlineMirror||result.reason==='QUEUE_EXPIRED')notices.delete(account)
          else{notices.set(account,result);schedule(account,expiresAt,true)}
        } else if (result.status==='waiting'&&(!atExpiry||deadlineMirror)) schedule(account,expiresAt,true)
      } catch { /* A later poll or host restart can still recover the durable admission. */ }
    },Math.max(1,at-clock()))
    timer.unref();timers.set(account,timer)
  }
  // Restoring the host also restores running timeouts even if both players are disconnected.
  try { for(const battle of queue.activeBattles()) load(battle) }
  catch (err) { for(const room of rooms.values()) room.close(); throw err }
  for(const waiting of queue.waitingEntries())schedule(waiting.account,waiting.expiresAt)
  const choose=(account, fn)=>{
    const found=queue.status(account)
    if(!found.ok)return {status:401,value:found}
    if(found.status!=='matched')return {status:409,value:{code:'MATCH_NOT_READY'}}
    return fn(load(found.battleId))
  }
  function viewed(account){
    const snap=choose(account,room=>room.snapshot(account))
    if(snap.status!==200)return snap
    const mirror=deadlineMirror&&queue.loadAdmission(snap.value.battleId)?.mirror===true
    const v=mirror?{...snap.value,mirror:true}:snap.value
    if(!rankReview)return {...snap,value:v}
    let rankReceipt=null
    if(v.outcome!==null){
      const settled=rankReview.inspect(v.battleId)
      if(settled.status==='ranked')rankReceipt=settled.report.rank.find(r=>r.side===v.side)??null
    }
    return {...snap,value:{...v,qaRank:true,rankReceipt}}
  }
  return {
    arenaSelection(account){
      const paired=queue.status(account)
      if(!paired?.battleId)return null
      const admission=queue.loadAdmission(paired.battleId)
      return admission?{battleId:admission.battleId,season:admission.season,mapVersion:admission.mapVersion}:null
    },
    join(account,request){
      notices.delete(account)
      const queued=queue.join(account,request)
      if(queued.ok&&queued.status==='matched'){clear(account);load(queued.battleId)}
      else if(queued.status==='waiting')schedule(account,queued.expiresAt)
      return queued
    },
    status(account){
      let live=queue.status(account)
      if(deadlineMirror&&live.status==='waiting'&&live.expiresAt<=clock()){
        live=queue.settle(account)
        if(live.status==='matched'){clear(account);load(live.battleId)}
        else if(live.status==='no-match')live={ok:true,status:'idle',reason:live.reason}
      }
      return {...(live.status==='waiting'?notices.get(account)??live:live),fallbackEnabled:!!fallback,...(deadlineMirror?{mirrorEnabled:true}:{})}
    },
    cancel(account){clear(account);notices.delete(account);return queue.cancel(account)},
    leave(account,battleId){
      const current=queue.status(account)
      if(!current.ok)return {status:401,value:current}
      if(current.status!=='matched'||current.battleId!==battleId)return {status:409,value:{code:'ROOM_BINDING_CHANGED'}}
      const condition=load(current.battleId).snapshot(account)
      if(condition.status!==200)return condition
      if(!['player','enemy','draw'].includes(condition.value.outcome))return {status:409,value:{code:'ROOM_STILL_ACTIVE'}}
      if(rankReview)rankReview.inspect(current.battleId)
      if(queue.releaseActor(account,current.battleId)!==1)return {status:409,value:{code:'ROOM_BINDING_CHANGED'}}
      return {status:200,value:{status:'idle'}}
    },
    snapshot:viewed,
    draft:(account,body)=>choose(account,room=>room.draft(account,body)),
    confirm:(account,body)=>choose(account,room=>room.confirm(account,body)),
    close(){for(const account of timers.keys())clear(account);for(const room of rooms.values()) room.close();rooms.clear()},
  }
}
