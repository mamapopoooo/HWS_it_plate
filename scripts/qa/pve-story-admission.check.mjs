import { zhangeBossPractice } from "./pve-story-zhange-practice.fixture.mjs"
import assert from 'node:assert/strict'
import { kunlunBossPractice } from './pve-story-kunlun-practice.fixture.mjs'
import { existsSync, realpathSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { openPveCandidate, qaPveCollectible } from './pve-story-admission.mjs'
import { enemyChoices } from './pve-story-enemy.mjs'
import { towerStages } from './pve-story-tower.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'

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
const empty={spiritCoins:0,petXp:{},receipts:[],collectibles:[]}
const start=(app,id,stage='story-1')=>app.admit(id,stage,party(id))
function actions({room}){
 const target=room.state.pets.find(p=>p.side==='enemy'&&p.hp).id
 const choices=room.state.pets.filter(p=>p.side==='player'&&p.hp).map(p=>({actor:p.id,move:'hit',target}))
 return {id:room.id,round:room.round,choices}
}
// Deterministic player-side practice driver. It may preview legal actions with the
// same resolver, but only app.turn decides the real outcome and writes receipts.
function tactics(view){
 const {room}=view, hit=(actor,target)=>({actor,move:'hit',target}), ward=target=>({actor:'p3',move:'ward',target})
 const kunlun=kunlunBossPractice(room)??zhangeBossPractice(room)
 if(kunlun)return kunlun
 if(room.round===1){
  if(['tower-2','tower-4','tower-10'].includes(room.stage))return [hit('p1','e3'),hit('p2','e3'),ward(room.stage==='tower-4'?'p3':'p1')]
  if(room.stage==='tower-3')return [hit('p1','e1'),hit('p2','e1'),ward('p1')]
  if(room.stage==='zhange-echo')return [hit('p1','e2'),hit('p2','e1'),hit('p3','e2')]
 }
 if(room.stage==='tower-10'&&room.round===2)return [hit('p1','e2'),hit('p2','e2'),ward('p1')]
 const level=towerStages.find(x=>x.id===room.stage)
 if(!level)return actions(view).choices
 const {state}=room, team=state.pets.filter(x=>x.side==='player'&&x.hp), foes=state.pets.filter(x=>x.side==='enemy'&&x.hp)
 const enemies=enemyChoices(state,level,room.round)
 let winner=[], top=-Infinity
 function explore(i,picked,spent){
  if(i===team.length){
   const result=resolveSixRound(state,[...picked,...enemies])
   if(!result.ok)return
   let score=result.state.energy.player*.25
   for(const p of result.state.pets){
    if(p.side==='player')score+=(p.hp?45:0)+p.hp*.75+Math.min(28,p.shield)*.36
    else score-=(p.hp?70:0)+p.hp*(p.skills.some(x=>x==='ward'||x==='heal')?1.45:1.05)+Math.min(28,p.shield)*.30
   }
   if(!result.state.pets.some(x=>x.side==='enemy'&&x.hp))score+=1000
   if(!result.state.pets.some(x=>x.side==='player'&&x.hp))score-=1000
   if(score>top){top=score;winner=picked}
   return
  }
  const pet=team[i]
  for(const move of pet.skills){
   const rule=resolveSixRound.moveRule(move)
   if(spent+rule.cost>state.energy.player)continue
   const targets=rule.mode==='all'?[null]:(rule.mode==='ally'?team:foes).map(x=>x.id)
   for(const target of targets)explore(i+1,[...picked,{actor:pet.id,move,target}],spent+rule.cost)
  }
 }
 explore(0,[],0)
 assert.equal(winner.length,team.length)
 return winner
}
function fight(app,id,view,observe=()=>{}){
 const stage=view.room.stage
 for(let i=0;i<12&&!view.room.result;i++){
  const before=view
  view=app.turn(id,{id:before.room.id,round:before.room.round,choices:tactics(before)})
  observe(before,view)
 }
 assert.equal(view.room.result,'win',stage)
 return view
}
const slot=process.argv[3]??randomUUID()
const opts={enabled:true,slot,...handle}
const folder=join(realpathSync(tmpdir()),'mojing-pve-first-clear-synthetic-v1')
const path=join(folder,slot+'.sqlite')

async function exchangeInSeparateProcess(){
 const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'--purchase',slot],{
  stdio:['ignore','pipe','pipe'],windowsHide:true,timeout:20000,
 })
 let out='',err=''
 child.stdout.setEncoding('utf8').on('data',chunk=>{out+=chunk})
 child.stderr.setEncoding('utf8').on('data',chunk=>{err+=chunk})
 const [code]=await once(child,'close')
 assert.equal(code,0,err)
 return JSON.parse(out)
}
if(process.argv[2]==='--purchase'){
 const service=openPveCandidate(opts)
 try{console.log(JSON.stringify(service.purchase(A,qaPveCollectible.sku)))}finally{service.close()}
}else if(['--cold-check','--all-cold'].includes(process.argv[2])){
 const all=process.argv[2]==='--all-cold'
 const app=openPveCandidate(opts)
 try{
  const before=app.summary(A)
  assert.equal(before.spiritCoins,all?130:10)
  assert.equal(before.collectibles.length,all?1:0)
  assert.equal(before.receipts.reduce((sum,x)=>sum+x.coins,0),all?190:10)
  if(all)assert.deepEqual(app.purchase(A,qaPveCollectible.sku),{status:'owned',charged:0,spiritCoins:130,receipt:before.collectibles[0]})
  assert.equal(before.receipts.length,all?20:1)
  assert.deepEqual(before.petXp,Object.fromEntries(party(A).map(id=>[id,all?360:15])))
  assert.equal(app.summary(B).receipts.length,1)
  assert.deepEqual(app.summary(C),empty)
  const replay=fight(app,A,start(app,A,all?'tower-10':'story-1'))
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
  assert.deepEqual(app.purchase(A,qaPveCollectible.sku),{status:'insufficient',charged:0,spiritCoins:10,receipt:null})
  assert.deepEqual(app.summary(A),posted)
  assert.throws(()=>app.purchase(A,'qa-unlisted-item'),/UNKNOWN_COLLECTIBLE/)
  app.close();app=null
  // Reopen the real v1 fixture shape while there are only first-clear rows and no purchase.
  const legacy=new DatabaseSync(path)
  try{legacy.exec('DROP TABLE qa_pve_purchases; PRAGMA user_version=1')}finally{legacy.close()}
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--cold-check',slot],{encoding:'utf8',windowsHide:true,timeout:20000})
  assert.equal(child.status,0,child.stderr)
  assert.deepEqual(JSON.parse(child.stdout),posted)
  app=openPveCandidate(opts)
  assert.deepEqual(app.summary(A),posted)
  assert.deepEqual(app.summary(B),postedB)
  // Revoke an account which already owns a first-clear receipt, then re-authorize.
  // Progress remains, while the old in-progress room never comes back.
  const liveBeforeWithdrawal=start(app,A,'story-focus')
  members.get(A).allowed=false
  assert.throws(()=>app.turn(A,actions(liveBeforeWithdrawal)),/ACCESS_DENIED/)
  assert.throws(()=>app.summary(A),/ACCESS_DENIED/)
  assert.throws(()=>app.purchase(A,qaPveCollectible.sku),/ACCESS_DENIED/)
  members.get(A).allowed=true;members.get(A).generation++
  assert.deepEqual(app.summary(A),posted)
  assert.throws(()=>app.turn(A,actions(liveBeforeWithdrawal)),/ROOM_UNAVAILABLE/)
  assert.throws(()=>start(app,A,'qa-unlisted-stage'),/ADMISSION_DENIED/)
  assert.throws(()=>start(app,A,'tower-1'),/尚未解锁/)
  assert.throws(()=>start(app,A,'zhange-listen'),/尚未解锁/)
  assert.throws(()=>start(app,A,'tower-2'),/尚未解锁/)

  const achieved=['story-1'], proof=new Set()
  function progress(stage,coins,xp){
   const final=fight(app,A,start(app,A,stage),(before,after)=>{
    const events=after.room.events
    if(stage==='zhange-echo'&&before.room.round===1&&events.some(e=>e.actor==='e2'&&e.kind==='cancelled'))proof.add('echo-interrupt')
    if(stage==='tower-2'&&events.some(e=>e.actor==='e2'&&e.kind==='shield'&&e.target==='e1'&&e.amount===28))proof.add('ward')
    if(stage==='tower-3'&&events.some(e=>e.actor==='e2'&&e.kind==='heal'&&e.target==='e1'&&e.amount===34))proof.add('heal')
    if(stage==='tower-4'&&events.filter(e=>e.actor==='e2'&&e.kind==='damage').length===3)proof.add('group')
    if(stage==='tower-10'&&before.room.round===1&&events.some(e=>e.actor==='e1'&&e.target==='p1'&&e.absorbed===28))proof.add('boss-ward')
    if(stage==='tower-10'&&before.room.round===2&&events.filter(e=>e.actor==='e1'&&e.kind==='damage').length===3)proof.add('boss-group')
   })
   assert.deepEqual(final.room.reward,{coin:coins,xp})
   assert.deepEqual(final.receipt.participants,party(A))
   assert.deepEqual([final.receipt.stage,final.receipt.coins,final.receipt.xpPerPet],[stage,coins,xp])
   achieved.push(stage)
   return final
  }
  for(const stage of ['story-focus','story-ward','story-heal'])progress(stage,10,15)
  const chapter=progress('story-boss',20,30)
  const opened=(view,stage)=>view.map.find(x=>x.id===stage).unlocked
  const beforeBuy=app.summary(A)
  assert.equal(beforeBuy.spiritCoins,60)
  assert.deepEqual(beforeBuy.collectibles,[])
  const attempts=await Promise.all([exchangeInSeparateProcess(),exchangeInSeparateProcess()])
  assert.deepEqual(attempts.map(x=>x.status).sort(),['owned','purchased'])
  assert.deepEqual(attempts.map(x=>x.charged).sort((a,b)=>a-b),[0,60])
  assert(attempts.every(x=>x.spiritCoins===0))
  assert.deepEqual(attempts[0].receipt,attempts[1].receipt)
  const bookmark=attempts[0].receipt
  assert.deepEqual([bookmark.sku,bookmark.title,bookmark.price],[qaPveCollectible.sku,'昆仑行记书签（测试）',60])
  assert.deepEqual(app.summary(A),{...beforeBuy,spiritCoins:0,collectibles:[bookmark]})
  assert.deepEqual(app.purchase(B,qaPveCollectible.sku),{status:'insufficient',charged:0,spiritCoins:10,receipt:null})
  assert.deepEqual(app.summary(B),postedB)
  assert(opened(chapter,'tower-1')&&opened(chapter,'zhange-listen'))
  assert(!opened(chapter,'tower-2')&&!opened(chapter,'zhange-swap'))
  const firstFloor=progress('tower-1',5,15)
  assert.equal(firstFloor.coin,5)
  assert(opened(firstFloor,'zhange-listen')&&opened(firstFloor,'tower-2'))
  assert(!opened(firstFloor,'zhange-swap')&&!opened(firstFloor,'tower-3'))
  for(const stage of ['zhange-listen','zhange-swap','zhange-echo','zhange-offbeat'])progress(stage,10,15)
  const second=progress('zhange-boss',20,30)
  assert(opened(second,'tower-2')&&!opened(second,'tower-3'))
  assert.equal(app.summary(A).spiritCoins,65)
  for(let n=2;n<=10;n++)progress('tower-'+n,[5,10].includes(n)?15:5,[5,10].includes(n)?30:15)
  assert.deepEqual([...proof].sort(),['boss-group','boss-ward','echo-interrupt','group','heal','ward'])
  const entire=app.summary(A)
  assert.equal(achieved.length,20)
  assert.deepEqual(entire.receipts.map(x=>x.stage).sort(),achieved.sort())
  assert.equal(entire.receipts.reduce((sum,x)=>sum+x.coins,0),190)
  assert.equal(entire.spiritCoins,130)
  assert.deepEqual(entire.collectibles,[bookmark])
  assert.deepEqual(entire.petXp,Object.fromEntries(party(A).map(id=>[id,360])))
  assert.deepEqual(entire.receipts.find(x=>x.stage==='story-1'),posted.receipts[0])
  assert.deepEqual(app.summary(B),postedB)
  assert.deepEqual(app.summary(C),empty)

  app.close();app=null
  const finalCold=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--all-cold',slot],{encoding:'utf8',windowsHide:true,timeout:20000})
  assert.equal(finalCold.status,0,finalCold.stderr)
  assert.deepEqual(JSON.parse(finalCold.stdout),entire)

  const verify=new DatabaseSync(path,{readOnly:true})
  try{
   assert.deepEqual(verify.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(x=>x.name),['qa_pve_marker','qa_pve_purchases','qa_pve_receipts'])
   assert.equal(verify.prepare('SELECT count(*) AS n FROM qa_pve_receipts').get().n,21)
   const purchases=verify.prepare('SELECT account,sku,receipt,price FROM qa_pve_purchases').all()
   assert.deepEqual(purchases.map(r=>[r.account,r.sku,r.receipt,r.price]),[[members.get(A).account,bookmark.sku,bookmark.id,60]])
  }finally{verify.close()}
  console.log('PASS Windows: earned 60 through chapter one, two processes purchased one QA bookmark once, insufficient/other account/cold replay safe; 20 first clears earned 190 gross, 130 net, 360 XP each')
 }finally{
  app?.close()
  for(const name of [path,path+'-wal',path+'-shm',path+'-journal'])if(existsSync(name))unlinkSync(name)
 }
}
