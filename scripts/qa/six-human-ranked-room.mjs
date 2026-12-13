import {createHash} from 'node:crypto'
import {openHumanPvpRoom} from './six-human-pvp.mjs'
import {selectPracticeAiActions} from './six-dev-ai.mjs'

const id=x=>typeof x==='string'&&x.length>0&&x.length<=128
const slot=x=>id(x?.id)&&id(x.template)&&id(x.profileVersion)&&Number.isSafeInteger(x.hp)&&x.hp>0&&
 Number.isSafeInteger(x.speed)&&x.speed>=0&&Array.isArray(x.skills)&&x.skills.includes('hit')

// Admission comes from the trusted ranked queue, never the browser. No chat/bot account or settlement.
export function openRankedAiPvpRoom({enabled=false,admission,filename,turnMs=30000}={}){
 const a=admission
 if(!a||a.opponentKind!=='ranked-ai'||a.settlement!=='disabled'||a.rewardEnabled!==false||
    !id(a.battleId)||!id(a.season)||!id(a.ruleVersion)||a.player?.role!=='human'||!id(a.player.account)||
    a.enemy?.role!=='ranked-ai'||Object.hasOwn(a.enemy,'account')||!id(a.enemy.profileId)||
    !['player','enemy'].every(side=>Array.isArray(a[side]?.pets)&&a[side].pets.length===3&&a[side].pets.every(slot)))
  throw Error('Ranked AI admission required')
 const state={energy:{player:45,enemy:45},pets:['player','enemy'].flatMap(side=>a[side].pets.map((p,i)=>({
  id:side+i,side,hp:p.hp,max:p.hp,shield:0,speed:p.speed,skills:[...p.skills]
 })))}
 const key=createHash('sha256').update(JSON.stringify([a.season,a.ruleVersion,a.enemy.profileId,state])).digest('hex')
 return openHumanPvpRoom({enabled,accounts:[a.player.account],roomId:a.battleId,state,filename,turnMs,
  serverOpponent:{kind:'ranked-ai',key,plan:selectPracticeAiActions}})
}
