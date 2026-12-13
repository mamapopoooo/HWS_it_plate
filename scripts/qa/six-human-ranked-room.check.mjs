import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtempSync,unlinkSync,existsSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import Database from 'better-sqlite3'
import {openHumanPvpRoom} from './six-human-pvp.mjs'
import {openRankedAiPvpRoom} from './six-human-ranked-room.mjs'
import {selectPracticeAiActions} from './six-dev-ai.mjs'

process.env.NODE_ENV='development'
const account='synthetic-player'
const pet=(side,i,hp)=>({id:side+i,template:side+'-pet'+i,profileVersion:'r1',hp,speed:50+i,
 skills:side==='e'?['hit',['ward','heal','cleave'][i]]:['hit']})
const match=hp=>({battleId:'ranked-ai-room',season:'s1',ruleVersion:'r1',opponentKind:'ranked-ai',
 settlement:'disabled',rewardEnabled:false, player:{account,role:'human',pets:[0,1,2].map(i=>pet('p',i,hp))},
 enemy:{role:'ranked-ai',profileId:'synthetic-equivalent-1',pets:[0,1,2].map(i=>pet('e',i,hp))}})
function isolated(t){
 const dir=mkdtempSync(join(tmpdir(),'six-human-ranked-room-')),filename=join(dir,'synthetic.sqlite')
 t.after(()=>{for(const f of [filename,filename+'-wal',filename+'-shm',filename+'-journal'])if(existsSync(f))unlinkSync(f);rmdirSync(dir)})
 return filename
}
const inspect=(filename,sql)=>{const db=new Database(filename,{readonly:true,fileMustExist:true});try{return db.prepare(sql).pluck().all().map(JSON.parse)}finally{db.close()}}
const view=room=>room.snapshot(account).value
const commands=(state,all=true)=>{
 const target=state.state.pets.find(p=>p.side==='enemy'&&p.hp>0)?.id
 const actors=state.state.pets.filter(p=>p.side==='player'&&p.hp>0)
 return (all?actors:actors.slice(0,1)).map(p=>({actor:p.id,move:'hit',target}))
}
function draft(room,s,all){return room.draft(account,{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions:commands(s,all)})}
function confirm(room,s,revision){return room.confirm(account,{battleId:s.battleId,turn:s.turn,revision,requestId:'turn-'+s.turn})}
const boot=(filename,hp=2000)=>openRankedAiPvpRoom({enabled:true,admission:match(hp),filename})

test('AI plans use frozen public initial state only; cannot pose as human or expose plans; default 30s',t=>{
 const filename=isolated(t), a=match(60)
 const state={energy:{player:100,enemy:100},pets:['player','enemy'].flatMap(side=>a[side].pets.map(p=>({
  id:p.id,side,hp:p.hp,max:p.hp,shield:0,speed:p.speed,skills:[...p.skills]
 })))}
 let calls=0
 const room=openHumanPvpRoom({enabled:true,accounts:[account],roomId:a.battleId,state,filename,
  serverOpponent:{kind:'ranked-ai',key:'test-planner',plan:opening=>{
    calls++;assert.deepEqual(Object.keys(opening).sort(),['energy','pets']);assert(Object.isFrozen(opening));
    assert(opening.pets.every(p=>Object.isFrozen(p)&&Object.isFrozen(p.skills)))
    return selectPracticeAiActions(opening)
  }}})
 try{
  const start=view(room);assert.equal(start.turnMs,30000);assert(start.deadline-start.serverNow<=30000&&start.deadline-start.serverNow>29000)
  assert.equal(start.opponentKind,'ranked-ai');assert.equal(start.opponentLocked,true)
  assert(!Object.hasOwn(start,'opponentActions'));assert.equal(calls,1)
  assert.equal(room.snapshot(a.enemy.profileId).status,401)
  assert.equal(room.draft(a.enemy.profileId,{}).status,401)
  assert.equal(room.confirm('another-human',{}).status,401)
  const saved=draft(room,start,false);assert.equal(saved.status,200);assert.equal(calls,1)
  assert.equal(confirm(room,start,saved.value.revision).value.code,'INCOMPLETE_PLAN')
  const resumed=view(room), full=draft(room,resumed,true);assert.equal(full.status,200);assert.equal(calls,1)
  assert.equal(confirm(room,resumed,full.value.revision).status,200)
  assert.equal(view(room).turn,2);assert.equal(calls,2)
  assert.equal(view(room).last.reason,'confirmed');assert(view(room).last.events.some(e=>e.actor?.startsWith('e')))
 }finally{room.close()}
})

