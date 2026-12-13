import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveSixRound as resolve } from '../../shared/six/round.mjs'
import { selectPracticeAiActions } from './six-dev-ai.mjs'
import { fixture } from './six-replay-fixture.mjs'
import { startPractice } from './six-dev-lock.mjs'
import { tieCommitment,tieFirstForTurn } from './six-dev-ties.mjs'

test('exact mixed groups interleave; unequal initiatives and same-side slots retain order',()=>{
 const {state}=fixture()
 for(const p of state.pets){p.skills=['ward','hit'];p.speed=p.id.endsWith('2')?(p.side==='player'?100:50):60}
 const actions=state.pets.map(p=>({actor:p.id,move:'ward',target:p.id}))
 const run=(side)=>resolve(state,[...actions].reverse(),side?{tieFirst:side}:undefined).events.map(e=>e.actor)
 assert.deepEqual(run(),['player2','player0','player1','enemy0','enemy1','enemy2'])
 assert.deepEqual(run('player'),['player2','player0','enemy0','player1','enemy1','enemy2'])
 assert.deepEqual(run('enemy'),['player2','enemy0','player0','enemy1','player1','enemy2'])
 for(const p of state.pets)p.speed=p.id.endsWith('2')?40:60
 // Two mixed groups: the second starts with the opposite side instead of reusing the first lead.
 assert.deepEqual(run('enemy'),['enemy0','player0','enemy1','player1','player2','enemy2'])
})
test('tie context never promotes slower healing past its target KO or revives a target',()=>{
 const {state}=fixture()
 state.pets.find(p=>p.id==='player0').hp=10
 for(const p of state.pets)p.skills=p.id==='player1'?['heal']:['hit']
 const actions=state.pets.map(p=>p.id==='player1'?{actor:p.id,move:'heal',target:'player0'}
 :{actor:p.id,move:'hit',target:p.side==='player'?'enemy0':'player0'})
 for(const tieFirst of ['player','enemy']){
  const result=resolve(state,actions,{tieFirst})
  assert.ok(result.ok)
  const ko=result.events.findIndex(e=>e.ko&&e.target==='player0')
  assert.ok(ko>=0)
  assert.ok(result.events.findIndex(e=>e.kind==='target_down'&&e.move==='heal'&&e.target==='player0')>ko)
  assert.equal(result.state.pets.find(p=>p.id==='player0').hp,0)
 }
})
test('loopback-only DEV seeding commits before play and reveals only on terminal snapshot',async t=>{
 const prior=process.env.NODE_ENV
 const opts={enabled:true,accounts:['qa-local'],lookupAccount:h=>h==='Bearer synthetic-fixture'?'qa-local':null,seededTies:true}
 process.env.NODE_ENV='production'
 assert.throws(()=>startPractice(opts),/disabled/)
 process.env.NODE_ENV='test'
 assert.throws(()=>startPractice(opts),/disabled/)
 process.env.NODE_ENV='development'
 let server
 try{server=await startPractice(opts)}finally{
  if(prior===undefined)delete process.env.NODE_ENV
  else process.env.NODE_ENV=prior
 }
 t.after(()=>new Promise(resolve=>server.close(resolve)))
 assert.equal(server.address().address,'127.0.0.1')
 const call=async(path,msg)=>{
  const x=await fetch('http://127.0.0.1:'+server.address().port+path,{method:msg?'POST':'GET',headers:{Authorization:'Bearer synthetic-fixture'},body:msg&&JSON.stringify(msg)})
  return {status:x.status,body:await x.json()}
 }
 assert.equal((await call('/start',{seed:'0'.repeat(64)})).status,400)
 let snap=(await call('/start',{})).body
 const start=snap
 const log=[]
 assert.match(snap.rules,/\+ties-v1$/)
 assert.match(snap.tie.commitment,/^[a-f0-9]{64}$/)
 assert.equal('seed' in snap.tie,false)
 assert.deepEqual((await call('/start',{})).body,snap)
 while(!snap.outcome){
  assert.ok(snap.turn<=12)
  const msg={battleId:snap.battleId,turn:snap.turn,id:'lock-'+snap.turn,
   actions:snap.state.pets.filter(p=>p.side==='player'&&p.hp).map(p=>({
    actor:p.id,move:'hit',target:snap.state.pets.find(q=>q.side==='enemy'&&q.hp).id}))}
  assert.equal((await call('/lock',{...msg,tieFirst:'enemy'})).status,400)
  const first=await call('/lock',msg)
  assert.equal(first.status,200)
  assert.deepEqual(await call('/lock',msg),first)
  snap=(await call('/snapshot')).body
  log.push({msg,reply:first.body,snap})
  assert.equal(snap.tie.commitment,start.tie.commitment)
  assert.equal('seed' in snap.tie,Boolean(snap.outcome))
 }
 assert.equal(tieCommitment(snap.tie.seed),start.tie.commitment)
 let replay=structuredClone(start.state)
 for(const item of log){
  const result=resolve(replay,[...item.msg.actions,...selectPracticeAiActions(replay)],{
    tieFirst:tieFirstForTurn(snap.tie.seed,item.msg.turn),
  })
  assert.ok(result.ok)
  assert.deepEqual(result.events,item.reply.events)
  replay=result.state
  if(!item.snap.outcome){
   for(const side of ['player','enemy'])replay.energy[side]=Math.min(100,replay.energy[side]+20)
   for(const p of replay.pets)p.shield=0
  }
  assert.deepEqual(replay,item.snap.state)
 }
 assert.notEqual(tieFirstForTurn(snap.tie.seed,1),tieFirstForTurn(snap.tie.seed,2))
 assert.equal(tieFirstForTurn(snap.tie.seed,1),tieFirstForTurn(snap.tie.seed,3))
})
