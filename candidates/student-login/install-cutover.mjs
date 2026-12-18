import express from 'express'
import { randomUUID } from 'node:crypto'
import { openStudentActivation } from './activation.mjs'
import { openStudentSessionBoundary } from './session-boundary.mjs'

// Must be attached by a release owner before route registration; never enabled by import.
export function installStudentCutover(app, db, { approved = false, origin, fixtureTransport, passwordChangeApproved = false, reissueApproved = false, verifyStaffToken, prepareReissueAudit, approvedGradeRoster = false } = {}) {
  if (approved !== true || typeof origin !== 'string' || new URL(origin).origin !== origin ||
      !origin.startsWith('https://') || app.locals.studentCutover ||
      (fixtureTransport !== undefined && (process.env.NODE_ENV !== 'test' || typeof fixtureTransport !== 'function')))
    throw Error('Secure student login cutover is not approved or transport is invalid')
  if (reissueApproved === true && (typeof verifyStaffToken !== 'function' || typeof prepareReissueAudit !== 'function'))
    throw Error('Staff reissue requires a trusted verifier and audit')
  const ownedClass = reissueApproved === true ? db.prepare(`
    SELECT 1 FROM users staff
    JOIN classes c ON c.user_id=staff.id
    JOIN users pupil ON pupil.class_id_ref=c.id
    WHERE staff.id=? AND staff.is_guest=0 AND staff.role IN ('teacher','admin')
      AND pupil.id=?
  `) : null
  const appendReissueAudit = reissueApproved === true ? prepareReissueAudit(db) : undefined
  if (reissueApproved === true && typeof appendReissueAudit !== 'function')
    throw Error('Reissue audit writer unavailable')
  // This deliberately separate opt-in never grants access to existing class or economy routes.
  if(approvedGradeRoster===true && reissueApproved===true) throw Error('Grade-only reissue requires separate scope')
  const gradeIdentity=approvedGradeRoster===true ? db.prepare(`SELECT u.id,g.grade FROM approved_grade_roster g
    JOIN users u ON u.username=g.student_no WHERE g.student_no=? AND u.role='student' AND u.is_guest=0
    AND u.class_id_ref IS NULL AND CAST(u.grade AS TEXT)=CAST(g.grade AS TEXT) AND g.grade IN (6,7) LIMIT 2`) : null
  const accountById=gradeIdentity ? db.prepare('SELECT username FROM users WHERE id=?').pluck() : null
  const canChangePassword=passwordChangeApproved===true && !gradeIdentity
  const activation=openStudentActivation(db,{enabled:true,findGradeIdentity:gradeIdentity ? no=>gradeIdentity.all(no) : undefined,appendReissueAudit,authorizeReissue:(staffId,userId)=>!!ownedClass?.get(staffId,userId),initializeProfiles(userId, stamp) {
    if(gradeIdentity) return // No role, class, title, or economy provisioning here.
    db.prepare('INSERT INTO trainers(user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(userId)
    db.prepare(`INSERT INTO characters(id,user_id,gender,created_at,updated_at)
      SELECT ?,u.id,CASE WHEN s.gender IN ('female','\u5973') THEN 'female' ELSE 'male' END,?,?
      FROM users u JOIN students s ON s.student_no=u.username AND s.class_id=u.class_id_ref
      WHERE u.id=? ON CONFLICT(user_id) DO NOTHING`).run(randomUUID(),stamp,stamp,userId)
  }})
  const session=openStudentSessionBoundary(db,{enabled:true,activation})
  const legacyRole=db.prepare('SELECT role,is_guest FROM users WHERE id=?')
  const secure=req=> (fixtureTransport ? fixtureTransport(req) === true : req.secure === true) &&
    (!req.get('Origin') || req.get('Origin')===origin)
  const boundary={
    resolve(req, token, legacyVerify) {
      if(!secure(req))return null
      const current=session.studentSession(token)
      if(current && !gradeIdentity)return {userId:current.id,nickname:current.nickname}
      if(typeof token !== 'string' || token.startsWith('mjs1_'))return null
      const claims=legacyVerify(token)
      const user=claims&&legacyRole.get(claims.userId)
      return user&&!user.is_guest&&['admin','teacher'].includes(user.role)?claims:null
    },
    isSecure:secure,
    publicName:activation.publicName,
  }
  app.locals.studentCutover=boundary
  const throttle=new Map()
  let slice=0, total=0
  const rate=(req,res,next)=>{
    const now=Math.floor(Date.now()/10_000)
    if(now!==slice){slice=now;total=0;throttle.clear()}
    const address=req.ip??'unknown', seen=throttle.get(address)??0
    if(seen>=30||total>=90)return res.status(429).json({code:'LOGIN_RETRY_LATER'})
    throttle.set(address,seen+1);total++;next()
  }
  app.use((req,res,next)=>{
    if(session.retired(req.path)) {
      res.set('Cache-Control','private, no-store')
      return res.status(404).json({code:'RETIRED_LOGIN'})
    }
    if(!/^\/api\/(?:v2\/)?auth(?:\/|$)/i.test(req.path))return next()
    res.set('Cache-Control','private, no-store')
    if(!secure(req))return res.status(403).json({code:'SECURE_CONNECTION_REQUIRED'})
    if(req.method==='POST')return rate(req,res,next)
    next()
  })
  app.get('/api/auth/student/capability',(_req,res)=>res.json({mode:'password-activation',...(canChangePassword?{passwordChange:true}:{})}))
  const send=(handler)=>(req,res)=>{
    const {status,body}=handler(req.body)
    res.status(status).json(body)
  }
  const json=express.json({limit:'2kb'})
  app.post('/api/auth/student/sign-in',json,send(session.login))
  if(reissueApproved === true) app.post('/api/auth/staff/student-reissue',json,(req,res)=>{
    if(req.get('Origin')!==origin) return res.status(403).json({code:'SAME_ORIGIN_REQUIRED'})
    const authorization=req.get('Authorization')
    if(!authorization?.startsWith('Bearer ') || authorization.slice(7).startsWith('mjs1_')) return res.status(401).json({code:'STAFF_SIGN_IN_REQUIRED'})
    const claims=boundary.resolve(req,authorization.slice(7),verifyStaffToken)
    if(!claims) return res.status(401).json({code:'STAFF_SIGN_IN_REQUIRED'})
    let result
    try { result=activation.reissue(claims.userId,req.body?.studentNo) }
    catch { return res.status(503).json({code:'REISSUE_UNAVAILABLE'}) }
    if(result.status!==200) return res.status(403).json({code:'REISSUE_NOT_ALLOWED'})
    res.json({code:result.code,setupCode:result.setupCode,expiresAt:result.expiresAt})
  })
  app.post('/api/auth/student/activate',json,send(session.change))
  if(canChangePassword) app.post('/api/auth/student/password',json,(req,res)=>{
    if(req.get('Origin')!==origin)return res.status(403).json({code:'SAME_ORIGIN_REQUIRED'})
    const value=req.get('Authorization')
    const body=req.body
    if(!body || Array.isArray(body) || Object.keys(body).sort().join(',')!=='currentPassword,newPassword')
      return res.status(400).json({code:'INVALID_PASSWORD_CHANGE'})
    const outcome=session.changePassword(value?.startsWith('Bearer ')?value.slice(7):null,body)
    if(outcome.status===204)return res.status(204).end()
    return res.status(outcome.status).json(outcome.body)
  })
  app.post('/api/auth/student/logout',(req,res)=>{
    const value=req.get('Authorization')
    if(value?.startsWith('Bearer '))session.logout(value.slice(7))
    res.status(204).end()
  })
  // Only for explicitly mounted coursework or isolated grade-pilot handlers.
  function resolveGradeStudent(req, bearer) {
    if(!gradeIdentity || !secure(req))return null
    const current=session.studentSession(bearer)
    if(!current)return null
    const matches=gradeIdentity.all(accountById.get(current.id))
    if(matches.length!==1 || matches[0].id!==current.id)return null
    return {id:current.id,nickname:current.nickname,grade:Number(matches[0].grade)}
  }
  // Trusted provisioning must use this transaction for removal before re-enrolling.
  // No browser endpoint is registered here. The grade roster must not be edited directly.
  const removeGrade=gradeIdentity ? db.prepare('DELETE FROM approved_grade_roster WHERE student_no=?') : null
  const removeCredential=gradeIdentity ? db.prepare('DELETE FROM student_login_credentials WHERE user_id=?') : null
  const gradeSubject=gradeIdentity ? db.prepare(`SELECT id FROM users WHERE username=? AND role='student' AND is_guest=0 AND class_id_ref IS NULL`) : null
  const retireGradeStudent=gradeIdentity ? db.transaction(no=>{
    const matches=gradeSubject.all(no)
    if(matches.length!==1 || removeGrade.run(no).changes!==1)throw Error('Grade roster subject not retired')
    session.revokeStudent(matches[0].id)
    removeCredential.run(matches[0].id)
  }).immediate : null
  return { prepare:activation.prepare, revokeStudent:session.revokeStudent, resolveGradeStudent, retireGradeStudent }
}
