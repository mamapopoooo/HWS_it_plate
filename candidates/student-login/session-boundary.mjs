import { createHash, randomBytes } from 'node:crypto'

const sha256 = material => createHash('sha256').update(material).digest('hex')
const issuedShape = /^mjs1_[A-Za-z0-9_-]{43}$/
const windowMs = 8 * 60 * 60 * 1000
const result = (status,code) => ({status,body:{code}})

// The old route names are checked before business routers. This does not mount app routes.
const retired = new Set([
  '/api/auth/student/login','/api/v2/auth/student/login',
  '/api/auth/login','/api/auth/register',
])

export function openStudentSessionBoundary(db, { enabled = false, activation, clock = Date.now } = {}) {
  if (enabled !== true || typeof activation?.publicName !== 'function' || typeof clock !== 'function')
    throw Error('Candidate student session boundary disabled')
  db.exec(`CREATE TABLE IF NOT EXISTS student_login_sessions(
    token_hash TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    expires_at INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS student_login_sessions_owner ON student_login_sessions(user_id)`)
  const add=db.prepare('INSERT INTO student_login_sessions VALUES(?,?,?)')
  const lookup=db.prepare('SELECT user_id FROM student_login_sessions WHERE token_hash=? AND expires_at>?')
  const remove=db.prepare('DELETE FROM student_login_sessions WHERE token_hash=?')
  const trim=db.prepare('DELETE FROM student_login_sessions WHERE expires_at<=?')
  const revoke=db.prepare('DELETE FROM student_login_sessions WHERE user_id=?')
  const now=()=>{
    const at=clock()
    if(!Number.isSafeInteger(at)||at<0||at>Number.MAX_SAFE_INTEGER-windowMs)throw Error('Invalid session clock')
    return at
  }
  const newSession=db.transaction(userId=>{
    const nickname=activation.publicName(userId)?.nickname
    if(!nickname) return null
    const session='mjs1_'+randomBytes(32).toString('base64url')
    const at=now(),expiresAt=at+windowMs
    trim.run(at)
    add.run(sha256(session),userId,expiresAt)
    return {session,nickname,expiresAt}
  })
  const fromActivation=r=>{
    if(!r || typeof r.code!=='string') return result(503,'SIGN_IN_UNAVAILABLE')
    if(r.code==='PASSWORD_CHANGE_REQUIRED')
      return {status:200,body:{code:r.code,activation:r.activation}}
    if(r.code!=='SIGNED_IN')return result(r.status,r.code)
    const session=newSession.immediate(r.userId)
    return session ? {status:200,body:{code:'SIGNED_IN',...session}} : result(401,'INVALID_SIGN_IN')
  }
  return {
    retired(pathname) { return typeof pathname==='string'&&retired.has(pathname.toLowerCase().replace(/\/+$/,'')) },
    login(body) { return fromActivation(activation.signIn(body?.studentNo,body?.proof)) },
    change(body) { return fromActivation(activation.change(body?.activation,body?.password,body?.nickname)) },
    studentSession(bearer) {
      if(typeof bearer!=='string'||!issuedShape.test(bearer))return null
      const found=lookup.get(sha256(bearer),now())
      if(!found)return null
      const nickname=activation.publicName(found.user_id)?.nickname
      return nickname?{ id:found.user_id,nickname }:null
    },
    logout(bearer) { if(typeof bearer==='string'&&issuedShape.test(bearer))remove.run(sha256(bearer)) },
    revokeStudent(userId) { if(typeof userId==='string')revoke.run(userId) },
  }
}
