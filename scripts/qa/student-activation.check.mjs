import assert from 'node:assert/strict'
import Sqlite from 'better-sqlite3'
import { openStudentActivation } from '../../candidates/student-login/activation.mjs'

assert.equal(process.platform, 'win32')
const db = new Sqlite(':memory:')
try {
  db.exec(`CREATE TABLE classes(id TEXT PRIMARY KEY);
  CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,role TEXT,is_guest INTEGER,class_id_ref TEXT);
  CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT);
  CREATE TABLE points(user_id TEXT,balance INTEGER);
  INSERT INTO classes VALUES ('test');
  INSERT INTO users VALUES ('a','0001','student',0,'test'),('b','0002','student',0,'test'),
     ('t','0003','admin',0,'test'),('c','0004','student',0,'outside'),('d','0005','student',0,'test');
  INSERT INTO students VALUES ('0001','test','测试姓名','RealName'),('0002','test','第二虚构','OtherName'),('0003','test','',''),('0004','test','',''),('0005','test','','');
  INSERT INTO points VALUES ('a',7),('b',11);`)
  let stamp = 10000
  assert.throws(()=>openStudentActivation(db))
  const auth = openStudentActivation(db,{enabled:true,clock:()=>stamp})
  const dbWrites = () => db.prepare('SELECT total_changes()').pluck().get()
  const start = dbWrites()
  assert.deepEqual(auth.prepare(['0001','0001','0002','0003','0004','0019']).counts,
    { provided:6, distinct:5, repeats:1, matched:2, unmatched:3, alreadyEnrolled:0, ready:2 })
  assert.deepEqual(auth.prepare(['0001','0019'],{preview:false}).issued,[])
  assert.deepEqual(auth.prepare(['0001','0001'],{preview:false}).issued,[])
  assert.equal(dbWrites(),start)
  const {issued} = auth.prepare(['0001','0002','0005'],{preview:false})
  assert.equal(issued.length,3)
  assert.equal(new Set(issued.map(x=>x.code)).size,3)
  assert.deepEqual(auth.prepare(['0001','0002','0005'],{preview:false}).issued,[])
  const [a,b,d] = issued
  assert.equal(auth.signIn(a.studentNo,'123456').status,401)
  const first=auth.signIn(a.studentNo,a.code)
  assert.deepEqual(Object.keys(first).sort(),['activation','code','status'])
  assert.equal(first.code,'PASSWORD_CHANGE_REQUIRED')
  const next=auth.signIn(a.studentNo,a.code)
  assert.equal(auth.change(first.activation,'Painted-tunnel-47').status,401)
  assert.equal(auth.change(next.activation,'123456789012').code,'WEAK_PASSWORD')
  assert.equal(auth.change(next.activation,a.code).code,'WEAK_PASSWORD')
  assert.equal(auth.publicName('a'),null)
  assert.equal(auth.change(next.activation,'Painted-tunnel-47','1234').code,'INVALID_NICKNAME')
  assert.equal(auth.change(next.activation,'Painted-tunnel-47','测试姓名').code,'NICKNAME_UNAVAILABLE')
  assert.equal(auth.change(next.activation,'Painted-tunnel-47','REALNAME').code,'NICKNAME_UNAVAILABLE')
  assert.deepEqual(auth.change(next.activation,'Painted-tunnel-47','墨云_42'),{status:200,code:'SIGNED_IN',userId:'a',nickname:'墨云_42'})
  assert.deepEqual(auth.publicName('a'),{nickname:'墨云_42'})
  assert.equal(auth.publicName('t'),null)
  assert.equal(auth.change(next.activation,'Other-tunnel-47').status,401)
  assert.equal(auth.signIn(a.studentNo,a.code).status,401)
  const recovered=openStudentActivation(db,{enabled:true,clock:()=>stamp})
  assert.equal(recovered.signIn(a.studentNo,'Painted-tunnel-47').userId,'a')
  const safeDump = JSON.stringify(db.prepare('SELECT * FROM student_login_credentials').all())
  for(const text of [a.code,b.code,d.code,first.activation,next.activation,'Painted-tunnel-47']) assert(!safeDump.includes(text))
  for(let i=0;i<5;i++) assert.equal(auth.signIn(b.studentNo,'incorrect').status,401)
  assert.equal(auth.signIn(b.studentNo,b.code).status,401)
  stamp+=600_000
  const ready=auth.signIn(b.studentNo,b.code);assert.equal(ready.code,'PASSWORD_CHANGE_REQUIRED')
  assert.equal(auth.change(ready.activation,'Other-tunnel-47','墨云_４２').code,'NICKNAME_UNAVAILABLE')
  stamp+=600_000
  assert.equal(auth.change(ready.activation,'Other-tunnel-47').status,401)
  stamp=d.expiresAt
  assert.equal(auth.signIn(d.studentNo,d.code).status,401)
  assert.deepEqual(db.prepare('SELECT balance FROM points ORDER BY user_id').pluck().all(),[7,11])
  console.log('PASS Windows: count-only roster checks, no duplicate or partial import, no shared default, restricted one-time activation, forced change, hashed secrets only, expiry and cooldown, nicknames only; balances untouched')
} finally { db.close() }
