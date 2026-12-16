import {test} from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import Database from 'better-sqlite3'
import {installStudentCutover} from '../../candidates/student-login/install-cutover.mjs'
import {prepareReissueAudit} from '../../candidates/student-login/reissue-audit.mjs'
const origin='https://fixture.invalid'
async function fixture(t, enabled=true) {
  const db=new Database(':memory:')
  db.exec(`CREATE TABLE classes(id TEXT PRIMARY KEY,user_id TEXT);
  INSERT INTO classes VALUES ('1','owner'),('2','other');
  CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT,gender TEXT);
  INSERT INTO students VALUES ('100','1','Fixture A',NULL,NULL),('101','1','Fixture B',NULL,NULL);
  CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,role TEXT,class_id_ref TEXT,is_guest INTEGER);
  INSERT INTO users VALUES ('student','100','student','1',0),('student2','101','student','1',0),
    ('owner','Owner','teacher',NULL,0),('other','Other','admin',NULL,0),('guest','Guest','teacher',NULL,1);
  CREATE TABLE trainers(user_id TEXT PRIMARY KEY);
  CREATE TABLE characters(id TEXT PRIMARY KEY,user_id TEXT UNIQUE,gender TEXT,created_at INTEGER,updated_at INTEGER);
  INSERT INTO trainers VALUES ('student');`)
  const app=express()
  const verifyStaffToken=token=>({tokA:{userId:'owner'},tokB:{userId:'other'},tokG:{userId:'guest'},tokS:{userId:'student'}}[token]??null)
  const auth=installStudentCutover(app,db,{approved:true,origin,fixtureTransport:req=>req.get('X-QA-Secure')==='yes',reissueApproved:enabled,verifyStaffToken,prepareReissueAudit})
  const fresh=auth.prepare(['100','101'],{preview:false}).issued
  const srv=await new Promise(resolve=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server))})
  t.after(async()=>{await new Promise(resolve=>{srv.close(resolve);srv.closeAllConnections()});db.close()})
  const call=(path, body, opts={})=>fetch('http://127.0.0.1:'+srv.address().port+'/api/auth/'+path,{
    method:'POST', headers:{'Content-Type':'application/json','X-QA-Secure':opts.secure??'yes',
      ...(opts.origin===null?{}:{Origin:opts.origin??origin}), ...(opts.token?{Authorization:'Bearer '+opts.token}:{})},body:JSON.stringify(body)
  })
  const rows=(...tables)=>tables.map(k=>db.prepare('SELECT * FROM '+k).all())
  return {db,call,fresh,rows}
}
test('default-off route returns 404 despite approved student cutover',async t=>{
 const {db,call,rows}=await fixture(t,false)
 assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='student_reissue_audit'").get(),undefined)
 const before=rows('student_login_credentials','users','students','trainers')
 assert.equal((await call('staff/student-reissue',{studentNo:'100'},{token:'tokA'})).status,404)
 assert.deepEqual(rows('student_login_credentials','users','students','trainers'),before)
})
test('require secure same origin and active class-owned staff; rejected cases leave snapshot unchanged',async t=>{
 const {db,call,rows}=await fixture(t)
 const tables=['student_login_credentials','users','students','trainers','characters']
 const before=rows(...tables)
 for(const [opts,status] of [
   [{token:'tokA',secure:'no'},403],[{token:'tokA',origin:'https://foreign.invalid'},403],
   [{token:'tokA',origin:null},403],[{},401],[{token:'tokG'},401],[{token:'tokS'},401],
   [{token:'tokB'},403],[{token:'mjs1_fixture'},401]
 ]) assert.equal((await call('staff/student-reissue',{studentNo:'100',staffId:'owner',classId:'1'},opts)).status,status)
 assert.deepEqual(rows(...tables),before)
 db.prepare("UPDATE classes SET user_id='other' WHERE id='1'").run()
 assert.equal((await call('staff/student-reissue',{studentNo:'100'},{token:'tokA'})).status,403)
 assert.deepEqual(rows(...tables),before)
})
test('class owner replaces code with private response; nothing writes until real fixture activation',async t=>{
 const {call,fresh,rows}=await fixture(t)
 const before=rows('users','students','trainers','characters')
 const old=fresh[0].code
 const ticket=(await (await call('student/sign-in',{studentNo:'100',proof:old})).json()).activation
 assert.ok(ticket)
 const res=await call('staff/student-reissue',{studentNo:'100'},{token:'tokA'})
 assert.equal(res.status,200); assert.equal(res.headers.get('cache-control'),'private, no-store')
 const newer=(await res.json()).setupCode
 assert.ok(newer); assert.notEqual(newer,old)
 assert.deepEqual(rows('users','students','trainers','characters'),before)
 const pass='Strong-demo-Pass782!'
 assert.equal((await call('student/activate',{activation:ticket,password:pass,nickname:'CloudCrane'})).status,401)
 assert.equal((await call('student/sign-in',{studentNo:'100',proof:old})).status,401)
 const next=(await (await call('student/sign-in',{studentNo:'100',proof:newer})).json()).activation
 assert.ok(next)
 assert.equal((await call('student/activate',{activation:next,password:pass,nickname:'CloudCrane'})).status,200)
 assert.equal((await call('student/activate',{activation:next,password:pass,nickname:'CloudCrane'})).status,401)
 assert.equal((await call('staff/student-reissue',{studentNo:'100'},{token:'tokA'})).status,403)
 assert.deepEqual(rows('users','students','trainers'),before.slice(0,3))
 assert.equal(rows('characters')[0].length,1)
 assert.deepEqual(rows('student_reissue_audit')[0].map(({at_utc_ms,...r})=>{assert.ok(Number.isInteger(at_utc_ms));return r}), [
   {event_id:1,staff_id:'owner',subject_id:'student',outcome:'issued'},
   {event_id:2,staff_id:'owner',subject_id:'student',outcome:'denied'}
 ])
})
test('append-only and write failure rolls back credential rotation including old ticket',async t=>{
 const {db,call,rows,fresh}=await fixture(t)
 const old=fresh[0].code
 const ticket=(await (await call('student/sign-in',{studentNo:'100',proof:old})).json()).activation
 assert.ok(ticket)
 assert.equal((await call('staff/student-reissue',{studentNo:'101'},{token:'tokA'})).status,200)
 assert.throws(()=>db.exec("UPDATE student_reissue_audit SET outcome='denied'"),/append-only/)
 assert.throws(()=>db.exec('DELETE FROM student_reissue_audit'),/append-only/)
 assert.equal(prepareReissueAudit(db)({staffId:'owner',subjectId:'student',atUtcMs:42,outcome:'issued'}),false)
 db.exec("CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON student_reissue_audit BEGIN SELECT RAISE(ABORT,'fixture'); END")
 const tables=['student_login_credentials','student_reissue_audit','users','students','trainers','characters']
 const before=rows(...tables)
 const res=await call('staff/student-reissue',{studentNo:'100'},{token:'tokA'})
 assert.equal(res.status,503)
 assert.deepEqual(await res.json(),{code:'REISSUE_UNAVAILABLE'})
 assert.deepEqual(rows(...tables),before)
 assert.equal((await call('student/activate',{activation:ticket,password:'Strong-demo-Pass782!',nickname:'CloudCrane'})).status,200)
})
