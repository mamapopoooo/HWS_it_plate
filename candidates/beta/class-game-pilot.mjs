// Candidate only, not mounted in the main app. req.userId must be set by a trusted auth middleware.
import {openClassGameSwitch} from './class-game-switch.mjs'
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&v.trim()===v
const unavailable=res=>res.status(403).json({code:'MOJING_CLASS_CLOSED'})
export function makeClassGamePilot({db,Router,auth,readConfirmedClass,allowOrigin,checkTeacherOwnership,scopeByRelease=false,enabled=false}={}){
 const control=Router()
 if(enabled!==true)return {control,runStudent:()=>({status:403,body:{code:'MOJING_CLASS_CLOSED'}})}
 if(typeof auth!=='function'||typeof readConfirmedClass!=='function'||typeof allowOrigin!=='function'||(checkTeacherOwnership!==undefined&&typeof checkTeacherOwnership!=='function'))throw Error('Trusted providers required')
 const hasGrantTable=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='school_mojing_game_controls'").get()
 const grant=hasGrantTable&&db.prepare('SELECT 1 FROM school_mojing_game_controls WHERE teacher_id=? AND campus_id=? AND term_id=? AND class_id=? AND revoked_at IS NULL')
 const who=db.prepare('SELECT role,is_guest,username,grade,class_id_ref FROM users WHERE id=?')
 const roster=db.prepare('SELECT 1 FROM students WHERE student_no=? AND grade=? AND class_id=? LIMIT 2')
 const classScope=classId=>{
  if(!id(classId))return null
  const scope=readConfirmedClass(classId)
  if(scope?.allowed!==true||!id(scope.campusId)||!id(scope.termId))return null
  return {allowed:true,campusId:scope.campusId,termId:scope.termId,classId,releaseGeneration:scope.releaseGeneration}
 }
 const readTeacherControl=(actor,classId)=>{
  if(!id(actor)||who.get(actor)?.role!=='teacher'||!grant)return null
  if(checkTeacherOwnership&&checkTeacherOwnership(actor,classId)!==true)return null
  const s=classScope(classId)
  return s&&grant.get(actor,s.campusId,s.termId,s.classId)?s:null
 }
 const readStudentScope=actor=>{
  if(!id(actor))return null
  const u=who.get(actor)
  if(u?.role!=='student'||u.is_guest!==0||!id(u.username)||!id(u.grade)||!id(u.class_id_ref)||roster.all(u.username,u.grade,u.class_id_ref).length!==1)return null
  return classScope(u.class_id_ref)
 }
 const gate=openClassGameSwitch(db,{enabled,readTeacherControl,readStudentScope,scopeByRelease})
 const relay=(res,r)=>res.status(r.status).json(r.body)
 control.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next()})
 control.get('/classes/:classId/mojing',auth,(req,res)=>relay(res,gate.status(req.userId,req.params.classId)))
 control.put('/classes/:classId/mojing',auth,(req,res)=>{
  if(allowOrigin(req)!==true)return unavailable(res)
  if(!req.body||Object.keys(req.body).join(',')!=='open'||typeof req.body.open!=='boolean')return res.status(400).json({code:'INVALID_CONTROL'})
  return relay(res,gate.set(req.userId,req.params.classId,req.body.open))
 })
 return {control,runStudent:(req,operation)=>gate.admit(req.userId,operation)}
}
// Apply only to new student game operations. Does not mount course routes, persisted PVP settlement or auth.
// The term-scoped school_mojing_game_controls table must be provisioned by the deployment approval workflow.
// Never map or copy school_class_status_grants (study.class-status.read) into it.