test('resume keeps committed state and next locked AI, double confirmation does not replay, reaches true terminal',t=>{
 const filename=isolated(t)
 let room=boot(filename)
 try{
  const start=view(room), first=draft(room,start,true)
  assert.equal(first.status,200)
  let response=confirm(room,start,first.value.revision)
  assert.equal(response.status,200);assert.equal(response.value.seq,1)
  assert.deepEqual(confirm(room,start,first.value.revision),response)
  const mid=view(room), persisted=inspect(filename,'SELECT payload FROM room')[0]
  room.close();room=boot(filename)
  const restored=view(room)
  assert.deepEqual(restored.state,mid.state);assert.equal(restored.deadline,mid.deadline)
  assert.deepEqual(inspect(filename,'SELECT payload FROM room')[0].options.enemy,persisted.options.enemy)
  assert.equal(restored.own.revision,0);assert.equal(restored.opponentLocked,true)
  const unsent=draft(room,restored,false)
  assert.equal(unsent.status,200);const held=view(room).own
  room.close();room=boot(filename)
  assert.deepEqual(view(room).own,held);assert.equal(view(room).opponentLocked,true)
  for(let i=2;i<=12;i++){
   const s=view(room);assert.equal(s.turn,i);assert.equal(s.outcome,null)
   const draftSaved=draft(room,s,true);assert.equal(draftSaved.status,200)
   response=confirm(room,s,draftSaved.value.revision);assert.equal(response.status,200)
  }
  const ended=view(room), commits=inspect(filename,'SELECT payload FROM round_commits ORDER BY turn')
  assert.equal(ended.seq,12);assert.equal(ended.deadline,null);assert(ended.outcome)
  assert.equal(ended.settlement,'disabled');assert.equal(ended.rewardEnabled,false)
  assert.deepEqual(commits.map(c=>c.seq),Array.from({length:12},(_,i)=>i+1))
  assert(commits.every(c=>c.reason==='confirmed'&&c.skipped.length===0))
  assert(commits.every(c=>c.events.some(e=>e.actor?.startsWith('e'))));assert.equal(room.tick().status,200)
  assert.equal(inspect(filename,'SELECT payload FROM round_commits').length,12)
  room.close();room=boot(filename);assert.equal(view(room).outcome,ended.outcome)
 }finally{room.close()}
})

test('autonomous timeout commits saved partial human plan and AI without browser calls',async t=>{
 const filename=isolated(t)
 const room=openRankedAiPvpRoom({enabled:true,admission:match(60),filename,turnMs:250})
 try{
  const s=view(room);assert.equal(draft(room,s,false).status,200)
  for(let n=0;n<100&&!inspect(filename,'SELECT payload FROM round_commits').length;n++)await delay(30)
  const [r]=inspect(filename,'SELECT payload FROM round_commits ORDER BY turn')
  assert.equal(r.reason,'timeout');assert.deepEqual(r.skipped,['player1','player2'])
  assert(r.events.some(e=>e.actor==='player0'));assert(r.events.some(e=>e.actor?.startsWith('e')))
 }finally{room.close()}
})

test('cannot reopen as two humans or use the adapter in production',t=>{
 const filename=isolated(t), room=boot(filename)
 room.close()
 assert.throws(()=>openHumanPvpRoom({enabled:true,accounts:[account,'other'],filename}),/identity/)
 const saved=process.env.NODE_ENV;process.env.NODE_ENV='production'
 try{assert.throws(()=>boot(filename),/disabled/)}finally{process.env.NODE_ENV=saved}
})
