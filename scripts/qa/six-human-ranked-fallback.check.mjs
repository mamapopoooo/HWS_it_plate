import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,existsSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import Database from 'better-sqlite3'
import {createHumanPvpQueue} from './six-human-queue.mjs'
import {buildRankedAiFallback,runRankedAiRound} from './six-human-ranked-fallback.mjs'

const request=a=>({teamPetIds:[0,1,2].map(i=>a+i)})
const lookup=(a,team)=>['A','B','L'].includes(a)&&JSON.stringify(request(a).teamPetIds)===JSON.stringify(team)?{
 season:'s1',band:a==='L'?'GOLD':'DIAMOND',rank:a==='L'?999:2200,ruleVersion:'r1',
 pets:team.map((id,i)=>({id,template:'unit'+i,profileVersion:'r1',hp:60,speed:50,skills:['hit']}))
}:null
const base=()=>({
 enabled:true,approved:true,season:'s1',ruleVersion:'r1',minimumRank:2100,highRankBands:['DIAMOND'],scoreWindow:35,
 catalog:[{id:'bot-1',enabled:true,approved:true,season:'s1',ruleVersion:'r1',tier:'DIAMOND',score:2210,teams:['d0','d1','d2']}],
 profiles:new Map(['ward','heal','cleave'].map((move,i)=>['d'+i,{approved:true,version:'r1',hp:60,speed:51,skills:['hit',move]}]))
})
const engine=(db,clock,readPolicy=base)=>createHumanPvpQueue(db,{clock,lookup,scoreWindow:80,maxWaitMs:3000,
 fallback:buildRankedAiFallback({afterMs:1000,readPolicy})})
const count=db=>db.prepare('SELECT count(*) n FROM six_human_admission').pluck().get()

