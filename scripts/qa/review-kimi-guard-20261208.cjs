// 只执行固定计划中的前置守卫片段，不是三宠完整核心验收。
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ref = '02b861db000c27fccf2eb4d0cd57850a2ecad6d1'
const plan = execFileSync('git', ['show', `${ref}:docs/superpowers/plans/2026-12-04-duel-v1-three-pet.md`], {encoding:'utf8'})
const block = plan.split('```js').map(x => x.split('```')[0]).find(x => x.includes('function validateBattleState'))
assert(block)
const code = block.replace(/^import .*$/gm, '').replace(/export /g, '')
let configCalls = 0, activeCalls = 0, rngCalls = 0
const run = new Function('validateDuelV1Config','activePet', `${code}; return {validatePlayerAction,submitPlayerAction}`)(
  () => { configCalls++ }, (s,side) => {activeCalls++;return s.teams[side].pets[s.teams[side].activeIndex]},
)
const pet = id => ({instanceId:id,maxHp:100,hp:100,baseAtk:10,baseDef:10,spd:10,
  skills:[{id:'sim-skill',cost:1,cooldown:1,remainingCooldown:0}],shield:{value:0,turns:0},
  atkBuff:{ratio:0,turns:0},stunCharges:0,burn:null})
const state = () => ({schemaVersion:1,turn:1,actionCursor:0,eventCursor:0,rngCursor:0,
  log:[],environment:{},intents:{},tieBreakSide:'player',status:'active',phase:'awaiting_player',
  teams:Object.fromEntries(['player','enemy'].map(side=>[side,{energy:50,activeIndex:0,pets:[1,2,3].map(i=>pet(side+i))}]))})
assert.equal(run.validatePlayerAction(state(),{type:'basic'},{}),null)
const cases = {
  missingPets:s=>{s.phase='awaiting_replacement';delete s.teams.player.pets},
  missingSkills:s=>{delete s.teams.player.pets[0].skills},
  duplicateInstance:s=>{s.teams.player.pets[1].instanceId='player1'},
  invalidActive:s=>{s.teams.player.activeIndex=3},
  nonNumericHp:s=>{s.teams.player.pets[0].hp='1'},
  nonNumericEnergy:s=>{s.teams.player.energy=NaN},
  nonNumericCooldown:s=>{s.teams.player.pets[0].skills[0].remainingCooldown=Infinity},
}
const results=[]
for(const [name,mutate] of Object.entries(cases)) {
  const s=state(); mutate(s)
  const before=structuredClone(s), configBefore=configCalls, activeBefore=activeCalls
  const result=run.submitPlayerAction(s,{type:'replace',petInstanceId:'player2'},{},()=>{rngCalls++;return .5})
  assert.equal(result.code,'STATE_INVALID');assert.equal(result.ok,false)
  assert.equal(result.state,s);assert.deepEqual(s,before);assert.deepEqual(result.events,[])
  assert.equal(configCalls,configBefore);assert.equal(activeCalls,activeBefore);assert.equal(rngCalls,0)
  results.push({name,code:result.code,unchanged:true,events:0,rngCalls:0})
}
const out=path.resolve('docs/测试证据/KIMI守卫复验-20261208')
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({ref,scope:'extracted_plan_guard_only_with_stubbed_config_and_activePet',validBasicControl:true,results},null,2)+'\n')
console.log(`KIMI guard: ${results.length}/7 passed; valid basic control passed`)
