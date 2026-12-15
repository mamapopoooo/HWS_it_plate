
import {createHash} from 'node:crypto'
import {resolveSixRound} from '../../shared/six/round.mjs'
import {createHumanAdmissionLookup} from './six-human-account-lookup.mjs'

const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(x)
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const exact=(obj,fields)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join()===fields
const limit=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max

// Unmounted Windows candidate for friendly admission. A trusted release service would supply
// readApproval separately from content; this module does not establish trust or sign anything.
// A caller reads once inside acceptance, then resolves both rosters against that revision.
// Pending invites convey intent only. Accepted rooms use their stored roster, not this reader.
export function createOwnedPvpReleaseReader(db,{enabled=false,expectedRuleVersion,readApproval,readManifest}={}){
 if(enabled!==true)return ()=>null
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development')return ()=>null
 if(!id(expectedRuleVersion)||typeof readApproval!=='function'||typeof readManifest!=='function')return ()=>null
 return ()=>{
  try{
   const approval=readApproval()
   if(!exact(approval,'revision,sha256,state')||approval.state!=='approved'||!id(approval.revision)||!hex(approval.sha256))return null
   const raw=readManifest(approval.revision)
   if(!Buffer.isBuffer(raw)||raw.length===0||raw.length>65536||createHash('sha256').update(raw).digest('hex')!==approval.sha256)return null
   const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))
   if(!exact(doc,'profiles,revision,ruleVersion')||doc.revision!==approval.revision||doc.ruleVersion!==expectedRuleVersion||
      !Array.isArray(doc.profiles)||doc.profiles.length===0||doc.profiles.length>128)return null
   const profiles=new Map()
   for(const p of doc.profiles){
    if(!exact(p,'hp,skills,speed,template,version')||!id(p.template)||!id(p.version)||profiles.has(p.template)||
       !limit(p.hp,1,10000)||!limit(p.speed,0,1000)||!Array.isArray(p.skills)||p.skills.length<1||p.skills.length>8||
       !p.skills.includes('hit')||new Set(p.skills).size!==p.skills.length||
       !p.skills.every(skill=>id(skill)&&resolveSixRound.moveRule(skill)))return null
    profiles.set(p.template,{approved:true,version:p.version,hp:p.hp,speed:p.speed,skills:[...p.skills]})
   }
   const owned=createHumanAdmissionLookup(db,{mode:'friendly',policy:{ruleVersion:expectedRuleVersion,profiles}})
   return Object.freeze({revision:doc.revision,lookup:owned})
  }catch{return null}
 }
}
