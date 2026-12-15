import { resolveSixRound } from '../../shared/six/round.mjs'

const id=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x
const unavailable=status=>({status,value:null})

// This is a candidate adapter, not an application mount. Providers are trusted server dependencies.
// The current schema does not establish delegated campus/term scope, account suspension, or contact visibility.
export function createFriendlyDatabaseAdapter(db,{
 enabled=false,campusId,termId,authenticatedSubject,accountActive,readClassScope,
 readVisibleContact,readSelectedOwnedIds,readApprovedProfile,readInstallation,
}={}){
 if(enabled!==true)throw Error('Friendly pilot not configured')
 if(!db||!id(campusId)||!id(termId)||
  [authenticatedSubject,accountActive,readClassScope,readVisibleContact,readSelectedOwnedIds,readApprovedProfile,readInstallation]
   .some(fn=>typeof fn!=='function'))throw Error('Friendly pilot not configured')
 const hasActive=db.prepare('PRAGMA table_info(users)').all().some(col=>col.name==='is_active')
 const find=db.prepare(`
 SELECT u.class_id_ref AS classId FROM users u JOIN classes c ON c.id=u.class_id_ref
 WHERE u.id=? AND u.role='student' AND u.is_guest=0 ${hasActive?'AND u.is_active=1':''}
 AND (SELECT COUNT(*) FROM students s WHERE s.student_no=u.username)=1
 AND EXISTS(SELECT 1 FROM students s WHERE s.student_no=u.username AND s.grade=u.grade AND s.class_id=c.id)
 `)
 const own=db.prepare(`
 SELECT pp.id,pt.id AS templateId FROM player_pets pp JOIN pets_template pt ON pt.id=pp.template_id
 WHERE pp.user_id=? AND pt.is_active=1 AND pp.id IN (?,?,?)
 `)
 const installed=()=>{
  const view=readInstallation()
  return view?.installed===true&&view.ready===true&&view.approved===true
 }
 const canPlay=actor=>{
  if(!id(actor)||!installed()||accountActive(actor)!==true)return false
  const record=find.get(actor)
  if(!record)return false
  const scope=readClassScope(record.classId)
  return scope?.allowed===true&&scope.campusId===campusId&&scope.termId===termId
 }
 const lookupSubject=async context=>{
  const subject=await authenticatedSubject(context)
  return id(subject?.id)?subject.id:null
 }
 function readOwnRoster(actor){
  if(!canPlay(actor))return null
  const selected=readSelectedOwnedIds(actor)
  if(!Array.isArray(selected)||selected.length!==3||!selected.every(id)||new Set(selected).size!==3)return null
  const found=new Map(own.all(actor,...selected).map(row=>[row.id,row.templateId]))
  const pets=selected.map(ownedId=>{
   const template=found.get(ownedId)
   const p=template&&readApprovedProfile(template)
   return p?.approved===true&&Number.isSafeInteger(p.hp)&&p.hp>0&&Number.isSafeInteger(p.speed)&&p.speed>=0&&
     Array.isArray(p.skills)&&p.skills.length&&new Set(p.skills).size===p.skills.length&&p.skills.every(skill=>id(skill)&&resolveSixRound.moveRule(skill))?
      {id:ownedId,hp:p.hp,max:p.hp,shield:0,speed:p.speed,skills:[...p.skills],...(typeof p.speciesKey==='string'?{speciesKey:p.speciesKey}:{})}:null
  })
  return pets.every(Boolean)?pets:null
 }
 const lookupContact=(actor,code)=>{
  if(!canPlay(actor)||typeof code!=='string'||!/^[A-Z0-9-]{12,24}$/.test(code))return null
  const target=readVisibleContact({actor,code,campusId,termId})
  return target!==actor&&canPlay(target)?target:null
 }
 return {
  lookupSubject,canPlay,readOwnRoster,lookupContact,
  async capability({method,context}={}){
   if(method!=='GET'||!installed())return unavailable(404)
   const actor=await lookupSubject(context)
   if(!actor)return unavailable(401)
   if(!canPlay(actor))return unavailable(403)
   if(!readOwnRoster(actor))return unavailable(409)
   return {status:200,value:{friendly:true},headers:{'Cache-Control':'private, no-store'}}
  },
 }
}
