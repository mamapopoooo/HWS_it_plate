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
 enabled=false, directory, mapVersion, lookupSubject, canPlay, lookupContact, readOwnRoster, allowOrigin,
}={}){
 if(enabled!==true||typeof directory!=='string'||!isAbsolute(directory)||typeof mapVersion!=='string'||!mapVersion||
  [lookupSubject,canPlay,lookupContact,readOwnRoster,allowOrigin].some(fn=>typeof fn!=='function'))
  throw Error('Friendly service not configured')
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
  return owned.map(({hp,max,shield,speed,skills},i)=>({id:side+'-'+(i+1),side,hp,max,shield,speed,skills:[...skills]}))
 }
 function prepareRoster(player,enemy,sender){
  if(!permitted(player)||!sender)return null
  const recipient=prepareSide(enemy,'enemy')
  if(!recipient)return null
  const pets=[...sender,...recipient]
  const state={pets,energy:{player:100,enemy:100}}
  if(!resolveSixRound(state,[],{skippedActors:pets.map(p=>p.id)}).ok)return null
  return state
 }
 function roomFor(admission){
  if(!rooms.has(admission.battle)){
   if(!/^[a-f0-9-]{36}$/.test(admission.battle))throw Error('Invalid friendly room identity')
   const state=invites.roster(admission.battle)
   if(!state)throw Error('Trusted friendly roster missing')
   rooms.set(admission.battle,openAuthoritativePvpRoom({enabled:true,accounts:[admission.player,admission.opponent],
    filename:join(directory,'room-'+admission.battle+'.sqlite'),roomId:admission.battle,state}))
  }
  return rooms.get(admission.battle)
 }
 try{
  invites=openFriendlyInvites(db,{enabled:true,mapVersion,prepareRoster,prepareSender:actor=>prepareSide(actor,'player'),
   lookupTarget:(actor,code)=>{const target=lookupContact(actor,code);return permitted(target)?target:null},
   canStart:(...players)=>players.every(actor=>{
    const current=invites.latestAdmission(actor)
    return permitted(actor)&&(!current||roomFor(current).snapshot(actor).value.outcome!==null)
   }),
  })
 }catch(e){db.close();throw e}
 return {
  async handle({method,path,context,body}){
   if(!routes.has(path)||(reads.has(path)?method!=='GET':method!=='POST'))return reply(404,{code:'NOT_FOUND'})
   const actor=await lookupSubject(context)
   if(!actor)return reply(401,{code:'LOGIN_REQUIRED'})
   if(!permitted(actor))return reply(403,{code:'FRIENDLY_NOT_ALLOWED'})
   if(method==='POST'&&await allowOrigin(context)!==true)return reply(403,{code:'ORIGIN_REJECTED'})
   if(!permitted(actor))return reply(403,{code:'FRIENDLY_NOT_ALLOWED'})
   if(path==='/inbox')return reply(200,{invites:invites.inbox(actor)})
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
    return result.status===200?reply(200,{...result.value,...friendlyMode}):result
   }
   return path==='/draft'?room.draft(actor,body):room.confirm(actor,body)
  },
  close(){for(const room of rooms.values())room.close();db.close()},
 }
}
