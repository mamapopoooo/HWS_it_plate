import {resolveSixRound} from "../../shared/six/round.mjs"
import {enemyChoices} from "./pve-story-enemy.mjs"
import assert from 'node:assert/strict'
import {zhangeBossPractice} from './pve-story-zhange-practice.fixture.mjs'
import {createStorySlice} from './pve-story-slice.mjs'
import {zhangeStages} from './pve-story-chapter-zhange.mjs'
import {towerStages} from './pve-story-tower.mjs'
function play(level,choose){
 const a=createStorySlice(null,[{...level,requires:[]}]);let v=a.start(level.id)
 for(let n=0;n<12&&!v.room.result;n++){
  const {room:r}=v;
  v=a.turn({id:r.id,round:r.round,choices:choose(r)})
 }
 return [v.room.result,v.room.round,v.room.state.pets.filter(p=>p.side==='player').map(p=>p.hp)]
}
const hits=r=>r.state.pets.filter(p=>p.side==='player'&&p.hp).map(p=>({actor:p.id,move:'hit',target:r.state.pets.find(p=>p.side==='enemy'&&p.hp).id}))

function pure(level){
 const a=createStorySlice(null,[{...level,requires:[]}]);const seed=a.start(level.id).room.state
 let states=[seed], examined=0
 for(let round=1;states.length&&round<=12;round++){
  const next=new Map()
  for(const state of states){
   const team=state.pets.filter(p=>p.side==='player'&&p.hp)
   const foes=state.pets.filter(p=>p.side==='enemy'&&p.hp)
   const reply=enemyChoices(state,level,round)
   let moves=[[]]
   for(const p of team)moves=moves.flatMap(list=>foes.map(f=>[...list,{actor:p.id,move:'hit',target:f.id}]))
   for(const acts of moves){
    const out=resolveSixRound(state,[...acts,...reply]);examined++
    const status=out.state
    const own=status.pets.some(p=>p.side==='player'&&p.hp)
    const enemy=status.pets.some(p=>p.side==='enemy'&&p.hp)
    if(own&&!enemy)return {won:true,examined}
    if(!own||!enemy)continue
    status.energy.player=Math.min(100,status.energy.player+20)
    if(level.enemyEnergy!==undefined)status.energy.enemy=Math.min(100,status.energy.enemy+20)
    const key=JSON.stringify([status.energy,status.pets.map(p=>[p.hp,p.shield])])
    next.set(key,status)
   }
  }
  states=[...next.values()]
 }
 return {won:false,examined}
}
const boss=zhangeStages.at(-1)
assert.deepEqual([boss.id,boss.coin,boss.xp],['zhange-boss',20,30])
assert.deepEqual([play(boss,hits)[0],...towerStages.filter(x=>['tower-5','tower-10'].includes(x.id)).map(x=>play(x,hits)[0])],['loss','loss','loss'])
assert.equal(play(boss,r=>zhangeBossPractice(r,false))[0],'win')
assert.equal(play(boss,r=>zhangeBossPractice(r,true))[0],'win')
console.log('PASS Windows late tactics', ['blind', 'focus+heal', 'ward+flank'].map((label,i)=>[label,play(boss,[hits,r=>zhangeBossPractice(r,false),r=>zhangeBossPractice(r,true)][i])]))

const all=pure(boss);assert.deepEqual(all,{won:false,examined:386});console.log(all)
