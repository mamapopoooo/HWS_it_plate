import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openStudentActivation } from '../../candidates/student-login/activation.mjs'
import Database from 'better-sqlite3'
function fixture(t){
  const db=new Database(':memory:')
  t.after(()=>db.close())
  db.exec(`
    CREATE TABLE classes(id TEXT PRIMARY KEY);
    INSERT INTO classes VALUES ('class-a');
    CREATE TABLE students(student_no TEXT, class_id TEXT, name TEXT,name_en TEXT);
    INSERT INTO students VALUES ('1001','class-a','Roster','Roster English');
    CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT, role TEXT, class_id_ref TEXT, is_guest INTEGER);
    INSERT INTO users VALUES ('st','1001','student','class-a',0);
    CREATE TABLE staff(staff_id TEXT, class_id TEXT);
    INSERT INTO staff VALUES ('staff-a','class-a'),('staff-b','class-b');
    CREATE TABLE assets(user_id TEXT, points INTEGER);
    INSERT INTO assets VALUES ('st',42);
    CREATE TABLE profiles(user_id TEXT);
  `)
  const allowed=db.prepare('SELECT 1 FROM staff JOIN users ON users.class_id_ref=staff.class_id WHERE staff_id=? AND users.id=?')
  let stamp=1740000000000
  const opts={enabled:true, clock:()=>stamp, initializeProfiles:id=>db.prepare('INSERT INTO profiles VALUES (?)').run(id)}
  const auth=openStudentActivation(db,{...opts,authorizeReissue:(staff,id)=>!!allowed.get(staff,id)})
  const snapshot=()=>['users','students','assets','profiles'].map(k=>db.prepare('SELECT * FROM '+k).all())
  const row=()=>db.prepare('SELECT * FROM student_login_credentials').get()
  return {db,auth,opts,snapshot,row,tick:(ms)=>stamp+=ms}
}
const password='Strong-demo-Pass782!'
test('reissue commits before activation: old ticket and code rejected, new ticket consumed once',t=>{
  const {auth,snapshot,row}=fixture(t)
  const old=auth.prepare(['1001'],{preview:false}).issued[0].code
  const prior=auth.signIn('1001',old).activation
  const before=snapshot()
  const newer=auth.reissue('staff-a','1001')
  assert.equal(newer.status,200); assert.notEqual(newer.setupCode,old)
  assert.equal(row().ticket_hash,null); assert.equal(row().ticket_expires,null)
  assert.equal(auth.change(prior,password,'InkGoose').status,401)
  assert.equal(auth.signIn('1001',old).status,401)
  assert.deepEqual(snapshot(),before)
  const t2=auth.signIn('1001',newer.setupCode).activation
  assert.ok(t2)
  assert.equal(auth.change(t2,password,'InkGoose').userId,'st')
  assert.equal(auth.change(t2,password,'InkGoose').status,401)
  assert.deepEqual(snapshot(),[...before.slice(0,3),[{user_id:'st'}]])
})
test('activation commits first and reissue cannot reset it',t=>{
  const {auth,row,snapshot}=fixture(t)
  const old=auth.prepare(['1001'],{preview:false}).issued[0].code
  assert.equal(auth.change(auth.signIn('1001',old).activation,password,'InkGoose').status,200)
  const before=snapshot(), creds=row()
  assert.equal(auth.reissue('staff-a','1001').status,401)
  assert.deepEqual(row(),creds); assert.deepEqual(snapshot(),before)
  assert.equal(auth.signIn('1001',password).status,200)
})
test('missing checker, cross-class, revoked staff and missing roster fail untouched',t=>{
  const {db,auth,row,opts}=fixture(t)
  auth.prepare(['1001'],{preview:false})
  const before=row()
  assert.equal(openStudentActivation(db,opts).reissue('staff-a','1001').status,401)
  assert.equal(auth.reissue('staff-a','9999').status,401)
  assert.equal(auth.reissue('staff-b','1001').status,401)
  db.exec("DELETE FROM staff WHERE staff_id = 'staff-a'")
  assert.equal(auth.reissue('staff-a','1001').status,401)
  assert.deepEqual(row(),before)
})
test('expired code can be reissued without clearing existing login throttling',t=>{
  const {auth,row,tick}=fixture(t)
  const old=auth.prepare(['1001'],{preview:false}).issued[0].code
  tick(86_400_001)
  assert.equal(auth.signIn('1001',old).status,401)
  const before=row()
  const result=auth.reissue('staff-a','1001')
  assert.equal(result.status,200)
  assert.equal(row().failures,before.failures)
  assert.equal(row().locked_until,before.locked_until)
  assert.ok(auth.signIn('1001', result.setupCode).activation)
})