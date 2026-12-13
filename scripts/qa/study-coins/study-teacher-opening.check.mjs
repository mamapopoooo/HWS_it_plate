import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createVersionedStudyFixture } from './versioned-study-fixture.mjs';

Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),MOJING_STUDY_SESSION_QA:'1',MOJING_STUDY_TEACHER_QA:'1'});
const {db,initDb}=await import('../../../server/db.js');
const {migrateV2}=await import('../../../server/game/migrate-v2.js');
const {migrateV3}=await import('../../../server/game/migrate-v3.js');
const {migrateRoster}=await import('../../../server/game/migrate-roster.js');
const {hashPassword}=await import('../../../server/utils/password.js');
const {default:authRoutes}=await import('../../../server/routes/auth.js');
const {previewPath,mountStudyPreview}=await import('./study-signed-preview.mjs');
const {mountStudyTeacherOpening}=await import('./study-teacher-opening.mjs');
initDb();migrateV2();migrateV3();migrateRoster();

const p1='Synthetic-'+randomBytes(18).toString('hex');
const p2='Synthetic-'+randomBytes(18).toString('hex');
const addUser=db.prepare('INSERT INTO users(id,username,password_hash,role,class_id_ref,grade) VALUES(?,?,?,?,?,7)');
addUser.run('qa-teacher-a','qa-teacher-a',hashPassword(p1),'teacher','qa-class-a');
addUser.run('qa-teacher-peer','qa-teacher-peer',hashPassword(p2),'teacher','qa-class-a');
db.exec("INSERT INTO classes(id,name,user_id) VALUES('qa-class-a','Synthetic A',NULL),('qa-class-b','Synthetic B','qa-teacher-a')");
const addStudent=db.prepare('INSERT INTO students(id,class_id,name,student_no,grade) VALUES(?,?,?,?,7)');
const students=[['qa-alpha','qa-class-a','Synthetic Alpha','990858211'],['qa-beta','qa-class-b','Synthetic Beta','990858212'],
 ['qa-gamma','qa-class-a','Synthetic Gamma','990858213']];
for(const row of students)addStudent.run(...row);
const quizDb=new DatabaseSync(':memory:');
const quiz=createVersionedStudyFixture({clock:Date.now,database:quizDb});
const grade='G7',unit='demo-multiply';
const stage=(version,n)=>quiz.stageDraft({synthetic:true,groups:[{grade,unit,unitVersion:version,
 questions:Array.from({length:5},(_,i)=>({questionId:'qa-opening-'+String(i+1),version,type:'short',
 stem:(i+4)+' × '+n+' = ?',answers:[String((i+4)*n)]}))}]});
