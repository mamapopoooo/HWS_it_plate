import {selectRankedAi} from '../../server/utils/rankedAiMatch.js'
import {resolveSixRound} from '../../shared/six/round.mjs'
import {selectPracticeAiActions} from './six-dev-ai.mjs'

const highBands=new Set(['PLATINUM','DIAMOND','MASTER'])
const validInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max
const usable=p=>p?.approved===true&&typeof p.version==='string'&&p.version.trim()===p.version&&p.version.length>0&&
 validInt(p.hp,1,10000)&&validInt(p.speed,0,10000)&&Array.isArray(p.skills)&&p.skills.includes('hit')&&
 new Set(p.skills).size===p.skills.length&&p.skills.every(move=>resolveSixRound.moveRule(move))

// The service supplies approved policy; this is not a route, credential issuer, or settlement.
export function buildRankedAiFallback({readPolicy,afterMs}){
 if(typeof readPolicy!=='function')throw Error('QA policy provider required')
 const eligible=(p,player,queueWindow)=>p?.enabled===true&&p.approved===true&&p.season===player.season&&p.ruleVersion===player.ruleVersion&&
  highBands.has(player.band)&&Array.isArray(p.highRankBands)&&p.highRankBands.includes(player.band)&&
  validInt(p.minimumRank,1,Number.MAX_SAFE_INTEGER)&&player.rank>=p.minimumRank&&
  validInt(p.scoreWindow,0,queueWindow)&&p.profiles instanceof Map&&Array.isArray(p.catalog)
 return {afterMs,eligible(player){const p=readPolicy();return highBands.has(player.band)&&
  Array.isArray(p?.highRankBands)&&p.highRankBands.includes(player.band)&&
  validInt(p.minimumRank,1,Number.MAX_SAFE_INTEGER)&&player.rank>=p.minimumRank},select(player,queueWindow){
  const p=readPolicy()
  if(!eligible(p,player,queueWindow))return null
  const templates=new Set([...p.profiles].filter(([,x])=>usable(x)).map(([id])=>id))
  const catalog=p.catalog.filter(bot=>bot?.approved===true&&bot.season===player.season&&bot.ruleVersion===player.ruleVersion)
  const bot=selectRankedAi({points:player.rank,tier:player.band},catalog,templates,{scoreWindow:p.scoreWindow})
  if(!bot)return null
  return {kind:bot.kind,profileId:bot.id,band:bot.tier,rank:bot.score,season:player.season,ruleVersion:player.ruleVersion,
   pets:bot.teams.map((template,i)=>{
    const x=p.profiles.get(template)
    return {id:'ranked-ai:'+bot.id+':'+i,template,profileVersion:x.version,hp:x.hp,speed:x.speed,skills:[...x.skills]}
   })}
 }}
}

export function runRankedAiRound(room,state,humanActions){
 if(room?.opponentKind!=='ranked-ai'||room.settlement!=='disabled'||!Array.isArray(state?.pets)||
    !Array.isArray(humanActions))return {ok:false,code:'NOT_RANKED_AI'}
 const bound=['player','enemy'].every(side=>Array.isArray(room[side]?.pets)&&room[side].pets.length===3&&
  room[side].pets.every((p,i)=>{
   const pet=state.pets.filter(x=>x.side===side)[i]
   return pet?.id===p.id&&pet.max===p.hp&&pet.speed===p.speed&&JSON.stringify(pet.skills)===JSON.stringify(p.skills)
  }))
 const humanIds=new Set(room.player.pets.map(p=>p.id))
 if(!bound||humanActions.some(a=>!humanIds.has(a?.actor)))return {ok:false,code:'RANKED_AI_STATE_MISMATCH'}
 const ai=selectPracticeAiActions(state)
 return ai?resolveSixRound(state,[...humanActions,...ai]):{ok:false,code:'RANKED_AI_NO_PLAN'}
}
