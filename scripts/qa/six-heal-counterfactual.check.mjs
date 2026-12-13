import assert from 'node:assert/strict'
import test from 'node:test'
import {fixture} from './six-replay-fixture.mjs'
import {resolveSixRound as resolve} from '../../shared/six/round.mjs'
import {selectCounterfactual as choose} from './six-heal-counterfactual.mjs'

function threatened(){
 const {state}=fixture()
 for(const pet of state.pets)pet.skills=pet.side==='player'?['hit']:['hit',['ward','heal','cleave'][Number(pet.id.at(-1))]]
 // Use the opening state after one ordinary hit; only one opposing hitter remains.
 for(const p of state.pets)if(['player1','player2'].includes(p.id))p.hp=0
 for(const p of state.pets)if(['enemy1','enemy2'].includes(p.id))p.hp=p.max-resolve.moveRule('hit').value
 // Stable team ordering makes the low-health attacker the original first triage target.
 const p=state.pets.indexOf(state.pets.find(p=>p.id==='enemy1'))
 ;[state.pets[p],state.pets[p+1]]=[state.pets[p+1],state.pets[p]]
 return state
}
const action=(plan,actor)=>plan.find(p=>p.actor===actor)
const run=(s,plan)=>resolve(s,[...plan,{actor:'player0',move:'hit',target:'enemy1'}])
test('unsafe slow heal gives way to hit from the same public snapshot',()=>{
 const s=threatened(), before=structuredClone(s)
 const base=choose(s,'baseline'), safe=choose(s,'safe-heal')
 assert.equal(action(base,'enemy1').move,'heal')
 assert.equal(action(safe,'enemy1').move,'hit')
 const first=run(s,base)
 assert.ok(first.ok && first.events.some(x=>x.actor==='enemy1'&&x.move==='heal'&&x.kind==='cancelled'))
 assert.deepEqual(s,before)
 assert.deepEqual(choose(s,'safe-heal'),safe)
 assert.deepEqual(choose({...s,lockedOpponentActions:[{actor:'player0',move:'hit',target:'enemy1'}]},'safe-heal'),safe)
})
test('an already equipped faster ward can secure a vulnerable healer without peeking at locks',()=>{
 const s=threatened()
 const safe=choose(s,'ward-then-safe')
 assert.deepEqual(action(safe,'enemy0'),{actor:'enemy0',move:'ward',target:'enemy1'})
 assert.deepEqual(action(safe,'enemy1'),{actor:'enemy1',move:'heal',target:'enemy1'})
 const r=run(s,safe)
 assert.equal(r.ok,true)
 const shield=r.events.findIndex(x=>x.kind==='shield'&&x.actor==='enemy0')
 const attack=r.events.findIndex(x=>x.kind==='damage'&&x.target==='enemy1'&&x.absorbed>0)
 const heal=r.events.findIndex(x=>x.kind==='heal'&&x.actor==='enemy1'&&x.amount>0)
 assert.ok(shield>=0&&attack>shield&&heal>attack)
 assert.equal(r.state.energy.enemy,s.energy.enemy-resolve.moveRule('ward').cost-resolve.moveRule('heal').cost)
})