if(!isMainThread){
 const db=new Database(workerData.file,{timeout:10000})
 try{
  const q=engine(db,()=>workerData.now), barrier=new Int32Array(workerData.barrier)
  const old=Atomics.add(barrier,0,1)
  if(old===0)Atomics.wait(barrier,0,1,10000);else Atomics.notify(barrier,0)
  parentPort.postMessage(workerData.operation==='join'?q.join('B',request('B')):q.settle('A'))
 }finally{db.close()}
}else{
 function memory(t){const db=new Database(':memory:');t.after(()=>db.close());return db}
 test('human joining at exact deadline wins; early fallback, cancellation, expiry and old API defaults',t=>{
  const db=memory(t);let now=1000;const q=engine(db,()=>now)
  assert.equal(q.join('A',request('A')).status,'waiting');
  now=1999;assert.equal(q.settle('A').status,'waiting')
  now=2000;assert.equal(q.settle('A').status,'waiting')
  assert.equal(q.join('B',request('B')).status,'matched')
  const matched=q.status('A');assert(!matched.opponentKind)
  assert.equal(q.loadAdmission(matched.battleId).enemy.role,'human')
  assert.deepEqual(q.settle('A'),matched);assert.equal(count(db),1)
  q.release(matched.battleId)
  q.join('A',request('A'));assert.equal(q.cancel('A').status,'idle')
  now=3500;assert.equal(q.settle('A').status,'idle')
  q.join('A',request('A'));now=6500;assert.equal(q.settle('A').reason,'QUEUE_EXPIRED')
  assert.equal(count(db),1)
 })
 test('expired notice survives unrelated traffic and reopen without extending eligibility',t=>{
  const db=memory(t);let now=1000;const q=engine(db,()=>now)
  q.join('A',request('A'));now=4000
  assert.equal(q.settle('A').reason,'QUEUE_EXPIRED')
  assert.deepEqual(q.waitingEntries(),[])
  assert.equal(q.join('B',request('B')).status,'waiting')
  assert.equal(count(db),0)
  const reopened=engine(db,()=>now)
  assert.deepEqual(reopened.status('A'),{ok:true,status:'idle',reason:'QUEUE_EXPIRED'})
  assert.deepEqual(reopened.status('L'),{ok:true,status:'idle'})
  reopened.cancel('B');assert.equal(reopened.join('A',request('A')).expiresAt,7000)
  assert.equal(reopened.status('A').status,'waiting')
  now=127000
  assert.deepEqual(reopened.status('A'),{ok:true,status:'idle'})
  reopened.join('L',request('L'))
  assert.equal(db.prepare('SELECT count(*) FROM six_human_queue WHERE account=?').pluck().get('A'),0)
  assert.equal(count(db),0)
 })
 test('same-season, same-tier, bounded score, explicit high rank and approved profiles only',t=>{
  const db=memory(t);const p=base();let now=1000;const q=engine(db,()=>now,()=>p)
  q.join('A',request('A'));q.join('L',request('L'));now=2001;
  assert.equal(q.settle('L').status,'waiting')
  for(const [key,bad] of [['season','s2'],['ruleVersion','r2'],['minimumRank',2201],['approved',false],['enabled',false],['highRankBands',[]],['scoreWindow',81]]){
   const old=p[key];p[key]=bad;const result=q.settle('A');
   if(['minimumRank','highRankBands'].includes(key))assert.equal(result.status,'waiting',key);
   else assert.equal(result.reason,'NO_EQUIVALENT_AI',key);p[key]=old
  }
  for(const [key,bad] of [['season','s2'],['ruleVersion','r2'],['tier','MASTER'],['score',2236],['approved',false],['enabled',false]]){
   const old=p.catalog[0][key];p.catalog[0][key]=bad;assert.equal(q.settle('A').reason,'NO_EQUIVALENT_AI',key);p.catalog[0][key]=old
  }
  p.profiles.get('d1').approved=false;assert.equal(q.settle('A').reason,'NO_EQUIVALENT_AI')
  assert.equal(count(db),0)
  assert.equal(db.prepare("SELECT count(*) FROM sqlite_master WHERE name IN ('pvp_rankings','game_points_records','wallet')").pluck().get(),0)
 })
 test('late AI is explicitly labeled and executes the existing tactical selector and six-pet resolver',t=>{
  const db=memory(t);let now=1000;const q=engine(db,()=>now)
  q.join('A',request('A'));now=2001;
  const match=q.settle('A');assert.equal(match.opponentKind,'ranked-ai')
  assert.deepEqual(q.status('A'),match);assert.equal(q.cancel('A').code,'MATCH_ALREADY_STARTED');
  const room=q.loadAdmission(match.battleId)
  assert.equal(room.enemy.role,'ranked-ai');assert(!Object.hasOwn(room.enemy,'account'))
  assert.equal(room.settlement,'disabled');assert.equal(room.rewardEnabled,false)
  const state={energy:{player:100,enemy:100},pets:['player','enemy'].flatMap(side=>room[side].pets.map(p=>({
   id:p.id,side,hp:p.hp,max:p.hp,shield:0,speed:p.speed,skills:p.skills
  })))}
  state.pets[3].hp=10;state.pets[4].hp=51;
  const actions=room.player.pets.map(p=>({actor:p.id,move:'hit',target:room.enemy.pets[0].id}))
  const result=runRankedAiRound(room,state,actions)
  assert.equal(result.ok,true,result.code)
  assert(result.events.some(e=>e.kind==='shield'&&e.actor===room.enemy.pets[0].id))
  assert(result.events.some(e=>e.kind==='damage'&&e.actor===room.enemy.pets[2].id))
  assert.equal(count(db),1)
 })
 test('independent SQLite writers at the same tick produce one admission and a durable winner',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'six-human-ranked-race-')),file=join(dir,'synthetic.sqlite')
  const db=new Database(file);t.after(()=>{db.close();for(const p of [file,file+'-wal',file+'-shm',file+'-journal'])if(existsSync(p))unlinkSync(p);rmdirSync(dir)})
  let now=1000;const q=engine(db,()=>now)
  assert.equal(q.join('A',request('A')).status,'waiting');now=2001;
  const barrier=new SharedArrayBuffer(4)
  const job=operation=>new Promise((resolve,reject)=>{
   const worker=new Worker(new URL(import.meta.url),{workerData:{operation,file,now,barrier}})
   worker.on('message',resolve);worker.on('error',reject);worker.on('exit',code=>{if(code)reject(Error('writer failed'))})
  })
  const [human,ai]=await Promise.all([job('join'),job('settle')]);const winner=q.status('A')
  assert.equal(winner.status,'matched');assert.deepEqual(ai,winner);assert.equal(count(db),1)
  const second=new Database(file);try{assert.deepEqual(engine(second,()=>now).status('A'),winner)}finally{second.close()}
  if(winner.opponentKind==='ranked-ai')assert.equal(human.status,'waiting')
  else assert.equal(winner.battleId,human.battleId)
 })
}
