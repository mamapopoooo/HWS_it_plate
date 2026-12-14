import assert from 'node:assert/strict'
import {createStorySlice} from './pve-story-slice.mjs'
import {towerLossHint} from './pve-story-enemy.mjs'
import {resolveSixRound} from '../../shared/six/round.mjs'

const pets=[{id:'a',side:'player',hp:12,max:30,speed:40,skills:['hit'],shield:0},
 {id:'h',side:'player',hp:11,max:30,speed:45,skills:['hit','heal'],shield:0},
 {id:'e',side:'enemy',hp:30,max:30,speed:90,skills:['bite'],shield:0}]
pets.push(...['player','enemy','enemy'].map((side,i)=>({id:'inactive-'+i,side,hp:0,max:30,speed:40,skills:['hit'],shield:0})))
const state={pets,energy:{player:45,enemy:0}}
const choices=(which,move='heal')=>[{actor:'a',move:'hit',target:'e'},{actor:'h',move,target:move==='heal'?'a':'e'},{actor:'e',move:'bite',target:which}]
const hint=(events,s=state,level='tower-2',result='loss')=>towerLossHint(level,result,s,events)
for(const [target,marker] of [['a','heal-target-down'],['h','healer-down']]){
 const out=resolveSixRound(state,choices(target));assert(out.ok)
 assert.equal(hint(out.events,out.state),marker)
 assert.equal(hint(out.events.toReversed(),out.state),null)
 assert.equal(hint(out.events,out.state,'story-boss'),null)
 assert.equal(hint(out.events,out.state,'tower-2','win'),null)
 assert.equal(hint(out.events,out.state,'tower-2','draw'),null)
}
const quick=resolveSixRound(state,choices('a','hit'))
assert.equal(hint(quick.events,quick.state),'faster-ko')
const tie=quick.events.map(e=>e.actor==='e'?{...e,initiative:40}:e)
assert.equal(hint(tie,quick.state),null)
assert.equal(hint(quick.events.filter(e=>e.kind!=='damage'),quick.state),null)

const level={id:'tower-qa',requires:[],coin:5,xp:15,enemies:[90,90,90],wounds:{p1:5,p2:5,p3:5},
 enemyRules:['p1','p2','p3'].map((target,i)=>({move:'bite',speed:i===2?12:99,target}))}
const app=createStorySlice(null,[level])
const opening=app.start(level.id).room
const lost=app.turn({id:opening.id,round:1,choices:[
 {actor:'p1',move:'hit',target:'e1'},{actor:'p2',move:'heal',target:'p1'},{actor:'p3',move:'hit',target:'e1'}]})
assert.equal(lost.room.result,'loss')
assert.equal(lost.room.lossHint,'healer-down')
assert.equal(lost.room.reward,null)
assert.equal(lost.coin,0)
assert.equal(app.view().room.lossHint,'healer-down')
const retry=app.start(level.id).room
assert.notEqual(retry.id,opening.id)
assert.equal(retry.lossHint,undefined)
console.log('PASS tower loss hints: resolver evidence, priority, ties/absence, no award, retry cleared')
