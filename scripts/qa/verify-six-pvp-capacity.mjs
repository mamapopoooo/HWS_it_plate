import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { startPvpQaLobby } from './six-pvp-qa-lobby.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production','QA must not use a production environment')
process.env.NODE_ENV='development'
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
 return {requests:sorted.length,p95Ms:Math.round(sorted[Math.ceil(sorted.length*.95)-1]),maxMs:Math.round(sorted.at(-1))}
}

async function wave(count){
 const directory=await mkdtemp(join(tmpdir(),'mojing-pvp-capacity-'))
 let app
 try{
  app=await startPvpQaLobby({enabled:true,accounts,lookupAccount:cookie=>byCookie.get(cookie)??null,
   lookup,ownTeam,lookupTarget:()=>null,readOwnContactCode:()=>null,directory,maxWaitMs:90_000})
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
  }
  const repeated=await Promise.all(peers.map(peer=>call('repeatJoin',peer.actor,'/pvp/queue',{teamPetIds:ownTeam(peer.actor)})))
  for(let i=0;i<peers.length;i++)assert.equal(repeated[i].battleId,peers[i].id)
  return {registered:accounts.length,sessions:count,rooms:rooms.size,unmatched:waiting.length,
   durationMs:Math.round(performance.now()-waveStart),http:Object.fromEntries(Object.entries(timings).map(([k,v])=>[k,summarize(v)]))}
 }finally{
  if(app)await app.close()
  await rm(directory,{recursive:true,force:true})
 }
}

for(const count of [50,75])console.log(JSON.stringify(await wave(count)))
