import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { fixture } from './six-replay-fixture.mjs'
import { selectPracticeAiActions as chooseAi } from './six-dev-ai.mjs'
import { resolveSixRound as resolve } from '../../shared/six/round.mjs'
import { tieFirstForTurn } from './six-dev-ties.mjs'
import { selectCounterfactual } from './six-heal-counterfactual.mjs'

const SIDES=['player','enemy']
const roles=['ward','heal','cleave'] // exactly the DEV synthetic room's three specialties
const clone=structuredClone
const alive=(s,side)=>s.pets.filter(p=>p.side===side&&p.hp>0)
const sum=(list)=>list.reduce((a,b)=>a+b,0)
const moveCost=(actions)=>sum(actions.map(a=>resolve.moveRule(a.move).cost))
const signature=(value)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')

function initial(modes,priority,rotate) {
 const {state}=fixture()
 assert.deepEqual(state.energy,{player:100,enemy:100})
 for(const side of SIDES){
   const team=alive(state,side)
   team.forEach((p,index)=>{
     assert.equal(p.hp,30);assert.equal(p.speed,60-index)
     p.skills=modes[side]==='hit-only'||modes[side]==='no-'+roles[index]?['hit']:['hit',roles[index]]
   })
 }
 const team=side=>{const a=alive(state,side);return rotate?[...a.slice(1),a[0]]:a}
 state.pets=[...team(priority),...team(SIDES.find(s=>s!==priority))]
 return state
}
function plan(state,side,policy){
 const choose=view=>policy?selectCounterfactual(view,policy):chooseAi(view)
 if(side==='enemy')return choose(state)
 const flipped=clone(state)
 flipped.energy={player:state.energy.enemy,enemy:state.energy.player}
 for(const pet of flipped.pets)pet.side=pet.side==='player'?'enemy':'player'
 return choose(flipped)
}
function play(spec) {
 let state=initial(spec.modes,spec.priority,spec.rotate)
 const rounds=[]
 const totals=()=>Object.fromEntries(SIDES.map(side=>[side,sum(alive(state,side).map(p=>p.hp))]))
 for(let turn=1;turn<=12;turn++){
  const before={...state.energy}
  const actions=Object.fromEntries(SIDES.map(side=>[side,plan(state,side,spec.policies?.[side])]))
  const used={}
  for(const side of SIDES){
   assert.ok(actions[side],spec.name+' invalid AI')
   assert.equal(actions[side].length,alive(state,side).length)
   used[side]=moveCost(actions[side]);assert.ok(used[side]<=before[side],spec.name+' overdraw')
  }
  const tie=spec.seed?{tieFirst:tieFirstForTurn(spec.seed,turn)}:undefined
  const result=resolve(state,SIDES.flatMap(side=>actions[side]),tie)
  assert.equal(result.ok,true,spec.name+' '+result.code)
  for(const side of SIDES)assert.equal(result.state.energy[side],before[side]-used[side])
  state=result.state
  const hp=totals()
  rounds.push({turn,before,used,after:{...state.energy},hp,actions,events:result.events,...(tie?{tieFirst:tie.tieFirst}:{})})
  if(hp.player===0||hp.enemy===0||turn===12){
   const outcome=hp.player===hp.enemy?'draw':hp.player>hp.enemy?'player':'enemy'
   return {...spec,turns:turn,battleEnd:turn===12?'turn-cap':'knockout',outcome,hp,rounds}
  }
  // Repeat existing six-dev-lock.mjs QA lifecycle unchanged (not production balance).
  for(const side of SIDES)state.energy[side]=Math.min(100,state.energy[side]+20)
  for(const p of state.pets)p.shield=0
 }
 throw Error('No outcome')
}
const cases=[]
for(const rotate of [false,true]){
 for(const priority of SIDES){
  cases.push({name:'mirror-'+priority+(rotate?'-rotated':''),family:'mirror',modes:{player:'full',enemy:'full'},priority,rotate})
 }
}
for(const ablation of ['hit-only','no-ward','no-heal','no-cleave']){
 for(const full of SIDES){
  for(const priority of SIDES){
   cases.push({name:ablation+'-full-'+full+'-priority-'+priority,family:ablation,modes:Object.fromEntries(SIDES.map(side=>[side,side===full?'full':ablation])),priority,rotate:false})
  }
 }
}
const seeded=process.argv.includes('--seeded')
const testSeeds=['0','1','2','3','4','5','6','7','8','9'].map(c=>c.repeat(64))
const pair=SIDES.map(side=>testSeeds.find(seed=>tieFirstForTurn(seed,1)===side))
assert.ok(pair.every(Boolean))
const counter=process.argv.includes('--heal-counterfactual')
const counterCases=cases.filter(c=>c.family==='mirror'&&c.priority==='player').flatMap(c=>pair.flatMap(seed=>[
 {...c,name:c.name+'-baseline-'+tieFirstForTurn(seed,1),seed,policies:{player:'baseline',enemy:'baseline'}},
 ...['safe-heal','ward-then-safe'].flatMap(policy=>SIDES.map(side=>({
   ...c,seed,name:c.name+'-'+tieFirstForTurn(seed,1)+'-'+side+'-'+policy,
   policies:Object.fromEntries(SIDES.map(s=>[s,s===side?policy:'baseline']))
 })))
]))
const suite=counter ? counterCases : seeded ? cases.filter(c=>c.family==='mirror').flatMap(c=>pair.map(seed=>({
 ...c,name:c.name+'-first-'+tieFirstForTurn(seed,1),seed,
}))) : cases
const rows=suite.map(play)
if (seeded&&!counter) for(const seed of pair)for(const rotate of [false,true]){
 const same=rows.filter(r=>r.seed===seed&&r.rotate===rotate)
 assert.equal(same.length,2)
 assert.equal(same[0].outcome,same[1].outcome,'fixed roster side still determines the result')
 assert.deepEqual(same[0].rounds.map(r=>r.events),same[1].rounds.map(r=>r.events))
}
assert.deepEqual(rows,suite.map(play),'deterministic replay drift')
const report={
 provenance:{
  commit:'4183a29455fd6cd256dc1e6e88098a4bee81fe28',
  hpSpeed:'scripts/qa/six-replay-fixture.mjs fixture(): HP/max 30; speed 60,59,58; shield 0; side energy 100',
  actions:'scripts/qa/six-dev-lock.mjs hit+ward/heal/cleave, shared/six/round.mjs verbatim embedded in V8',
  lifecycle:'six-dev-lock.mjs: turn cap 12, +20 energy (max 100), shields clear between rounds',
  caveat:'Synthetic role/slot matrix, not pets.json, not a battle formula, not human win rate.',
 },
 digest:signature(rows),
 rows,
}
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2))
else{
 const compact=rows.map(g=>{
  const count={}
  for(const r of g.rounds)for(const side of SIDES)for(const a of r.actions[side])count[a.move]=(count[a.move]??0)+1
  return {case:g.name,winner:g.outcome,turn:g.turns,hp:g.hp.player+':'+g.hp.enemy,
   plays:['ward','heal','cleave','hit'].map(m=>count[m]??0).join('/'),
   energyFloor:Math.min(...g.rounds.flatMap(t=>Object.values(t.after))),
   first:g.rounds[0].events.slice(0,2).map(e=>e.actor+':'+e.move).join('|')}
 })
 console.table(compact)
 console.log('cases='+rows.length+' rounds='+sum(rows.map(g=>g.turns))+' deterministicSha256='+report.digest+' overdraw=0')
}
