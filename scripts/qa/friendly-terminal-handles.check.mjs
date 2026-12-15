import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync,readdirSync,readFileSync,unlinkSync,rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename,join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import Sqlite from 'better-sqlite3'
import { createFriendlyPvpService } from '../../candidates/friendly-pvp/friendly-pvp-service.mjs'
import { openFriendlyInvites } from '../../candidates/friendly-pvp/friendly-invitations.mjs'
import { openAuthoritativePvpRoom } from '../../candidates/friendly-pvp/authoritative-pvp-room.mjs'

// Capture the real driver handles only in this isolated test, not from a production status API.
const dir=mkdtempSync(join(tmpdir(),'mojing-friendly-terminal-handles-'))
const connections=[],exec=Sqlite.prototype.exec
const roomFile=/^room-[a-f0-9-]{36}\.sqlite$/
Sqlite.prototype.exec=function(sql){
 if(roomFile.test(basename(this.name))&&!connections.includes(this))connections.push(this)
 return exec.call(this,sql)
}
const handles=()=>connections.filter(db=>db.open)
const path=id=>join(dir,'room-'+id+'.sqlite')
const hash=id=>createHash('sha256').update(readFileSync(path(id))).digest('hex')
const count=id=>{
 const db=new Sqlite(path(id),{readonly:true,fileMustExist:true})
 try{return db.prepare('SELECT COUNT(*) FROM round_commits').pluck().get()}finally{db.close()}
}
const accounts=['fixture-fast','fixture-slow','fixture-timeout-a','fixture-timeout-b']
const mapVersion='terminal-fixture',code='QA-FRIEND-ONLY'
const partner=id=>accounts[accounts.indexOf(id)^1]
const pet=(id,i)=>({id:id+'-'+(i+1),hp:1,max:1,shield:0,speed:90-i,skills:['hit']})
const roster=actor=>[0,1,2].map(i=>({...pet(actor,i),speed:(actor===accounts[0]?100:10)-i}))
const config={enabled:true,directory:dir,mapVersion,
 lookupSubject:ctx=>ctx.actor,canPlay:actor=>accounts.includes(actor),
 lookupContact:(actor,value)=>value===code?partner(actor):null,readOwnRoster:roster,allowOrigin:()=>true}
let service
const call=(actor,path,body)=>service.handle({
 method:body?'POST':'GET',path,body,context:{actor}})
