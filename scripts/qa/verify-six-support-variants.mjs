import assert from 'node:assert/strict'
import { resolveSixRound as resolve } from '../../shared/six/round.mjs'
import { fixture } from './six-replay-fixture.mjs'

// Proposal arithmetic only: not equippable moves and never imported by application routes.
const allied=['player0','player1','player2']
const enemy=['enemy0','enemy1','enemy2']
const rule=resolve.moveRule
const hp=(state)=>allied.map(id=>state.pets.find(p=>p.id===id).hp)
const split=(budget)=>allied.map((_,i)=>Math.floor(budget/3)+(i<budget%3?1:0))
const allHit=allied.map(actor=>({actor,move:'hit',target:enemy[0]}))
const enemyWards=enemy.map(actor=>({actor,move:'ward',target:enemy[0]}))
const incoming=(targets)=>enemy.map((actor,i)=>targets[i]
 ? {actor,move:'hit',target:targets[i]} : enemyWards[i])
function state(hps,ownedEnergy=100){
 const s=fixture().state
 s.energy.player=ownedEnergy
 s.pets.forEach(p=>{
  p.skills=p.side==='player'?['hit','heal','ward']:['hit','ward']
  if(p.side==='player'){p.hp=hps[allied.indexOf(p.id)];p.max=50}
  else{p.hp=100;p.max=100}
 })
 return s
}
function round(s,mine,other){
 const valid=resolve(s,[...mine,...other])
 assert.equal(valid.ok,true,valid.code)
 return valid
}
function arm(s,move,actor,target,mine=allHit,other=enemyWards){
 const commands=mine.map(a=>a.actor===actor?{actor,move,target}:a)
 return round(s,commands,other)
}
function splitAtSameInitiative(s,move,actor){
 const next=structuredClone(s)
 const cost=rule(move).cost
 assert.ok(next.energy.player>=cost,'shared energy would overdraw')
 next.energy.player-=cost
 if(!next.pets.find(p=>p.id===actor).hp)return next
 split(rule(move).value).forEach((value,i)=>{
  const pet=next.pets.find(p=>p.id===allied[i])
  if(pet.hp===0)return // cannot revive and no redistribution
  if(move==='heal')pet.hp+=Math.min(value,pet.max-pet.hp)
  else pet.shield+=value
 })
 return next
}
const total=arr=>arr.reduce((s,n)=>s+n,0)
const absorbed=events=>total(events.filter(e=>allied.includes(e.target)).map(e=>e.absorbed??0))
const healActor=allied[2], wardActor=allied[0]
assert.deepEqual(split(rule('heal').value),[12,11,11])
assert.deepEqual(split(rule('ward').value),[10,9,9])
assert.ok(60+rule('ward').offset>60+rule('hit').offset)
assert.ok(58+rule('heal').offset<60+rule('hit').offset)

// Spread damage: same pre-turn HP, enemy, speed and shared energy within each comparison.
const spreadStart=state([28,27,30])
const emergency=arm(spreadStart,'heal',healActor,allied[1])
const area=splitAtSameInitiative(spreadStart,'heal',healActor)
assert.equal(emergency.state.energy.player,area.energy.player)
assert.ok(emergency.events.some(e=>e.kind==='heal'&&e.amount===23))
assert.equal(total(hp(area))-total(hp(spreadStart)),34)
const spreadIncoming=incoming(allied)
const heavySpread=arm(state([40,40,40]),'ward',wardActor,allied[0],allHit,spreadIncoming)
const thinSpread=round(splitAtSameInitiative(state([40,40,40]),'ward',wardActor),allHit,spreadIncoming)
assert.equal(heavySpread.state.energy.player,thinSpread.state.energy.player)
assert.equal(absorbed(heavySpread.events),18);assert.equal(absorbed(thinSpread.events),28)

// Focus fire: follow-up uses the same two primitive hits for both heal choices.
const focusHealState=state([12,50,50])
const focusedEmergency=arm(focusHealState,'heal',healActor,allied[0]).state
const focusedArea=splitAtSameInitiative(focusHealState,'heal',healActor)
const twoOnFirst=incoming([allied[0],allied[0]])
assert.deepEqual([hp(round(focusedEmergency,allHit,twoOnFirst).state)[0],
 hp(round(focusedArea,allHit,twoOnFirst).state)[0]],[10,0])
const allOnFirst=incoming(Array(3).fill(allied[0]))
const thickFocus=arm(state([40,40,40]),'ward',wardActor,allied[0],allHit,allOnFirst)
const thinFocus=round(splitAtSameInitiative(state([40,40,40]),'ward',wardActor),allHit,allOnFirst)
assert.deepEqual([hp(thickFocus.state)[0],hp(thinFocus.state)[0]],[14,0])

// Late healing: the last slot is still alive, but the originally chosen target went down first.
const late=state([18,30,30])
const lethalEarly=incoming([allied[0]])
const oldLate=arm(late,'heal',healActor,allied[0],allHit,lethalEarly)
assert.ok(oldLate.events.some(e=>e.kind==='target_down'&&e.move==='heal'))
const afterHits=round(late,allHit,lethalEarly).state
const lateArea=splitAtSameInitiative(afterHits,'heal',healActor)
assert.deepEqual(hp(oldLate.state),[0,30,30])
assert.deepEqual(hp(lateArea),[0,41,41])
assert.equal(oldLate.state.energy.player,lateArea.energy.player)

// Shared energy: neither version can buy an additional action or overdraw the side.
const budget=state([20,30,40],30)
const both=[{actor:wardActor,move:'ward',target:allied[0]},allHit[1],
 {actor:healActor,move:'heal',target:allied[1]}]
assert.equal(resolve(budget,[...both,...enemyWards]).code,'ENERGY_INSUFFICIENT')
assert.equal(rule('ward').cost+rule('heal').cost,40)
assert.throws(()=>splitAtSameInitiative(splitAtSameInitiative(budget,'ward',wardActor),'heal',healActor),/overdraw/)

console.log('Spread: healing 23 single / 34 area; shield absorption 18 thick / 28 spread.')
console.log('Focus: emergency leaves 10 HP vs 0; thick ward leaves 14 HP vs 0.')
console.log('Late healing: [0,30,30] single vs [0,41,41] split; never revives. At 30 shared spirit, 15+25 still rejected.')