const v1=stage('v1',7),v2=stage('v2',9);
const approve=(draft,expectedCurrent)=>quiz.simulateApproval({grade,unit,version:draft.version,digest:draft.digest,expectedCurrent,checked:true});
assert(v1.ok&&v2.ok&&approve(v1,null).ok);
const path=previewPath+'/teacher-opening', env={...process.env};
async function scenario(override,wantMounted,fn){
 const app=express();app.use('/api/auth',express.json(),authRoutes);
 const teacher=mountStudyTeacherOpening(app,{env:{...env,...override},quiz});
 assert.equal(Boolean(teacher),wantMounted);
 if(teacher)assert.equal(mountStudyPreview(app,{env:{...env,...override},quiz,approvedByClass:teacher}),true);
 const srv=app.listen(0,'127.0.0.1');
 try{await once(srv,'listening');const origin='http://127.0.0.1:'+srv.address().port;
  await fn(async(url,body,token)=>{
   const r=await fetch(origin+url,{method:'POST',headers:{'Content-Type':'application/json',
    ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
   return {status:r.status,json:r.headers.get('content-type')?.includes('json')?await r.json():null};
  });
 }finally{await new Promise(resolve=>srv.close(resolve));}
}
for(const flag of [{MOJING_STUDY_TEACHER_QA:'0'},{MOJING_STUDY_SESSION_QA:'0'},{NODE_ENV:'production'},{PET_GARDEN_DB:'fixture-not-memory'}])
 await scenario(flag,false,async call=>assert.equal((await call(path,{})).status,404));
assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='qa_study_openings'").get().n,0);

const state=()=>JSON.stringify({
 balances:db.prepare('SELECT id,game_points FROM users ORDER BY id').all(),
 classroom:db.prepare('SELECT id,total_points FROM students ORDER BY id').all(),
 rank:db.prepare('SELECT * FROM pvp_rankings ORDER BY user_id').all(),
 teacherHistory:db.prepare('SELECT * FROM evaluation_records ORDER BY id').all(),
 history:db.prepare('SELECT * FROM game_points_records ORDER BY id').all()});
const counter=()=>db.prepare('SELECT total_changes()').pluck().get();
const audit=()=>db.prepare('SELECT * FROM qa_study_opening_audit ORDER BY id').all();
await scenario({},true,async call=>{
 db.prepare("INSERT INTO qa_study_teacher_grants VALUES('qa-teacher-a','qa-class-a','G7',NULL)").run();
 const login=async (username,password)=>{
   const r=await call('/api/auth/login',{username,password});
   assert.equal(r.status,200);assert.equal(r.json.user.role,'teacher');return r.json.token;
 };
 const teacher=await login('qa-teacher-a',p1),peer=await login('qa-teacher-peer',p2);
 const tokens=[];
 for(const row of students){
  const r=await call('/api/auth/student/login',{studentNo:row[3],realName:row[2]});
  assert.equal(r.status,200);tokens.push(r.json.token);
 }
 const [a,b,c]=tokens, before=state();
 const open1={classId:'qa-class-a',unit,version:'v1',digest:v1.digest,opened:true,expectedRevision:0};
 const open2={...open1,version:'v2',digest:v2.digest};
 const mutate=(body,token)=>call(path,body,token);
 const start=token=>call(previewPath+'/start',{},token);
 const submit=(attemptId,token)=>call(previewPath+'/submit',{attemptId,answers:{}},token);
 const denied=async (expected,cmd,token)=>{
   const writes=counter(), beforeAudit=audit().length;
   const result=await mutate(cmd,token);
   assert.equal(result.status,expected);
   assert.equal(counter(),writes);assert.equal(audit().length,beforeAudit);
   return result.json;
 };
 assert.equal((await start(a)).status,403);
 await denied(401,open1);
 await denied(403,open1,a);
 await denied(403,open1,peer);
 await denied(403,{...open1,classId:'qa-class-b'},teacher); // legacy owner is not a delegation
 await denied(403,open2,teacher); // staged but not approved
 for(const key of ['owner','role','teacherId','grade'])await denied(400,{...open1,[key]:'qa-teacher-a'},teacher);
 await denied(400,[open1,{...open1,classId:'qa-class-b'}],teacher); // no partial batch writes
 const set=async(cmd,prev,opened)=>{
   const r=await mutate({...cmd,opened,expectedRevision:prev},teacher);
   assert.equal(r.status,200);assert.equal(r.json.opened,opened);assert(r.json.revision>prev);
   assert.equal(r.json.replayed,false);return r.json.revision;
 };
 const r1=await set(open1,0,true);
 const once=counter();
 assert.deepEqual(await mutate({...open1,expectedRevision:r1},teacher),
   {status:200,json:{ok:true,opened:true,replayed:true,revision:r1}});
 assert.equal(counter(),once);assert.equal(audit().length,1);
 const first=await start(a);assert.equal(first.status,200);
 assert(first.json.questions.every(q=>q.prompt.includes(' × 7 =')));
 assert.equal((await start(b)).status,403);
 assert(approve(v2,'v1').ok);
 await denied(409,{...open2,expectedRevision:r1},teacher); // close the previous pointer first
 const revoke=db.prepare("UPDATE qa_study_teacher_grants SET revoked_at=? WHERE teacher_id='qa-teacher-a' AND class_id='qa-class-a'");
 revoke.run(Date.now());
 await denied(403,{...open1,opened:false,expectedRevision:r1},teacher); // signed teacher lost delegation
 assert.equal((await start(a)).json.attemptId,first.json.attemptId); // classroom is still open
 revoke.run(null);
 const oldClose={...open1,opened:false,expectedRevision:r1};
 const r2=await set(open1,r1,false);
 assert.equal((await submit(first.json.attemptId,a)).status,403); // actual closing blocks student immediately
 assert.deepEqual(await denied(409,open1,teacher),{ok:false,code:'STALE_OPENING',revision:r2});
 const r3=await set(open1,r2,true);
 assert.deepEqual(await denied(409,oldClose,teacher),{ok:false,code:'STALE_OPENING',revision:r3});
 assert.equal((await submit(first.json.attemptId,a)).status,403); // same version, new opening generation
 const r4=await set(open1,r3,false);
 const r5=await set(open2,r4,true);
 const afterSwitch=quizDb.prepare('SELECT total_changes()').get()['total_changes()'];
 assert.equal((await submit(first.json.attemptId,a)).status,403);
 assert.equal((await start(a)).status,403); // same-day old attempt stays blocked, no automatic replacement
 assert.equal(quizDb.prepare('SELECT total_changes()').get()['total_changes()'],afterSwitch);
 const next=await start(c);assert.equal(next.status,200);
 assert(next.json.questions.every(q=>q.prompt.includes(' × 9 =')));
 assert.equal((await call(previewPath+'/claim',{},a)).status,404);
 await denied(403,{...open2,opened:false,expectedRevision:r5},a);
 const r6=await set(open2,r5,false);
 assert.deepEqual(audit().map(({id,actor_id,class_id,version,action})=>[id,actor_id,class_id,version,action]),
  [[r1,'qa-teacher-a','qa-class-a','v1','open'],[r2,'qa-teacher-a','qa-class-a','v1','close'],
   [r3,'qa-teacher-a','qa-class-a','v1','open'],[r4,'qa-teacher-a','qa-class-a','v1','close'],
   [r5,'qa-teacher-a','qa-class-a','v2','open'],[r6,'qa-teacher-a','qa-class-a','v2','close']]);
 assert(audit().every(row=>row.happened_at>0&&row.digest===(row.version==='v1'?v1.digest:v2.digest)));
 assert.throws(()=>db.exec("UPDATE qa_study_opening_audit SET action='close' WHERE id=1"),/append-only/);
 assert.throws(()=>db.exec('DELETE FROM qa_study_opening_audit WHERE id=1'),/append-only/);
 assert.equal(state(),before);
});
console.log('PASS signed Windows teacher: revoked/peer/out-of-class/mixed batch zero writes; one approved v1/v2 per delegated class, stale open/close 409 zero writes; append-only six-event audit; student read/scoring gating; no production mount or payout');
quiz.close();quizDb.close();db.close();
