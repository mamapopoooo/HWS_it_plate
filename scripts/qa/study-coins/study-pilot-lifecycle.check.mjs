import assert from 'node:assert/strict'
import express from 'express'
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {once} from 'node:events'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex')})
const {db,initDb}=await import('../../../server/db.js')
initDb()
const {default:authRoutes}=await import('../../../server/routes/auth.js')
const {hashPassword}=await import('../../../server/utils/password.js')
const {teacherMiddleware}=await import('../../../server/middleware/auth.js')
assert(db.prepare('PRAGMA database_list').all().every(row=>!row.file))
db.exec(`CREATE TABLE qa_pilot_read_delegations(
 id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL, class_id TEXT NOT NULL,
 scope TEXT NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER)`)
let now=1800000000
const ttl=120, audience='qa-study-pilot-v1', scope='study.class-status.read'
const add=db.prepare('INSERT INTO users(id,username,password_hash,role,is_guest) VALUES (?,?,?,?,0)')
const password='Synthetic-'+randomBytes(24).toString('hex')
for(const [name,role] of [['qa-lifecycle-teacher','teacher'],['qa-lifecycle-admin','admin']])
 add.run(name,name,hashPassword(password),role)
db.prepare('INSERT INTO classes(id,name) VALUES(?,?)').run('class-qa-lifecycle','Synthetic Class')
db.prepare('INSERT INTO qa_pilot_read_delegations VALUES (?,?,?,?,?,NULL)')
 .run('grant-qa','qa-lifecycle-teacher','class-qa-lifecycle',scope,now+200)
// Shape proof only. The pilot key/audience are never reused for school bearer sessions.
const dedicatedKey=randomBytes(32), mac=data=>createHmac('sha256',dedicatedKey).update(data).digest()
const tokenForFixture=(sub,grant)=> {
 const raw=Buffer.from(JSON.stringify({sub,grant,aud:audience,scope,iat:now,exp:now+ttl})).toString('base64url')
 return ['pilot-qa',raw,mac(raw).toString('base64url')].join('.')
}
function parsePilot(header){
 const bits=/^StudyPilot pilot-qa\.([A-Za-z0-9_-]{1,600})\.([A-Za-z0-9_-]{43})$/.exec(header??'')
 if(!bits)return null
 const got=Buffer.from(bits[2],'base64url'),expected=mac(bits[1])
 if(got.length!==expected.length||!timingSafeEqual(got,expected))return null
 try{
  const c=JSON.parse(Buffer.from(bits[1],'base64url').toString('utf8'))
  return c.aud===audience&&c.scope===scope&&typeof c.sub==='string'&&typeof c.grant==='string'&&
   Number.isSafeInteger(c.iat)&&Number.isSafeInteger(c.exp)&&c.iat<=now&&c.exp>now&&c.exp-c.iat===ttl ? c : null
 }catch{return null}
}
const current=db.prepare(`
 SELECT g.id FROM qa_pilot_read_delegations g
 JOIN users u ON g.teacher_id=u.id JOIN classes c ON g.class_id=c.id
 WHERE g.id=? AND g.teacher_id=? AND g.scope=? AND g.revoked_at IS NULL AND g.expires_at>?
 AND u.role='teacher' AND COALESCE(u.is_guest,0)=0`)
const app=express()
app.use('/api/auth',express.json(),authRoutes)
app.get('/qa/pilot-read',(req,res)=>{
 res.set('Cache-Control','private, no-store')
 const c=parsePilot(req.get('authorization'))
 if(!c)return res.status(401).json({ok:false})
 if(!current.get(c.grant,c.sub,c.scope,now))return res.status(403).json({ok:false})
 return res.json({ok:true,scope})
})
// This probe attaches a real existing guard, not the school roster or any sensitive handler.
app.get('/qa/old-role-guard',teacherMiddleware,(_req,res)=>res.status(204).end())
const srv=app.listen(0,'127.0.0.1')
try{
 await once(srv,'listening')
 const origin='http://127.0.0.1:'+srv.address().port
 const login=async name=>{
  const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:name,password})})
  assert.equal(r.status,200);return (await r.json()).token
 }
 const teacher=await login('qa-lifecycle-teacher'),admin=await login('qa-lifecycle-admin')
 const pilot=tokenForFixture('qa-lifecycle-teacher','grant-qa')
 const get=(p,authorization)=>fetch(origin+p,{headers:{authorization}})
 const lecture=()=>get('/qa/pilot-read','StudyPilot '+pilot)
 const old=token=>get('/qa/old-role-guard','Bearer '+token)
 const counter=()=>db.prepare('SELECT total_changes()').pluck().get()
 let n=counter()
 assert.equal((await old(teacher)).status,204);assert.equal((await old(admin)).status,204)
 const success=await lecture()
 assert.equal(success.status,200);assert.deepEqual(await success.json(),{ok:true,scope})
 assert.equal((await get('/qa/pilot-read','Bearer '+teacher)).status,401)
 assert.equal((await get('/qa/pilot-read','Bearer '+admin)).status,401)
 assert.equal((await old(pilot)).status,401)
 assert.equal(counter(),n)
 const revoke=db.prepare("UPDATE qa_pilot_read_delegations SET revoked_at=? WHERE id='grant-qa'")
 revoke.run(now);n=counter()
 const denied=await lecture()
 assert.equal(denied.status,403);assert.equal(denied.headers.get('cache-control'),'private, no-store')
 assert.deepEqual(await denied.json(),{ok:false});assert.equal(counter(),n)
 // Restore only the synthetic fixture to independently check role downgrade and expiry.
 revoke.run(null)
 const role=db.prepare("UPDATE users SET role=? WHERE id='qa-lifecycle-teacher'")
 role.run('student');n=counter()
 assert.equal((await old(teacher)).status,403)
 assert.equal((await lecture()).status,403)
 assert.equal(counter(),n)
 role.run('teacher')
 db.prepare("DELETE FROM users WHERE id='qa-lifecycle-admin'").run();n=counter()
 assert.equal((await old(admin)).status,403)
 assert.equal((await lecture()).status,200);assert.equal(counter(),n)
 now+=ttl
 assert.equal((await lecture()).status,401);assert.equal(counter(),n)
 console.log('PASS Windows pilot lifecycle: already signed teacher/admin; audience boundary; revoked/downgraded/removed/expired denials with zero request writes')
}finally{await new Promise(done=>srv.close(done));db.close()}
