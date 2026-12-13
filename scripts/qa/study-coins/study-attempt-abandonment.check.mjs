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
 questions:Array.from({length:52},(_,i)=>({questionId:'qa-opening-'+String(i+1),version,type:'short',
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
  await fn(async(url,body,token,method='POST')=>{
   const r=await fetch(origin+url,{method,headers:{'Content-Type':'application/json',
    ...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
   return {status:r.status,json:r.headers.get('content-type')?.includes('json')?await r.json():null};
  });
 }finally{await new Promise(resolve=>srv.close(resolve));}
}
for(const flag of [{MOJING_STUDY_TEACHER_QA:'0'},{MOJING_STUDY_SESSION_QA:'0'},{NODE_ENV:'production'},{PET_GARDEN_DB:'fixture-not-memory'}])
 await scenario(flag,false,async call=>{assert.equal((await call(path,{})).status,404);assert.equal((await call(previewPath+'/abandon',{})).status,404);assert.equal((await call(previewPath+'/attempts/example/abandonment',undefined,null,'GET')).status,404)});
assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='qa_study_openings'").get().n,0);

const state=()=>JSON.stringify({
 balances:db.prepare('SELECT id,game_points FROM users ORDER BY id').all(),
 classroom:db.prepare('SELECT id,total_points FROM students ORDER BY id').all(),
 rank:db.prepare('SELECT * FROM pvp_rankings ORDER BY user_id').all(),
 teacherHistory:db.prepare('SELECT * FROM evaluation_records ORDER BY id').all(),
 history:db.prepare('SELECT * FROM game_points_records ORDER BY id').all()});
const counter=()=>db.prepare('SELECT total_changes()').pluck().get();
const audit=()=>db.prepare('SELECT * FROM qa_study_opening_audit ORDER BY id').all();
const quizWrites=()=>quizDb.prepare('SELECT total_changes()').get()['total_changes()'];
let remountScene;
const copyAttempt=(uid,id)=>quizDb.prepare('SELECT * FROM attempts WHERE id=? AND account=?').get(id,uid);
await scenario({},true,async call=>{
 const addGrant=db.prepare('INSERT INTO qa_study_teacher_grants VALUES(?,?,?,NULL)');
 addGrant.run('qa-teacher-a','qa-class-a','G7');addGrant.run('qa-teacher-peer','qa-class-b','G7');
 const login=async(username,password)=>{
  const r=await call('/api/auth/login',{username,password});assert.equal(r.status,200);
  assert.equal(r.json.user.role,'teacher');return r.json.token;
 };
 const teacherA=await login('qa-teacher-a',p1),teacherB=await login('qa-teacher-peer',p2);
 const [a,b,c]=await Promise.all(students.map(async row=>{
  const r=await call('/api/auth/student/login',{studentNo:row[3],realName:row[2]});
  assert.equal(r.status,200);return r.json;
 }));
 const baseline=state(), open1={classId:'qa-class-a',unit,version:'v1',digest:v1.digest};
 const open2={...open1,version:'v2',digest:v2.digest};
 const change=async(cmd,token,expectedRevision,opened)=>{
  const r=await call(path,{...cmd,expectedRevision,opened},token);assert.equal(r.status,200);return r.json.revision;
 };
 const start=s=>call(previewPath+'/start',{},s.token);
 const abandon=(id,s,extra={})=>call(previewPath+'/abandon',{attemptId:id,...extra},s?.token);
 const status=(id,s)=>call(previewPath+'/attempts/'+id+'/abandonment',undefined,s.token,'GET');
 const submit=(attemptId,answers,s)=>call(previewPath+'/submit',{attemptId,answers},s.token);
 const score=async group=>submit(group.attemptId,Object.fromEntries(group.questions.map(q=>{
  const m=q.prompt.match(/(\d+) × (\d+) /u);assert(m);return [q.id,String(Number(m[1])*Number(m[2]))];
 })),a);
 const refused=async(code,fn)=>{
  const quizCount=quizWrites(), appCount=counter();
  assert.equal((await fn()).status,code);assert.equal(quizWrites(),quizCount);assert.equal(counter(),appCount);
 };
 const ra=await change(open1,teacherA,0,true);
 await change({...open1,classId:'qa-class-b'},teacherB,0,true);
 const first=(await start(a)).json;
 assert.equal(first.attemptNumber,1);
 const original=copyAttempt(a.user.id,first.attemptId);
 await refused(401,()=>abandon(first.attemptId,null));
 await refused(409,()=>abandon(first.attemptId,a));
 assert.deepEqual(await status(first.attemptId,a),{status:200,json:{abandoned:false}});
 await refused(404,()=>status(first.attemptId,c));
 await refused(404,()=>abandon(first.attemptId,c));
 const transfer=classId=>{
  db.prepare('UPDATE students SET class_id=? WHERE id=?').run(classId,students[0][0]);
  db.prepare('UPDATE users SET class_id_ref=? WHERE id=?').run(classId,a.user.id);
 };
 transfer('qa-class-b');
 await refused(403,()=>abandon(first.attemptId,a));
 await refused(404,()=>status(first.attemptId,a));
 transfer('qa-class-a');
 assert(approve(v2,'v1').ok);
 await refused(409,()=>abandon(first.attemptId,a));
 const rb=await change(open1,teacherA,ra,false);
 await refused(403,()=>abandon(first.attemptId,a));
 const rc=await change(open2,teacherA,rb,true);
 await refused(403,()=>start(a));
 for(const key of ['userId','account','classId','version','openingId','reward'])
  await refused(400,()=>abandon(first.attemptId,a,{[key]:'forged'}));
 await refused(404,()=>abandon(first.attemptId,b));
 assert.deepEqual(await abandon(first.attemptId,a),{status:200,json:{ok:true,replayed:false}});
 const {abandoned_at,...unchanged}=copyAttempt(a.user.id,first.attemptId);
 const {abandoned_at:prior,...before}=original;
 assert.equal(prior,null);assert(Number.isSafeInteger(abandoned_at));assert.deepEqual(unchanged,before);
 assert.equal(quiz.settlement(a.user.id,first.attemptId),null);
 assert.deepEqual(await status(first.attemptId,a),{status:200,json:{abandoned:true}});
 await refused(404,()=>status(first.attemptId,c));
 const replayWrites=quizWrites();
 assert.deepEqual(await abandon(first.attemptId,a),{status:200,json:{ok:true,replayed:true}});
 assert.equal(quizWrites(),replayWrites);
 await refused(403,()=>submit(first.attemptId,{},a));
 let second,tenth;
 for(let n=2;n<=10;n++){
  const response=await start(a);assert.equal(response.status,200);
  const item=response.json;assert.equal(item.attemptNumber,n);
  assert(item.questions.every(q=>q.prompt.includes(' × 9 =')));
  if(n===2){second=item;assert(!first.questions.some(q=>item.questions.some(p=>p.id===q.id)));}
  if(n===10){tenth=item;break;}
  assert.deepEqual(await score(item),{status:200,json:{ok:true,correct:5,total:5,pass:true,version:'v2'}});
 }
 const rd=await change(open2,teacherA,rc,false);
 await change(open2,teacherA,rd,true);
 await refused(409,()=>abandon(second.attemptId,a));
 assert.equal((await abandon(tenth.attemptId,a)).status,200);
 const qBefore=quizWrites();
 assert.deepEqual(await start(a),{status:400,json:{ok:false,code:'DAILY_ATTEMPT_LIMIT'}});
 assert.equal(quizWrites(),qBefore);
 const rows=quizDb.prepare('SELECT ordinal,abandoned_at,result FROM attempts WHERE account=? ORDER BY ordinal').all(a.user.id);
 assert.deepEqual(rows.map(x=>x.ordinal),[1,2,3,4,5,6,7,8,9,10]);
 assert.deepEqual(rows.filter(x=>x.abandoned_at!==null).map(x=>x.ordinal),[1,10]);
 assert.deepEqual(rows.filter(x=>x.result!==null).map(x=>x.ordinal),[2,3,4,5,6,7,8,9]);
 await refused(404,()=>call(previewPath+'/claim',{},a.token));
 assert.equal(state(),baseline);
 const previousC=await start(c);
 assert.equal(previousC.status,200);
 remountScene={token:c.token,id:previousC.json.attemptId};
 assert.deepEqual(quizDb.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(x=>x.name),['active','approvals','attempts','revisions']);
});
await scenario({},true,async call=>{
 const before=quizWrites(), writes=counter(), {token,id}=remountScene;
 assert.deepEqual(await call(previewPath+'/start',{},token),
  {status:403,json:{ok:false,code:'ATTEMPT_BINDING_REQUIRED'}});
 for(const [method,body] of [['submit',{attemptId:id,answers:{}}],['abandon',{attemptId:id}]])
  assert.deepEqual(await call(previewPath+'/'+method,body,token),{status:404,json:{ok:false,code:'ATTEMPT_NOT_FOUND'}});
 assert.equal(quizWrites(),before);assert.equal(counter(),writes);
});
console.log('PASS Windows signed: own old attempts abandoned 1/10; scoped single status; no ordinal 11, unbound remount or payout; original scores/history unchanged');
quiz.close();quizDb.close();db.close();
