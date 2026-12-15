import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { startPvpQaLobby } from './six-pvp-qa-lobby.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production','QA must not use a production environment')
process.env.NODE_ENV='development'
const humanPriority=process.argv.includes('--human-priority')
const playBattles=humanPriority||process.argv.includes('--battles')
const accounts=Array.from({length:300},(_,i)=>'synthetic-capacity-'+i)
const cookies=new Map(accounts.map(a=>[a,'qa_capacity='+randomUUID()]))
const byCookie=new Map(accounts.map(a=>[cookies.get(a),a]))
const ownTeam=account=>[0,1,2].map(slot=>account+'-pet-'+slot)
const lookup=(account,team)=>byAccount.has(account)&&team.length===3&&team.every(id=>ownTeam(account).includes(id))?{
 season:'qa-capacity',ruleVersion:'qa-capacity-v1',band:'SILVER',rank:1100,
 pets:team.map((id,i)=>({id,template:'qa-template-'+i,profileVersion:'v1',hp:37,speed:60-i,skills:['hit',['cleave','heal','ward'][i]]})),
}:null
const byAccount=new Set(accounts)
const summarize=samples=>{
 const sorted=samples.toSorted((a,b)=>a-b)
 return {requests:sorted.length,p50Ms:Math.round(sorted[Math.ceil(sorted.length*.5)-1]),p95Ms:Math.round(sorted[Math.ceil(sorted.length*.95)-1]),maxMs:Math.round(sorted.at(-1))}
}

