import {resolveSixRound} from '../../shared/six/round.mjs'

const ruleOf = resolveSixRound.moveRule
const living = (state,side) => state.pets.filter(p=>p.side===side&&p.hp>0)

// QA policy only. Plans are based on the round-opening snapshot and remain subject to the resolver.
export function selectPracticeAiActions(state) {
 const allies=living(state,'enemy')
 const foes=living(state,'player')
 if(!allies.length || !foes.length)return null
 let energy=state.energy.enemy
 const ordered=pets=>[...pets].sort((a,b)=>a.hp/a.max-b.hp/b.max)
 const lowestFoe=ordered(foes)[0]
 const danger=Math.max(0,...foes.flatMap(p=>p.skills.map(ruleOf)
   .filter(r=>r && r.mode!=='ally' && r.cost<=state.energy.player).map(r=>r.value)))
 const planned=new Map()
 const targetUsed={ward:new Set(),heal:new Set()}
 const enqueue=(actor,move,target=null)=>{
   const rule=ruleOf(move)
   if(!rule || !actor.skills.includes(move) || rule.cost>energy || planned.has(actor.id))return false
   energy-=rule.cost
   planned.set(actor.id,{actor:actor.id,move,target:target?.id??null})
   return true
 }

 // Reserve shared energy for protection and recovery before considering group damage.
 for(const move of ['ward','heal']){
   const targets=ordered(allies).filter(p=>move==='ward'? p.hp+p.shield<=danger : p.hp<p.max)
   for(const actor of allies){
     const target=targets.find(p=>!targetUsed[move].has(p.id))
     if(target&&enqueue(actor,move,target))targetUsed[move].add(target.id)
   }
 }
 for(const actor of allies){
   if(planned.has(actor.id))continue
   if(foes.length>1&&enqueue(actor,'cleave'))continue
   if(!enqueue(actor,'hit',lowestFoe))return null
 }
 return allies.map(actor=>planned.get(actor.id))
}
