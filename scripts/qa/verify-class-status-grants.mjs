import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import Database from 'better-sqlite3'
import {schema,scope,openClassStatusGrants} from '../../server/utils/class-status-grants.mjs'
assert.equal(process.platform,'win32')
const folder=mkdtempSync(join(tmpdir(),'mojing-teacher-grants-')), file=join(folder,'fixture.sqlite')
let db
try{
 db=new Database(file)
 db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,is_guest INT);
 CREATE TABLE classes(id TEXT PRIMARY KEY,name TEXT,user_id TEXT);
 INSERT INTO users VALUES('admin','admin',0),('teacher','teacher',0),('peer','teacher',0);
 INSERT INTO classes VALUES('a','Synthetic Class A',NULL),('b','Synthetic Class B','teacher');`)
 assert.throws(()=>openClassStatusGrants(db),/no such table/)
 db.exec(schema)
 db.exec("INSERT INTO school_confirmed_classes VALUES('a','admin',100,NULL)")
 let now=1000, s=openClassStatusGrants(db,{clock:()=>now,readStatus:()=> 'open'})
 const snapshot=[{label:'Synthetic Class A',state:'open'}], first={classId:'a',generation:1}
 assert.deepEqual(s.read('teacher'),[])
 assert.equal(s.grant('admin','teacher','b',0).code,'CONFIRMED_ASSIGNMENT_REQUIRED')
 assert.deepEqual(s.grant('admin','teacher','a',0),{ok:true,changed:true,generation:1})
 assert.deepEqual(s.grant('admin','teacher','a',1),{ok:true,changed:false,generation:1})
 assert.deepEqual(s.read('teacher'),snapshot)
 assert.deepEqual(s.read('peer'),[])
 assert.deepEqual(s.read('admin'),[])
 db.close();db=new Database(file)
 s=openClassStatusGrants(db,{clock:()=>now,readStatus:()=> 'open'})
 assert.deepEqual(s.read('teacher',first),snapshot)
 assert.equal(s.revoke('admin','teacher','a',0).code,'STALE_GENERATION')
 assert.throws(db.transaction(()=>{
  db.exec("UPDATE users SET role='student' WHERE id='teacher'")
  throw Error('fixture rollback')
 }),/fixture rollback/)
 assert.deepEqual(s.read('teacher',first),snapshot)
 db.exec("UPDATE users SET role='student' WHERE id='teacher'")
 assert.deepEqual(s.read('teacher'),[])
 assert.deepEqual(s.revoke('admin','teacher','a',2),{ok:true,changed:false,generation:2})
 db.exec("UPDATE users SET role='teacher' WHERE id='teacher'")
 assert.deepEqual(s.read('teacher'),[])
 now=3000
 assert.deepEqual(s.grant('admin','teacher','a',2),{ok:true,changed:true,generation:3})
 assert.deepEqual(s.read('teacher',first),[])
 assert.deepEqual(s.read('teacher',{classId:'a',generation:3}),snapshot)
 db.exec("UPDATE users SET is_guest=1 WHERE id='teacher'; UPDATE users SET is_guest=0 WHERE id='teacher';")
 assert.deepEqual(s.read('teacher'),[])
 assert.deepEqual(s.grant('admin','teacher','a',4),{ok:true,changed:true,generation:5})
 db.exec('UPDATE school_confirmed_classes SET withdrawn_at=3100; UPDATE school_confirmed_classes SET withdrawn_at=NULL')
 assert.deepEqual(s.read('teacher'),[])
 assert.equal(s.grant('admin','teacher','a',5).code,'STALE_GENERATION')
 assert.deepEqual(s.grant('admin','teacher','a',6),{ok:true,changed:true,generation:7})
 db.exec("DELETE FROM classes WHERE id='a'; INSERT INTO classes VALUES('a','Synthetic Class A',NULL)")
 assert.deepEqual(s.read('teacher'),[])
 assert.equal(s.grant('admin','teacher','a',7).code,'STALE_GENERATION')
 assert.equal(s.grant('admin','teacher','a',8).code,'CONFIRMED_ASSIGNMENT_REQUIRED')
 db.exec('UPDATE school_confirmed_classes SET withdrawn_at=NULL')
 assert.deepEqual(s.grant('admin','teacher','a',8),{ok:true,changed:true,generation:9})
 assert.deepEqual(s.read('teacher',{classId:'a',generation:9}),snapshot)
 assert.deepEqual(s.read('teacher',first),[])
 assert.deepEqual(db.prepare('SELECT generation,scope,decision,decided_by FROM school_class_status_audit ORDER BY generation').raw().all(),
 [[1,scope,'grant','admin'],[2,scope,'revoke','system:teacher-role'],[3,scope,'grant','admin'],
  [4,scope,'revoke','system:teacher-role'],[5,scope,'grant','admin'],[6,scope,'revoke','system:class-unconfirmed'],
  [7,scope,'grant','admin'],[8,scope,'revoke','system:class-deleted'],[9,scope,'grant','admin']])
 assert.deepEqual(s.revoke('admin','teacher','a',9),{ok:true,changed:true,generation:10})
 assert.deepEqual(s.revoke('admin','teacher','a',10),{ok:true,changed:false,generation:10})
 assert.deepEqual(s.read('teacher',{classId:'a',generation:9}),[])
 assert.deepEqual(s.grant('admin','teacher','a',10),{ok:true,changed:true,generation:11})
 assert.deepEqual(s.read('teacher',{classId:'a',generation:11}),snapshot)
 db.exec(schema)
 assert.equal(db.prepare('SELECT count(*) FROM school_class_status_audit').pluck().get(),11)
 console.log('PASS Windows SQLite: explicit grant, minimum DTO, reopen, CAS, departure, revoke, regrant, confirmation withdrawal, audit; no route')
}finally{db?.close();rmSync(file,{force:true});rmdirSync(folder)}
