import {makeClassGamePilot} from './class-game-pilot.mjs'
import {openConfirmedFriendlyClassScope} from '../friendly-pvp/confirmed-class-scope.mjs'
import {openFriendlyApprovedTerm} from '../../server/utils/friendly-approved-term.mjs'

// Candidate only: campusId/termId are trusted deployment configuration, never request inputs.
export function makeConfirmedClassGamePilot({db,Router,auth,allowOrigin,campusId,termId,clock=Date.now,enabled=false}={}){
 const base={db,Router,auth,allowOrigin}
 if(enabled!==true)return makeClassGamePilot(base)
 const isId=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x
 if(!isId(campusId)||!isId(termId)||typeof clock!=='function')throw Error('Trusted pilot scope is required')
 const readApprovedTerm=openFriendlyApprovedTerm(db,{campusId,termId,clock})
 return makeClassGamePilot({...base,enabled:true,readConfirmedClass:openConfirmedFriendlyClassScope(db,{readApprovedTerm,clock})})
}


const validId=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x

// Additional ownership check for the single-class host, not a replacement for its game-control grant.
export function openTeacherClassOwnership(db,classId){
 if(!validId(classId))return null
 let owner
 try{
  owner=db.prepare(`SELECT 1 FROM classes c JOIN users u ON u.id=c.user_id
   WHERE c.id=? AND u.id=? AND u.role='teacher' AND u.is_guest=0`)
 }catch{return null}
 return (actor,requestedClass)=>{
  if(requestedClass!==classId||!validId(actor))return false
  try{return owner.get(classId,actor)!==undefined}catch{return false}
 }
}

// Only an explicitly approved, server-configured scope can expose this single-class candidate.
export function makeConfirmedSingleClassGamePilot({
 db,Router,auth,allowOrigin,campusId,termId,classId,readDeploymentApproval,clock=Date.now,enabled=false
}={}){
 const base={db,Router,auth,allowOrigin}
 const disabled=()=>makeClassGamePilot(base)
 if(enabled!==true||![campusId,termId,classId].every(validId)||
    typeof readDeploymentApproval!=='function'||typeof clock!=='function')return disabled()
 const expected=Object.freeze({campusId,termId,classId})
 // The deployment authority persists both monotonic counters and never reuses a revoked generation.
 const readRelease=()=>{
  try{
   const proof=readDeploymentApproval(expected)
   return proof?.approved===true&&proof.campusId===campusId&&proof.termId===termId&&proof.classId===classId&&
    Number.isSafeInteger(proof.releaseGeneration)&&Number.isSafeInteger(proof.revokedThroughGeneration)&&
    proof.revokedThroughGeneration>=0&&proof.releaseGeneration>proof.revokedThroughGeneration
    ?proof.releaseGeneration:null
  }catch{return null}
 }
 const checkTeacherOwnership=openTeacherClassOwnership(db,classId)
 if(!checkTeacherOwnership)return disabled()
 try{
  const readApprovedTerm=openFriendlyApprovedTerm(db,{campusId,termId,clock})
  const confirmed=openConfirmedFriendlyClassScope(db,{readApprovedTerm,clock})
  const readConfirmedClass=requestedClass=>{
   if(requestedClass!==classId)return null
   const releaseGeneration=readRelease()
   if(releaseGeneration===null)return null
   const scope=confirmed(classId)
   return scope&&{...scope,releaseGeneration}
  }
  if(!readConfirmedClass(classId))return disabled()
  return makeClassGamePilot({...base,enabled:true,checkTeacherOwnership,scopeByRelease:true,readConfirmedClass})
 }catch{return disabled()}
}