const snap=async actor=>{
 const result=await call(actor,'/snapshot');assert.equal(result.status,200);return result.value
}
const [a,b,c,d]=accounts
const accepted=(actor,inviteId)=>call(actor,'/accept',{inviteId})
const terminal=[]
const total=5
try{
 // Start a short trusted fixture through the public candidate's invite store and normal room
 // constructor (no clock change or edited state). Service reopens it while still live.
 const bootDb=new Sqlite(join(dir,'invites.sqlite'))
 let timeout
 try{
  const sender=[0,1,2].map(i=>({...pet('player',i),side:'player'}))
  const receiver=[0,1,2].map(i=>({...pet('enemy',i),side:'enemy'}))
  const state={pets:[...sender,...receiver],energy:{player:100,enemy:100}}
  const inv=openFriendlyInvites(bootDb,{enabled:true,mapVersion,lookupTarget:()=>d,
   prepareSender:()=>sender,prepareRoster:()=>state})
  const offer=inv.send(c,{recipientCode:code})
  assert.equal(offer.status,201)
  timeout=inv.accept(d,{inviteId:offer.value.inviteId}).value.battleId
  assert.ok(timeout)
  openAuthoritativePvpRoom({enabled:true,accounts:[c,d],filename:path(timeout),roomId:timeout,state,turnMs:220}).close()
 }finally{bootDb.close()}
 service=createFriendlyPvpService(config)
 const startup=await snap(c)
 assert.equal(startup.battleId,timeout);assert.equal(startup.outcome,null);assert.equal(startup.turnMs,220)
 const timingHandle=handles().at(0)
 assert.equal(timingHandle.name,path(timeout));assert.equal(handles().length,1)
 for(let n=0;n<total;n++){
  const [sender,recipient]=n%2?[b,a]:[a,b]
  const offer=await call(sender,'/invite',{recipientCode:code})
  assert.equal(offer.status,201)
  const inviteId=offer.value.inviteId
  const admitted=await accepted(recipient,inviteId)
  assert.equal(admitted.status,200)
  const id=admitted.value.battleId
  assert.ok(!terminal.some(old=>old.id===id))
  assert.equal(handles().filter(db=>db.name===path(id)).length,1)
  assert.equal(handles().filter(db=>db.name!==path(timeout)).length,1)
  let lastPacket,receipt
  for(const actor of [a,b]){
   const s=await snap(actor)
   const actions=s.state.pets.filter(p=>p.side===s.side).map((p,i)=>({actor:p.id,move:'hit',target:s.state.pets.filter(q=>q.side!==s.side)[i].id}))
   const draft=await call(actor,'/draft',{battleId:id,turn:s.turn,revision:s.own.revision,actions})
   assert.equal(draft.status,200)
   lastPacket={battleId:id,turn:s.turn,revision:draft.value.revision,requestId:'round-'+n+'-'+actor}
   receipt=await call(actor,'/confirm',lastPacket)
   assert.equal(receipt.status,200)
   assert.equal(receipt.value.seq,actor===a?0:1)
   assert.equal(handles().filter(db=>db.name===path(id)).length,actor===a?1:0)
  }
  const digest=hash(id)
  const end=await snap(b)
  assert.ok(end.outcome);assert.equal(end.deadline,null);assert.equal(end.last.reason,'confirmed')
  assert.deepEqual(await call(b,'/confirm',lastPacket),receipt)
  assert.deepEqual(await accepted(recipient,inviteId),admitted)
  assert.equal(count(id),1);assert.equal(hash(id),digest)
  assert.equal(handles().filter(db=>db.name!==path(timeout)).length,0)
  terminal.push({id,inviteId,digest,lastPacket,receipt,end})
 }
 const latest=terminal.at(-1)
 // Preserve the existing route policy: only latest room snapshot/receipt, unchanged prior admission retry.
 const first=terminal[0]
 assert.equal((await accepted(b,first.inviteId)).value.battleId,first.id)
 assert.equal((await snap(b)).battleId,latest.id)
 assert.equal((await call(b,'/confirm',first.lastPacket)).value.code,'ROOM_NOT_FOUND')
 assert.equal(handles().filter(db=>db.name!==path(timeout)).length,0)
 // No further requests to the timeout room: its existing authority timer must commit and release on its own.
 for(let i=0;i<100&&timingHandle.open;i++)await wait(50)
 assert.equal(timingHandle.open,false);assert.equal(handles().length,0)
 const timed=await snap(d)
 assert.equal(timed.battleId,timeout);assert.equal(timed.outcome,'draw')
 assert.equal(timed.last.reason,'timeout');assert.equal(timed.seq,12)
 assert.equal(count(timeout),12);assert.equal(handles().length,0)
 const timedHash=hash(timeout)
 service.close()
 service=createFriendlyPvpService(config)
 const cold=await snap(b)
 assert.deepEqual(cold.last,latest.end.last);assert.equal(cold.outcome,latest.end.outcome)
 assert.deepEqual(await call(b,'/confirm',latest.lastPacket),latest.receipt)
 assert.equal(handles().length,0)
 assert.equal(hash(timeout),timedHash)
 for(const prior of terminal){assert.equal(hash(prior.id),prior.digest);assert.equal(count(prior.id),1)}
 assert.ok(connections.length>total+1)
 // Fixture gives the unconfirmed side higher speed: its draft would otherwise win.
 const deadlineDb=new Sqlite(join(dir,'invites.sqlite'))
 let deadlineRoom
 try{
  const sender=[0,1,2].map(i=>({...pet('player',i),side:'player',speed:10-i}))
  const receiver=[0,1,2].map(i=>({...pet('enemy',i),side:'enemy',speed:100-i}))
  const state={pets:[...sender,...receiver],energy:{player:100,enemy:100}}
  const inv=openFriendlyInvites(deadlineDb,{enabled:true,mapVersion,lookupTarget:()=>d,
   prepareSender:()=>sender,prepareRoster:()=>state})
  const offer=inv.send(c,{recipientCode:code})
  assert.equal(offer.status,201)
  deadlineRoom=inv.accept(d,{inviteId:offer.value.inviteId}).value.battleId
  assert.ok(deadlineRoom)
  openAuthoritativePvpRoom({enabled:true,accounts:[c,d],filename:path(deadlineRoom),roomId:deadlineRoom,state,turnMs:1500}).close()
 }finally{deadlineDb.close()}
 const makePlan=async actor=>{
  const view=await snap(actor)
  assert.equal(view.battleId,deadlineRoom)
  const mine=view.state.pets.filter(p=>p.side===view.side)
  const theirs=view.state.pets.filter(p=>p.side!==view.side)
  const actions=mine.map((p,i)=>({actor:p.id,move:'hit',target:theirs[i].id}))
  const draft=await call(actor,'/draft',{battleId:deadlineRoom,turn:view.turn,revision:view.own.revision,actions})
  assert.equal(draft.status,200)
  return {battleId:deadlineRoom,turn:view.turn,revision:draft.value.revision,requestId:'deadline-'+actor}
 }
 const locked=await makePlan(c),draftOnly=await makePlan(d)
 const waiting=await call(c,'/confirm',locked)
 assert.equal(waiting.status,200);assert.equal(waiting.value.seq,0)
 const beforeCutoff=await snap(d)
 assert.equal(beforeCutoff.own.locked,false);assert.equal(beforeCutoff.own.actions.length,3)
 assert.equal(beforeCutoff.opponentLocked,true);assert.ok(Date.now()<beforeCutoff.deadline)
 service.close()
 await wait(Math.max(0,beforeCutoff.deadline-Date.now()+20))
 service=createFriendlyPvpService(config)
 const [settledA,settledB]=await Promise.all([snap(c),snap(d)])
 assert.equal(settledA.battleId,deadlineRoom)
 assert.deepEqual([settledA.outcome,settledA.seq,settledA.deadline],['player',1,null])
 assert.deepEqual(settledA.last,settledB.last)
 assert.equal(settledA.last.reason,'timeout')
 assert.deepEqual(settledA.last.skipped,['enemy-1','enemy-2','enemy-3'])
 assert.deepEqual(settledA.last.events.map(e=>e.actor),['player-1','player-2','player-3'])
 const timeoutDigest=hash(deadlineRoom)
 assert.deepEqual(await call(c,'/confirm',locked),waiting)
 assert.deepEqual(await call(d,'/confirm',draftOnly),{status:409,value:{code:'TURN_CLOSED'}})
 assert.equal(count(deadlineRoom),1);assert.equal(hash(deadlineRoom),timeoutDigest)
 console.log('PASS friendly cold reconnect over cutoff: only the confirmed side acts; late confirmation cannot settle again')
 console.log('PASS five authoritative terminal rooms: no handles retained; concurrent live room refresh safe; exact accept/receipt replays; cold latest read; all SQLite files retained byte-for-byte')
 console.log('PASS real restored short live timer committed all 12 timeout rounds without a polling request, then released its handle')
}finally{
 try{service?.close()}finally{
  Sqlite.prototype.exec=exec
  for(const name of readdirSync(dir)){
   assert.match(name,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
   unlinkSync(join(dir,name))
  }
  rmdirSync(dir)
 }
}
