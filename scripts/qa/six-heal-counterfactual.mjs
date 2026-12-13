import {resolveSixRound as resolve} from '../../shared/six/round.mjs'
import {selectPracticeAiActions as baseline} from './six-dev-ai.mjs'

const rule=resolve.moveRule
const initiative=(actor,move)=>actor.speed+rule(move).offset
const living=(s,side)=>s.pets.filter(p=>p.side===side&&p.hp>0)
const byHealth=(a,b)=>a.hp/a.max-b.hp/b.max
const spent=actions=>actions.reduce((sum,a)=>sum+rule(a.move).cost,0)

// Public-snapshot upper bound: assume all living foes legally focus one target.
// Include equal initiative as potentially earlier; allow one move per actor and one shared budget.
function threatBefore(foes,energy,cutoff){
 const possible=foes.map(actor=>actor.skills.flatMap(move=>{
  const r=rule(move)
  return r&&r.mode!=='ally'&&initiative(actor,move)>=cutoff?[r]:[]
 }))
 function maximum(index,left){
  if(index===possible.length)return 0
  return Math.max(maximum(index+1,left),...possible[index].filter(r=>r.cost<=left)
   .map(r=>r.value+maximum(index+1,left-r.cost)))
 }
 return maximum(0,energy)
}

export function selectCounterfactual(state,mode){
 const actions=baseline(state)
 if(!actions||mode==='baseline')return actions
 const allies=living(state,'enemy'), foes=living(state,'player')
 const byId=new Map(allies.map(p=>[p.id,p]))
 const fallback=[...foes].sort(byHealth)[0]
 const injured=[...allies].filter(p=>p.hp<p.max).sort(byHealth)
 const hpWithShield=p=>p.hp+p.shield
 const risk=cutoff=>threatBefore(foes,state.energy.player,cutoff)
 const survival=(pet,cutoff,plan)=>{
   if(hpWithShield(pet)>risk(cutoff))return true
   return plan.some(action=>{
     if(action.move!=='ward'||action.target!==pet.id)return false
     const w=byId.get(action.actor), early=initiative(w,'ward')
     return early>cutoff && hpWithShield(w)>risk(early) && hpWithShield(pet)>risk(early) &&
       hpWithShield(pet)+rule('ward').value>risk(cutoff)
   })
 }
 return actions.reduce((plan,action,i)=>{
   if(action.move!=='heal')return plan
   const healer=byId.get(action.actor), at=initiative(healer,'heal')
   const canHeal=(patient,p)=>survival(healer,at,p)&&survival(patient,at,p)
   const safe=injured.find(patient=>canHeal(patient,plan))
   if(safe){plan[i]={...action,target:safe.id};return plan}
   if(mode==='ward-then-safe'){
    for(const patient of injured)for(const actor of allies){
     if(!actor.skills.includes('ward')||actor.id===healer.id||initiative(actor,'ward')<=at)continue
     const k=plan.findIndex(a=>a.actor===actor.id&&a.move!=='heal')
     if(k<0)continue
     for(const protect of new Set([healer,patient])){
      const alternative=plan.map((a,j)=>j===k?{actor:actor.id,move:'ward',target:protect.id}
       :j===i?{...action,target:patient.id}:a)
      if(spent(alternative)<=state.energy.enemy&&canHeal(patient,alternative))return alternative
     }
    }
   }
   plan[i]={actor:healer.id,move:'hit',target:fallback.id}
   return plan
 },actions.slice())
}
