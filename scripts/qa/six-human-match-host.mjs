import { join } from 'node:path'
import { mkdirSync, lstatSync, realpathSync } from 'node:fs'
import { createHumanPvpQueue } from './six-human-queue.mjs'
import { openHumanPvpRoom } from './six-human-pvp.mjs'

// HUMAN_PVP_QA_ONLY. This wraps the exact match result; it has no web audience or identity fallback.
export function openMatchedHumanPvp({ enabled=false, db, lookup, directory, turnMs=30000 }={}) {
  if (!enabled || process.env.NODE_ENV!=='development' || typeof directory!=='string')
    throw Error('human PvP QA disabled')
  mkdirSync(directory,{recursive:true})
  if (lstatSync(directory).isSymbolicLink()) throw Error('Room storage must be a local directory')
  const root=realpathSync(directory)
  const queue=createHumanPvpQueue(db,{lookup})
  const rooms=new Map()
  const load=battleId=>{
    if(!/^[0-9a-f-]{36}$/.test(battleId)) throw Error('Non-server QA room ID')
    if(rooms.has(battleId)) return rooms.get(battleId)
    const entry=queue.loadAdmission(battleId)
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
  // Restoring the host also restores running timeouts even if both players are disconnected.
  try { for(const battle of queue.activeBattles()) load(battle) }
  catch (err) { for(const room of rooms.values()) room.close(); throw err }
  const choose=(account, fn)=>{
    const found=queue.status(account)
    if(!found.ok)return {status:401,value:found}
    if(found.status!=='matched')return {status:409,value:{code:'MATCH_NOT_READY'}}
    return fn(load(found.battleId))
  }
  return {
    join(account,request){
      const queued=queue.join(account,request)
      if(queued.ok&&queued.status==='matched') load(queued.battleId)
      return queued
    },
    status:account=>queue.status(account),
    cancel:account=>queue.cancel(account),
    snapshot:account=>choose(account,room=>room.snapshot(account)),
    draft:(account,body)=>choose(account,room=>room.draft(account,body)),
    confirm:(account,body)=>choose(account,room=>room.confirm(account,body)),
    close(){for(const room of rooms.values()) room.close(); rooms.clear()},
  }
}
