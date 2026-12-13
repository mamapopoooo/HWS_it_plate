import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveSixRound } from '../../shared/six/round.mjs'
import { selectPracticeAiActions as select } from './six-dev-ai.mjs'

const row=(id,side,skills,hp=30)=>({id,side,skills,hp,max:30,shield:0,speed:60})
const state=(energy=100)=>({
 energy:{player:100,enemy:energy},
 pets:[
  row('p1','player',['hit']),row('p2','player',['hit']),row('p3','player',['hit']),
  row('e1','enemy',['hit','ward']),row('e2','enemy',['hit','heal']),row('e3','enemy',['hit','cleave'])
 ]
})
const legal=(s,ai)=>{
 const player=s.pets.filter(p=>p.side==='player'&&p.hp>0).map(p=>({actor:p.id,move:'hit',target:ai[0].actor}))
 const result=resolveSixRound(s,[...player,...ai])
 assert.equal(result.ok,true,result.code)
 return result
}

test('differentiates protect/heal/area and accepts the complete plan at shared rule cost',()=>{
 const s=state()
 s.pets[3].hp=10
 s.pets[4].hp=27
 const before=structuredClone(s)
 const ai=select(s)
 assert.deepEqual(ai,[
  {actor:'e1',move:'ward',target:'e1'},
  {actor:'e2',move:'heal',target:'e1'},
  {actor:'e3',move:'cleave',target:null},
 ])
 assert.deepEqual(select(s),ai)
 assert.deepEqual(s,before)
 const result=legal(s,ai)
 const used=ai.reduce((n,a)=>n+resolveSixRound.moveRule(a.move).cost,0)
 assert.equal(result.state.energy.enemy,s.energy.enemy-used)
 assert.equal(result.events.some(e=>e.kind==='shield'&&e.actor==='e1'),true)
})
test('protects with limited shared energy; unavailable specials fall back to legal hit',()=>{
 const s=state(resolveSixRound.moveRule('ward').cost)
 s.pets[3].hp=10
 const ai=select(s)
 assert.deepEqual(ai.map(a=>a.move),['ward','hit','hit'])
 assert.equal(legal(s,ai).state.energy.enemy,0)
 const poor=state(0)
 poor.pets[3].hp=10
 assert.deepEqual(select(poor).map(a=>a.move),['hit','hit','hit'])
 legal(poor,select(poor))
})
test('never uses unknown, unequipped or fallen-target actions, and skips area for one foe',()=>{
 const s=state()
 s.pets[1].hp=0
 s.pets[2].hp=0
 s.pets[3].hp=0
 s.pets[4].skills=['hit','unknown']
 assert.deepEqual(select(s),[
  {actor:'e2',move:'hit',target:'p1'},
  {actor:'e3',move:'hit',target:'p1'},
 ])
 legal(s,select(s))
 s.pets[4].skills=['unknown']
 assert.equal(select(s),null)
})
test('fully healthy team does not heal/ward without a threat; exposed rule copy cannot change balance',()=>{
 const s=state()
 const copy=resolveSixRound.moveRule('hit')
 copy.cost=999
 assert.notEqual(resolveSixRound.moveRule('hit').cost,999)
 assert.equal(resolveSixRound.moveRule('__proto__'),null)
 assert.deepEqual(select(s).map(a=>a.move),['hit','hit','cleave'])
 legal(s,select(s))
})


test('turn order can defeat an initially living heal target; next plan never chooses the dead pet',()=>{
 const s=state(resolveSixRound.moveRule('heal').cost)
 s.pets[3].hp=10
 s.pets[3].skills=['hit'] // deliberately no ward so faster incoming hit can KO it
 const plan=select(s)
 assert.deepEqual(plan[1],{actor:'e2',move:'heal',target:'e1'})
 const result=legal(s,plan)
 assert.ok(result.events.some(e=>e.kind==='damage'&&e.ko&&e.target==='e1'))
 assert.ok(result.events.some(e=>e.kind==='target_down'&&e.move==='heal'&&e.target==='e1'))
 assert.equal(result.state.pets[3].hp,0)
 const next=select(result.state)
 assert.ok(next && next.every(action=>action.actor!=='e1'&&action.target!=='e1'))
})

test('the sum of multiple affordable skills reserves shared energy before area fallback',()=>{
 const costs=['ward','heal'].map(move=>resolveSixRound.moveRule(move).cost)
 const s=state(costs[0]+costs[1])
 s.pets[3].hp=10
 const ai=select(s)
 assert.deepEqual(ai.map(a=>a.move),['ward','heal','hit'])
 assert.equal(legal(s,ai).state.energy.enemy,0)
})
