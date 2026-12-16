import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import Sqlite from 'better-sqlite3'
import { openStudentActivation } from '../../candidates/student-login/activation.mjs'
import { openStudentSessionBoundary } from '../../candidates/student-login/session-boundary.mjs'

assert.equal(process.platform,'win32')
const db=new Sqlite(':memory:')
const app=express()
let time=5000
const clock=()=>time
db.exec(`CREATE TABLE classes(id TEXT PRIMARY KEY);
CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,role TEXT,is_guest INTEGER,class_id_ref TEXT);
CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT);
CREATE TABLE wallet(user_id TEXT,balance INTEGER);
INSERT INTO classes VALUES ('fixture');
INSERT INTO users VALUES ('fake-student','05999','student',0,'fixture'),('fake-teacher','teacher','teacher',0,NULL);
INSERT INTO students VALUES ('05999','fixture','训练样本','Test Fiction');
INSERT INTO wallet VALUES ('fake-student',81);`)
const activation=openStudentActivation(db,{enabled:true,clock})
const {issued:[fixture]}=activation.prepare(['05999'],{preview:false})
assert.throws(()=>openStudentSessionBoundary(db,{activation,clock}))
const session=openStudentSessionBoundary(db,{enabled:true,activation,clock})
app.use(express.json({limit:'2kb'}))
app.use((req,res,next)=>{
 res.set('Cache-Control','no-store')
 if(session.retired(req.path))return res.status(404).json({code:'RETIRED_LOGIN'})
 next()
})
for(const p of ['/api/auth/student/login','/api/v2/auth/student/login','/api/auth/login','/api/auth/register'])
 app.post(p,()=>assert.fail('Retired route reached'))
app.post('/api/auth/student/sign-in',(req,res)=>{const r=session.login(req.body);res.status(r.status).json(r.body)})
app.post('/api/auth/student/activate',(req,res)=>{const r=session.change(req.body);res.status(r.status).json(r.body)})
const bearer=req=>req.get('authorization')?.replace(/^Bearer /,'')
app.get('/api/v2/wallet',(req,res)=>{
 const who=session.studentSession(bearer(req))
 if(!who)return res.status(401).json({code:'STUDENT_SIGN_IN_REQUIRED'})
 return res.json({points:db.prepare('SELECT balance FROM wallet WHERE user_id=?').pluck().get(who.id)})
})
app.get('/api/v3/rankings/learning',(req,res)=>{
 if(!session.studentSession(bearer(req)))return res.status(401).json({code:'STUDENT_SIGN_IN_REQUIRED'})
 return res.json({rankings:[{rank:1,...activation.publicName('fake-student'),points:81}]})
})
app.post('/api/auth/student/logout',(req,res)=>{session.logout(bearer(req));return res.status(204).end()})
const server=app.listen(0,'127.0.0.1')
await once(server,'listening')
const root='http://127.0.0.1:'+server.address().port
const call=(href,data,auth)=>fetch(root+href,{method:data===undefined?'GET':'POST',
 headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},
 ...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(2500)})
try{
 for(const route of ['/api/auth/student/login','/api/v2/auth/student/login','/api/auth/login','/api/auth/register'])
  assert.equal((await call(route,{})).status,404)
 assert.equal((await call('/api/v2/auth/student/login/',{})).status,404)
 const setup=await (await call('/api/auth/student/sign-in',{studentNo:fixture.studentNo,proof:fixture.code})).json()
 assert.deepEqual(Object.keys(setup).sort(),['activation','code'])
 assert.equal(setup.code,'PASSWORD_CHANGE_REQUIRED')
 assert.equal((await call('/api/v2/wallet',undefined,setup.activation)).status,401)
 assert.equal((await call('/api/v2/wallet',undefined,'fixture-previous-student-session')).status,401)
 const r=await call('/api/auth/student/activate',{activation:setup.activation,password:'Fiction-only-6047',nickname:'青萝_71'})
 assert.equal(r.status,200)
 assert.equal(r.headers.get('cache-control'),'no-store')
 const success=await r.json()
 assert.deepEqual(Object.keys(success).sort(),['code','expiresAt','nickname','session'])
 const token=success.session
 assert.deepEqual((await (await call('/api/v2/wallet',undefined,token)).json()),{points:81})
 assert.deepEqual((await (await call('/api/v3/rankings/learning',undefined,token)).json()),
  {rankings:[{rank:1,nickname:'青萝_71',points:81}]})
 assert(!JSON.stringify(db.prepare('SELECT * FROM student_login_sessions').all()).includes(token))
 assert.equal((await call('/api/auth/student/logout',{},token)).status,204)
 assert.equal((await call('/api/v2/wallet',undefined,token)).status,401)
 const again=await (await call('/api/auth/student/sign-in',{studentNo:fixture.studentNo,proof:'Fiction-only-6047'})).json()
 assert.equal((await call('/api/v2/wallet',undefined,again.session)).status,200)
 time=again.expiresAt
 assert.equal((await call('/api/v2/wallet',undefined,again.session)).status,401)
 assert.equal(db.prepare('SELECT balance FROM wallet').pluck().get(),81)
 console.log('PASS Windows loopback: retired entry points closed, setup and old sessions cannot access wallet, nickname ranking projection, hashed sessions, expiry and logout, zero balance changes')
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close()}
