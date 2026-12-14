import { resolveSixRound } from '../../shared/six/round.mjs'

export function enemySkills(rule){
 return [...new Set([rule?.move??'thorn',rule?.alternating?.move,'thorn'].filter(Boolean))]
}

export function enemyChoices(state,level,round){
 const opponents=state.pets.filter(p=>p.side==='player'&&p.hp).sort((a,b)=>a.hp-b.hp)
 const allies=state.pets.filter(p=>p.side==='enemy'&&p.hp)
 let energy=state.energy.enemy
 return state.pets.filter(p=>p.side==='enemy').flatMap((pet,i)=>{
  if(!pet.hp)return []
  const rule=level.enemyRules?.[i]
  const phase=round%2===0&&rule?.alternating?{...rule,...rule.alternating}:rule
  const planned=phase?.move??'thorn', plannedRule=resolveSixRound.moveRule(planned)
  if(!plannedRule||!pet.skills.includes(planned))throw Error('Invalid QA enemy rule')
  const fallback=plannedRule.cost>energy
  const move=fallback?'thorn':planned
  const selected=phase?.targets?.length?phase.targets[(round-1)%phase.targets.length]:phase?.target
  const chosenRule=resolveSixRound.moveRule(move)
  const pool=chosenRule.mode==='ally'?allies:opponents
  const target=chosenRule.mode==='all'?null:(pool.find(p=>p.id===selected)??(chosenRule.mode==='ally'?pet:pool[0])).id
  energy-=chosenRule.cost
  return [{actor:pet.id,move,target,...(phase?.warn?{warn:true,signal:fallback?'灵力不足 · 轻击':phase.signal}:{})}]
 })
}
