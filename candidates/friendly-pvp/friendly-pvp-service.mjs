import { join } from 'node:path'
import { isAbsolute } from 'node:path'
import Sqlite from 'better-sqlite3'
import { openFriendlyInvites, friendlyMode } from './friendly-invitations.mjs'
import { openAuthoritativePvpRoom } from './authoritative-pvp-room.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'

const reply=(status,value)=>({status,value})
const routes=new Set(['/inbox','/invite','/accept','/reject','/snapshot','/draft','/confirm'])
const reads=new Set(['/inbox','/snapshot'])

// This factory is not mounted. Its adapters must be provided by the same-origin app.
// lookupSubject receives host request context; nothing in body can select an actor.
export function createFriendlyPvpService({
 enabled=false, directory, mapVersion, lookupSubject, canPlay, lookupContact, readOwnRoster, allowOrigin, allowNewRoom, approvedDisplay=null, allowNewAction,
}={}){
 if(enabled!==true||typeof directory!=='string'||!isAbsolute(directory)||typeof mapVersion!=='string'||!mapVersion||
  [lookupSubject,canPlay,lookupContact,readOwnRoster,allowOrigin].some(fn=>typeof fn!=='function'))
  throw Error('Friendly service not configured')
 if(allowNewRoom!==undefined&&typeof allowNewRoom!=='function')throw Error('Friendly pair provider is invalid')
 if(allowNewAction!==undefined&&typeof allowNewAction!=='function')throw Error('Friendly action policy is invalid')
 if(approvedDisplay!==null&&(!(approvedDisplay.catalog instanceof Map)||!(approvedDisplay.variants instanceof Map)||typeof approvedDisplay.available!=='function'))
  throw Error('Trusted friendly display catalogue required')
 const idSafe=x=>typeof x==='string'&&/^[a-z0-9_-]{1,64}$/i.test(x)
 const approvedVariant=row=>row&&typeof row.name==='string'&&/^[\p{L}\p{N} ·-]{1,24}$/u.test(row.name)&&idSafe(row.art)&&
  typeof row.variant==='string'&&/^[a-f0-9]{64}$/.test(row.variant)&&
  approvedDisplay.variants.get(row.variant)?.art===row.art&&approvedDisplay.available(row.variant)===true
 const approved=x=>{
  const row=idSafe(x)&&approvedDisplay.catalog.get(x)
  return approvedVariant(row)?{name:row.name,art:row.art,variant:row.variant}:null
 }
 const db=new Sqlite(join(directory,'invites.sqlite')),rooms=new Map()
 let invites
 const permitted=id=>typeof id==='string'&&id.length>0&&canPlay(id)===true
 function prepareSide(actor,side){
  if(!permitted(actor))return null
  const owned=readOwnRoster(actor)
  if(!Array.isArray(owned)||owned.length!==3||
   new Set(owned.map(p=>p?.id)).size!==3||owned.some(p=>typeof p?.id!=='string'||!p.id||
    ![p.hp,p.max,p.shield,p.speed].every(Number.isSafeInteger)||p.hp<=0||p.max<p.hp||p.shield<0||p.speed<0||
    !Array.isArray(p.skills)||!p.skills.length||p.skills.some(skill=>!resolveSixRound.moveRule(skill))))return null
  // IDs below are room-relative slots, not inventory IDs. The durable invite stores only public battle stats.
  if(approvedDisplay&&owned.some(p=>!approved(p.speciesKey)))return null
  return owned.map(({hp,max,shield,speed,skills,speciesKey},i)=>({id:side+'-'+(i+1),side,hp,max,shield,speed,skills:[...skills],
   ...(approvedDisplay?{speciesKey,display:approved(speciesKey)}:{})}))
 }
 function prepareRoster(player,enemy,sender){
  if(!permitted(player)||!sender)return null
  const recipient=prepareSide(enemy,'enemy')
  if(!recipient)return null
  const joined=[...sender,...recipient]
  if(approvedDisplay&&joined.some(p=>!idSafe(p.speciesKey)||!approvedVariant(p.display)))return null
  const pets=joined.map(({speciesKey,display,...pet})=>pet)
  const state={pets,energy:{player:100,enemy:100},
   ...(approvedDisplay?{display:joined.map(p=>({actor:p.id,species:p.speciesKey,...p.display}))}:{})}
  if(!resolveSixRound(state,[],{skippedActors:pets.map(p=>p.id)}).ok)return null
  return state
 }
 function roomFor(admission){
  if(!rooms.has(admission.battle)){
   if(!/^[a-f0-9-]{36}$/.test(admission.battle))throw Error('Invalid friendly room identity')
   const state=invites.roster(admission.battle)
   if(!state)throw Error('Trusted friendly roster missing')
   const battle=admission.battle
   const room=openAuthoritativePvpRoom({enabled:true,accounts:[admission.player,admission.opponent],
    filename:join(directory,'room-'+battle+'.sqlite'),roomId:battle,requireLockedOnTimeout:true,state:{pets:state.pets,energy:state.energy},
    onTerminal(){
     // A notification belongs only to the handle that read or committed this terminal state.
     if(rooms.get(battle)!==room)return
     room.close()
     rooms.delete(battle)
    }})
   rooms.set(battle,room)
  }
  return rooms.get(admission.battle)
 }
 try{
  invites=openFriendlyInvites(db,{enabled:true,mapVersion,prepareRoster,prepareSender:actor=>prepareSide(actor,'player'),
   lookupTarget:(actor,code)=>{const target=lookupContact(actor,code);return permitted(target)?target:null},
   allowNewRoom,
   canStart:(...players)=>players.every(actor=>{
    const current=invites.latestAdmission(actor)
    return permitted(actor)&&(!current||roomFor(current).snapshot(actor).value.outcome!==null)
   }),
  })
 }catch(e){db.close();throw e}
 return {
  hasPairPolicy:typeof allowNewRoom==='function',
  async handle({method,path,context,body}){
   if(!routes.has(path)||(reads.has(path)?method!=='GET':method!=='POST'))return reply(404,{code:'NOT_FOUND'})
   const actor=await lookupSubject(context)
   if(!actor)return reply(401,{code:'LOGIN_REQUIRED'})
   if(!permitted(actor))return reply(403,{code:'FRIENDLY_NOT_ALLOWED'})
   if(method==='POST'&&await allowOrigin(context)!==true)return reply(403,{code:'ORIGIN_REJECTED'})
   if(!permitted(actor))return reply(403,{code:'FRIENDLY_NOT_ALLOWED'})
   // After authentication/origin awaits, immediately before synchronous service dispatch.
   if(method==='POST'&&allowNewAction!==undefined&&allowNewAction(actor)!==true)
    return reply(403,{code:'MOJING_CLASS_CLOSED'})
   if(path==='/inbox')return reply(200,{invites:invites.inbox(actor),latestBattleId:invites.latestAdmission(actor)?.battle??null})
   if(path==='/invite')return invites.send(actor,body)
   if(path==='/reject')return invites.reject(actor,body)
   if(path==='/accept'){
    const result=invites.accept(actor,body)
    if(result.status===200&&result.value.battleId)roomFor(invites.loadAdmission(result.value.battleId))
    return result
   }
   const bound=invites.latestAdmission(actor)
   if(!bound)return reply(404,{code:'FRIENDLY_ROOM_MISSING'})
   const room=roomFor(bound)
   if(path==='/snapshot'){
    const result=room.snapshot(actor)
    if(result.status!==200)return result
    const v=result.value
    if(!approvedDisplay)return reply(200,{...v,...friendlyMode})
    const fields=invites.roster(bound.battle)?.display
    if(v.battleId!==bound.battle||!Array.isArray(fields)||fields.length!==6||
       new Set(fields.map(x=>x.actor)).size!==6||v.state.pets.length!==6)
     return reply(503,{code:'FRIENDLY_DISPLAY_UNAVAILABLE'})
    const actors=['player','enemy'].flatMap(side=>[1,2,3].map(slot=>({side,id:side+'-'+slot})))
    const rows=actors.map(p=>v.state.pets.some(x=>x.id===p.id&&x.side===p.side)?fields.find(x=>x.actor===p.id):null)
    if(rows.some(x=>!idSafe(x?.species)||!approvedVariant(x)))return reply(503,{code:'FRIENDLY_DISPLAY_UNAVAILABLE'})
    return reply(200,{...v,...friendlyMode,displayBinding:{battleId:bound.battle,mapVersion:invites.mapVersion(bound.battle),
     displaySpecies:rows.map(x=>x.species),displayActors:actors.map(x=>x.id),
     frozenDisplay:rows.map(({actor,name,art,variant})=>({actor,name,art,variant}))}})
   }
   return path==='/draft'?room.draft(actor,body):room.confirm(actor,body)
  },
  close(){for(const room of rooms.values())room.close();rooms.clear();db.close()},
 }
}
