import assert from 'node:assert/strict'
import { existsSync, realpathSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { openPveCandidate } from './pve-story-admission.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
process.env.MOJING_PVE_FIRST_CLEAR_QA='1'
const A='qa-session-a',B='qa-session-b',C='qa-session-c',T='qa-session-teacher'
const members=new Map([A,B,C,T].map((id,i)=>[id,{
 subject:id,account:'qa-account-'+i, cohort:'qa-cohort-one', role:id===T?'teacher':'student', allowed:true, generation:1,
}]))
const party=id=>['offense','support','guard'].map(role=>members.get(id).account+'-'+role)
const pets=new Map()
for(const [id,{account}] of members){
 for(const [idx,pet] of [...party(id),account+'-reserve'].entries())pets.set(pet,{id:pet,account,allowed:true,role:['offense','support','guard','guard'][idx]})
}
let withdrawAtClaim=0
const handle={readMember:id=>{
 if(id===C&&withdrawAtClaim&&--withdrawAtClaim===0)members.get(C).allowed=false
 return members.get(id)
},readPet:id=>pets.get(id)}
const empty={spiritCoins:0,petXp:{},receipts:[]}
const start=(app,id,stage='story-1')=>app.admit(id,stage,party(id))
function actions({room}){
 const target=room.state.pets.find(p=>p.side==='enemy'&&p.hp).id
 const choices=room.state.pets.filter(p=>p.side==='player'&&p.hp).map(p=>({actor:p.id,move:'hit',target}))
 return {id:room.id,round:room.round,choices}
}
function fight(app,id,view){
 for(let i=0;i<12&&!view.room.result;i++)view=app.turn(id,actions(view))
 assert.equal(view.room.result,'win')
 return view
}
const slot=process.argv[3]??randomUUID()
const opts={enabled:true,slot,...handle}
const folder=join(realpathSync(tmpdir()),'mojing-pve-first-clear-synthetic-v1')
const path=join(folder,slot+'.sqlite')

if(process.argv[2]==='--cold-check'){
 const app=openPveCandidate(opts)
 try{
  const before=app.summary(A)
  assert.equal(before.spiritCoins,10)
  assert.equal(before.receipts.length,1)
  assert.deepEqual(before.petXp,Object.fromEntries(party(A).map(id=>[id,15])))
  assert.equal(app.summary(B).receipts.length,1)
  assert.deepEqual(app.summary(C),empty)
  const replay=fight(app,A,start(app,A))
  assert.equal(replay.receipt,null)
  assert.equal(replay.room.reward,null)
  assert.deepEqual(app.summary(A),before)
  console.log(JSON.stringify(before))
 }finally{app.close()}
}else{
 assert.throws(()=>openPveCandidate({...opts,enabled:false}),/DISABLED/)
 assert(!existsSync(path))
 let app=openPveCandidate(opts)
 try{
  assert.throws(()=>start(app,T),/ACCESS_DENIED/)
  assert.throws(()=>app.admit('qa-unlisted','story-1',party(A)),/ACCESS_DENIED/)
  assert.throws(()=>app.admit(A,'story-1',party(B)),/ADMISSION_DENIED/)
  assert.throws(()=>app.admit(A,'story-1',[party(A)[0],party(A)[1],party(A)[1]]),/ADMISSION_DENIED/)
  assert.throws(()=>start(app,A,'story-focus'),/尚未解锁/)
  const chosen=party(A)
  let alive=app.admit(A,'story-1',chosen)
  const b=start(app,B)
  chosen[2]=party(B)[2] // original caller array changes, the room retains the approved three
  assert.notEqual(alive.room.id,b.room.id)
  assert.throws(()=>app.turn(B,actions(alive)),/ROOM_UNAVAILABLE/)
  assert.throws(()=>start(app,A),/ROOM_ACTIVE/)
  alive=app.turn(A,actions(alive))
  assert.equal(alive.receipt,null)
  assert.deepEqual(app.summary(A),empty)
  assert.deepEqual(app.summary(B),empty)
  const first=fight(app,A,alive)
  assert.equal(first.receipt.coins,10);assert.equal(first.receipt.xpPerPet,15)
  assert.deepEqual(first.receipt.participants,party(A))
  assert.deepEqual(app.summary(B),empty)
  assert.deepEqual(app.summary(A).petXp,Object.fromEntries(party(A).map(id=>[id,15])))
  assert.equal(app.summary(A).petXp[members.get(A).account+'-reserve'],undefined)
  assert.throws(()=>app.turn(A,{...actions(alive),round:first.room.round}),/回合已结束/)
  assert.equal(app.summary(A).receipts.length,1)
  assert.deepEqual(fight(app,B,b).receipt.participants,party(B))

  // The allowlisted roster changes after admission; do not credit an old frozen lineup.
  let c=start(app,C)
  const moved=pets.get(party(C)[2])
  moved.account=members.get(B).account
  assert.throws(()=>app.turn(C,actions(c)),/ROOM_UNAVAILABLE/)
  assert.deepEqual(app.summary(C),empty)
  moved.account=members.get(C).account
  members.get(C).generation++
  c=start(app,C)
  c=app.turn(C,actions(c));c=app.turn(C,actions(c))
  assert.equal(c.room.result,null)
  // Simulate the trusted authorization changing after turn entry, before the internal claim.
  withdrawAtClaim=3
  assert.throws(()=>app.turn(C,actions(c)),/ROOM_UNAVAILABLE/)
  assert.throws(()=>app.summary(C),/ACCESS_DENIED/)
  assert.throws(()=>start(app,C),/ACCESS_DENIED/)
  members.get(C).allowed=true;members.get(C).generation++
  assert.deepEqual(app.summary(C),empty)
  assert.throws(()=>app.turn(C,actions(c)),/ROOM_UNAVAILABLE/)

  const posted=app.summary(A), postedB=app.summary(B)
  app.close();app=null
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--cold-check',slot],{encoding:'utf8',windowsHide:true,timeout:20000})
  assert.equal(child.status,0,child.stderr)
  assert.deepEqual(JSON.parse(child.stdout),posted)
  app=openPveCandidate(opts)
  assert.deepEqual(app.summary(A),posted)
  assert.deepEqual(app.summary(B),postedB)
  const verify=new DatabaseSync(path,{readOnly:true})
  try{
   assert.deepEqual(verify.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(x=>x.name),['qa_pve_marker','qa_pve_receipts'])
   assert.equal(verify.prepare('SELECT count(*) AS n FROM qa_pve_receipts').get().n,2)
  }finally{verify.close()}
  console.log('PASS Windows synthetic roster → actual six-pet win → isolated first-clear coins/XP; unrelated accounts, transfers, revoke at final claim, real cold-process replay no extra rows')
 }finally{
  app?.close()
  for(const name of [path,path+'-wal',path+'-shm',path+'-journal'])if(existsSync(name))unlinkSync(name)
 }
}
