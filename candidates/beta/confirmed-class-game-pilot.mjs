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