async function wave(count){
 const directory=await mkdtemp(join(tmpdir(),'mojing-pvp-capacity-'))
 let app, mirrorSelections=0
 const listen=()=>startPvpQaLobby({enabled:true,accounts,lookupAccount:cookie=>byCookie.get(cookie)??null,
   lookup,ownTeam,lookupTarget:()=>null,readOwnContactCode:()=>null,directory,maxWaitMs:humanPriority?20_000:90_000,
   ...(humanPriority?{deadlineMirror:{waitMs:20000,select:p=>{mirrorSelections++;return {...p,approved:true,pets:ownTeam("synthetic-mirror").map(id=>({id,template:"qa-template-0",profileVersion:"v1",hp:37,speed:60,skills:["hit"]}))}}}}:{})})
 try{
  app=await listen()
  assert.equal(new URL(app.origin).hostname,'127.0.0.1')
  const actors=accounts.slice(0,count), timings={}
  const waveStart=performance.now()
  async function call(phase,actor,path,body){
   const start=performance.now()
   const response=await fetch(app.origin+path,{
    method:body===undefined?'GET':'POST',headers:{Cookie:cookies.get(actor),...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20_000),
   })
   assert.equal(response.status,200,phase)
   const value=await response.json()
   ;(timings[phase]??=[]).push(performance.now()-start)
   return value
  }
  await Promise.all(actors.map(actor=>call('enter',actor,'/lobby/enter',{mode:'ranked'})))
  const joinResults=await Promise.all(actors.map(actor=>call('join',actor,'/pvp/queue',{teamPetIds:ownTeam(actor)})))
  assert.ok(joinResults.every(v=>v.status==='matched'||v.status==='waiting'))
  const reads=await Promise.all(actors.map(actor=>call('queueRead',actor,'/pvp/queue')))
  const rooms=new Map(), waiting=[]
  for(const [i,actor] of actors.entries()){
   const value=reads[i]
   if(value.status==='waiting'){waiting.push(actor);continue}
   assert.equal(value.status,'matched')
   assert.match(value.battleId,/^[0-9a-f-]{36}$/)
   const room=rooms.get(value.battleId)??[]
   room.push({actor,side:value.side})
   rooms.set(value.battleId,room)
  }
  assert.equal(waiting.length,count%2)
  assert.equal(rooms.size,Math.floor(count/2))
  const peers=[]
  for(const [id,room] of rooms){
   assert.deepEqual(room.map(x=>x.side).sort(),['enemy','player'])
   assert.equal(room.length,2)
   for(const actor of room)peers.push({...actor,id})
  }
  const snapshots=await Promise.all(peers.map(peer=>call('snapshot',peer.actor,'/pvp/snapshot')))
  for(let i=0;i<peers.length;i++){
   assert.equal(snapshots[i].battleId,peers[i].id)
   assert.equal(snapshots[i].side,peers[i].side)
   if(humanPriority){assert.notEqual(snapshots[i].opponentKind,'ranked-ai');assert.notEqual(snapshots[i].mirror,true)}
  }
  const repeated=await Promise.all(peers.map(peer=>call('repeatJoin',peer.actor,'/pvp/queue',{teamPetIds:ownTeam(peer.actor)})))
  for(let i=0;i<peers.length;i++)assert.equal(repeated[i].battleId,peers[i].id)

  let played=0, terminal=0, live=snapshots, resumed=0
  if(playBattles)for(let round=0;round<(humanPriority?2:12);round++){
   const batch=peers.flatMap((peer,i)=>live[i].outcome?[]:[{peer,i,view:live[i]}])
   if(!batch.length)break
   const drafts=await Promise.all(batch.map(async({peer,i,view})=>{
    const {battleId,turn,state,side}=view
    const target=state.pets.find(p=>p.side!==side&&p.hp)?.id
    assert(target)
    const actions=state.pets.filter(p=>p.side===side&&p.hp).map(p=>({actor:p.id,move:'hit',target}))
    const reply=await call('draft',peer.actor,'/pvp/draft',{battleId,turn,revision:view.own.revision,actions})
    assert.equal(reply.revision,view.own.revision+1)
    return {peer,i,view,actions,data:{battleId,turn,revision:reply.revision,requestId:randomUUID()}}
   }))
   if(round===0){
    await app.close();app=null;app=await listen()
    assert.equal(new URL(app.origin).hostname,'127.0.0.1')
    await Promise.all(drafts.map(async row=>{
     const result=await call('resume',row.peer.actor,'/lobby/resume',{})
     assert.deepEqual(result,{mode:'ranked',path:'/pvp'})
     const restored=await call('coldDraft',row.peer.actor,'/pvp/snapshot')
     assert.deepEqual([restored.battleId,restored.turn,restored.seq,restored.deadline],
      [row.view.battleId,row.view.turn,row.view.seq,row.view.deadline])
     assert.deepEqual([restored.own.revision,restored.own.actions],[row.data.revision,row.actions])
    }))
    resumed=drafts.length
   }
   const receipts=await Promise.all(drafts.map(row=>call('confirm',row.peer.actor,'/pvp/confirm',row.data)))
   const retries=await Promise.all(drafts.map(row=>call('repeatConfirm',row.peer.actor,'/pvp/confirm',row.data)))
   assert.deepEqual(retries,receipts)
   const after=await Promise.all(drafts.map(row=>call('after',row.peer.actor,'/pvp/snapshot')))
   for(const [i,row] of drafts.entries()){
    const v=after[i]
    assert.equal(v.battleId,row.view.battleId)
    assert.equal(v.seq,row.view.seq+1,'the round settled exactly once')
    assert.equal(v.last.reason,'confirmed')
    live[row.i]=v
   }
   played+=drafts.length/2
   for(const [id] of rooms){
    const room=live.filter(s=>s.battleId===id)
    assert.equal(room.length,2)
    assert.deepEqual([room[0].seq,room[0].outcome,room[0].last],[room[1].seq,room[1].outcome,room[1].last])
   }
  }
  if(humanPriority){assert.equal(played,50);assert.equal(resumed,50);assert.equal(mirrorSelections,0)}
  if(playBattles&&!humanPriority){
   terminal=[...rooms.keys()].filter(id=>live.filter(s=>s.battleId===id).every(s=>s.outcome)).length
   assert.equal(terminal,rooms.size,'every synthetic match completed')
  }

  return {registered:accounts.length,sessions:count,rooms:rooms.size,unmatched:waiting.length,rounds:played,terminal,resumed,mirrorSelections,errors:0,
   durationMs:Math.round(performance.now()-waveStart),http:Object.fromEntries(Object.entries(timings).map(([k,v])=>[k,summarize(v)]))}
 }finally{
  if(app)await app.close()
  const resolved=await realpath(directory)
  assert.equal(dirname(resolved),await realpath(tmpdir()))
  assert.match(basename(resolved),/^mojing-pvp-capacity-/)
  await rm(resolved,{recursive:true,force:true})
 }
}

for(const count of (humanPriority?[50]:[50,75]))console.log(JSON.stringify(await wave(count)))
