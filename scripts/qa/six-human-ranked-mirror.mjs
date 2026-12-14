import {resolveSixRound} from '../../shared/six/round.mjs'

const label = value => typeof value==='string' && /^[a-z0-9_-]{1,64}$/i.test(value)
const integer = (value,min,max) => Number.isSafeInteger(value) && value>=min && value<=max

// HUMAN_PVP_QA_ONLY. The catalog must be curated from approved public/synthetic lineups, never live drafts.
export function selectDeadlineMirror(select, profile, scoreWindow) {
  const {season,band,ruleVersion,rank}=profile
  const seed=select(Object.freeze({season,band,ruleVersion,rank}),scoreWindow)
  if(seed?.approved!==true||seed.season!==season||seed.band!==band||seed.ruleVersion!==ruleVersion||
     !integer(seed.rank,0,Number.MAX_SAFE_INTEGER)||Math.abs(rank-seed.rank)>scoreWindow||
     !Array.isArray(seed.pets)||seed.pets.length!==3||!seed.pets.every(p=>
      label(p?.template)&&label(p.profileVersion)&&integer(p.hp,1,10000)&&integer(p.speed,0,10000)&&
      Array.isArray(p.skills)&&p.skills.includes('hit')&&p.skills.length===new Set(p.skills).size&&
      p.skills.every(skill=>typeof skill==='string'&&resolveSixRound.moveRule(skill))))return null
  return {kind:'ranked-ai', profileId:'qa-deadline-mirror', season,band,ruleVersion,rank:seed.rank,
    pets:seed.pets.map(({template,profileVersion,hp,speed,skills},i)=>({
      id:'qa-deadline-mirror:'+i,template,profileVersion,hp,speed,skills:[...skills],
    }))}
}
