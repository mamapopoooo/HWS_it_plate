import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createVersionedStudyFixture } from './versioned-study-fixture.mjs';

Object.assign(process.env, { NODE_ENV:'development', PET_GARDEN_DB:':memory:',
  PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'), MOJING_STUDY_SESSION_QA:'1' });
const { db, initDb } = await import('../../../server/db.js');
const { migrateV2 } = await import('../../../server/game/migrate-v2.js');
const { migrateV3 } = await import('../../../server/game/migrate-v3.js');
const { migrateRoster } = await import('../../../server/game/migrate-roster.js');
const { default:authRoutes } = await import('../../../server/routes/auth.js');
const { mountStudyPreview, previewPath } = await import('./study-signed-preview.mjs');

initDb();
migrateV2();migrateV3();migrateRoster();
db.exec("INSERT INTO classes(id,name) VALUES('qa-open','Synthetic open'),('qa-closed','Synthetic closed'),('qa-transfer','Synthetic transfer')");
const add = db.prepare('INSERT INTO students(id,class_id,name,student_no,grade) VALUES(?,?,?,?,7)');
const candidates = [['qa-a','qa-open','Synthetic Alpha','990858201'],['qa-b','qa-closed','Synthetic Beta','990858202'],
 ['qa-c','qa-open','Synthetic Gamma','990858203'],['qa-d','qa-open','Synthetic Delta','990858204'],['qa-e','qa-open','Synthetic Epsilon','990858205'],['qa-z','qa-open','Synthetic Zeta','990858206']];
for(const row of candidates) add.run(...row);

const privateQuizDb = new DatabaseSync(':memory:');
let now=Date.parse('2026-12-13T10:00:00Z');
const quiz = createVersionedStudyFixture({ clock:()=>now, database:privateQuizDb });
const grade='G7', unit='demo-multiply';
function revision(version, factor) {
 return {synthetic:true,groups:[{grade,unit,unitVersion:version,questions:Array.from({length:25},(_,i)=>({
  questionId:'qa-q'+(i+1),version,type:'short',stem:(i+4)+' × '+factor+' = ?',answers:[String((i+4)*factor)]
 }))}]};
}
const draft=quiz.stageDraft(revision('v1',7));
assert.equal(draft.ok,true, JSON.stringify(draft.issues));
const v2=quiz.stageDraft(revision('v2',9));assert.equal(v2.ok,true);
assert.equal(quiz.simulateApproval({grade,unit,version:'v1',digest:draft.digest,expectedCurrent:null,checked:true}).ok,true);
const grant={grade,unit,version:'v1',digest:draft.digest,openingId:1};
const approvedByClass = new Map([['qa-open',grant],['qa-transfer',grant]]);
const reviewByClass=new Map();
for (const unit of ['demo-history', 'demo-global-only']) {
 const history = revision('v1', unit.endsWith('only') ? 13 : 11);
 history.groups[0].unit = unit;
 for(const q of history.groups[0].questions) q.questionId=unit+'-'+q.questionId;
 const staged=quiz.stageDraft(history); assert(staged.ok,JSON.stringify(staged.issues));
 assert(quiz.simulateApproval({grade,unit,version:'v1',digest:staged.digest,expectedCurrent:null,checked:true}).ok);
 if(unit==='demo-history') reviewByClass.set('qa-open',{grade,unit,version:'v1',digest:staged.digest,openingId:1,reviewGrantId:1});
}

const originalReview=reviewByClass.get('qa-open');
const env={...process.env};
const quizWrites=()=>privateQuizDb.prepare('SELECT total_changes()').get()['total_changes()'];
const dbWrites=()=>db.prepare('SELECT total_changes()').pluck().get();
async function withApp(override, wantMounted, callback) {
 const app=express();
 app.use('/api/auth',express.json(),authRoutes);
 assert.equal(mountStudyPreview(app,{env:{...env,...override},quiz,approvedByClass,reviewByClass}),wantMounted);
 const srv=app.listen(0,'127.0.0.1');
 try{
  await once(srv,'listening');
  const origin='http://127.0.0.1:'+srv.address().port;
  return await callback(async(path,body,token,method='POST')=>{
    const r=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',
     ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    return { status:r.status, json:r.headers.get('content-type')?.includes('json')?await r.json():null };
  }, origin);
 }finally{await new Promise(done=>srv.close(done));}
}

for(const cfg of [{MOJING_STUDY_SESSION_QA:'0'},{NODE_ENV:'production'},{NODE_ENV:'test'},{PET_GARDEN_DB:'not-memory'}]){
 await withApp(cfg,false,async call=>{
  assert.equal((await call(previewPath+'/units',undefined,undefined,'GET')).status,404);
  assert.equal((await call(previewPath+'/ui',undefined,undefined,'GET')).status,404);
  for(const path of ['/start','/submit'])assert.equal((await call(previewPath+path,{})).status,404);
 });
}
const counters=()=>JSON.stringify({
 classroom:db.prepare('SELECT id,total_points FROM students ORDER BY id').all(),
 currentBalance:db.prepare('SELECT id,game_points FROM users ORDER BY id').all(),
 history:db.prepare('SELECT * FROM game_points_records ORDER BY id').all(),
 teacherHistory:db.prepare('SELECT * FROM evaluation_records ORDER BY id').all(),
 rank:db.prepare('SELECT * FROM pvp_rankings ORDER BY user_id').all()
});
await withApp({},true,async call=>{
 const start=(body,token)=>call(previewPath+'/start',body,token);
 const submit=(body,token)=>call(previewPath+'/submit',body,token);
 const login=async row=>{
  const r=await call('/api/auth/student/login',{studentNo:row[3],realName:row[2]});
  assert.equal(r.status,200);assert.equal(r.json.user.role,'student');return r.json;
 };
 const [alpha,beta,gamma,delta,epsilon,zeta]=await Promise.all(candidates.map(row=>login(row)));

 const before=counters(), appWrites=dbWrites(), noQuizYet=quizWrites();
 for(const token of [undefined,'guest']) assert.equal((await start({},token)).status,401);

 for(const key of ['userId','classId','grade','version','digest','correct','amount','reward']){
   assert.equal((await start({[key]:'forged'},alpha.token)).status,400);
 }
 assert.equal(quizWrites(),noQuizYet);
 const list=(token,path='')=>call(previewPath+'/units'+path,undefined,token,'GET');
 const currentOnly={ok:true,units:[{unit,kind:'current'}]};
 const history=reviewByClass.get('qa-open');
 assert.deepEqual(await list(alpha.token),{status:200,json:{ok:true,units:[{unit,kind:'current'},{unit:'demo-history',kind:'review'}]}});
 approvedByClass.set('qa-closed',grant); assert.deepEqual(await list(beta.token),{status:200,json:currentOnly}); approvedByClass.delete('qa-closed');
 assert.equal((await list()).status,401);
 for(const key of ['classId','userId','grade','version','unit'])assert.equal((await list(alpha.token,'?'+key+'=forged')).status,400);
 reviewByClass.set('qa-open',{...history,openingId:2});
 assert.deepEqual(await list(alpha.token),{status:200,json:currentOnly});
 reviewByClass.delete('qa-open');
 assert.deepEqual(await list(alpha.token),{status:200,json:currentOnly});
 reviewByClass.set('qa-open',history);
 approvedByClass.delete('qa-open');assert.equal((await list(alpha.token)).status,403);approvedByClass.set('qa-open',grant);
 assert.equal((await start({},beta.token)).status,403);
 assert.equal(dbWrites(),appWrites);assert.equal(quizWrites(),noQuizYet);

 const settledCurrent = await start({},alpha.token);
 assert.equal(settledCurrent.status,200);assert.equal(settledCurrent.json.attemptNumber,1);

 const beforeSwitch=quizWrites();
 assert.equal((await start({unit:history.unit},alpha.token)).status,409);
 assert.equal((await start({unit:'demo-global-only'},alpha.token)).status,403);
 for(const key of ['grade','version','digest','answers','classId'])assert.equal((await start({unit:history.unit,[key]:'forged'},alpha.token)).status,400);
 assert.deepEqual(await start({},alpha.token),settledCurrent);
 assert.equal(quizWrites(),beforeSwitch);

 const group=await start({},alpha.token);
 assert.equal(group.status,200);assert.equal(group.json.questions.length,5);
 assert.doesNotMatch(JSON.stringify(group.json),/accepted|answerKey|digest|explanation|serverOnly|version/i);
 const answers=Object.fromEntries(group.json.questions.map((q,index)=>{
   const m=q.prompt.match(/(\d+) × (\d+) /u);assert(m);assert.equal(m[2],'7');
   return [q.id,index<3?String(Number(m[1])*7):'unauthoritative mock wrong answer'];
 }));
 const command={attemptId:group.json.attemptId,answers};
 const afterStart=quizWrites();
 assert.equal((await submit(command,beta.token)).status,403);
 assert.equal((await submit(command,gamma.token)).status,404);
 assert.equal((await submit(command)).status,401);
 for(const key of ['userId','classId','version','correct','correctRate','reward','amount']){
   assert.equal((await submit({...command,[key]:99},alpha.token)).status,400);
 }
 const transfer=classId=>{
   db.prepare('UPDATE students SET class_id=? WHERE id=?').run(classId,candidates[0][0]);
   db.prepare('UPDATE users SET class_id_ref=? WHERE id=?').run(classId,alpha.user.id);
 };
 transfer('qa-transfer');
 const beforeDenied=dbWrites();
 assert.deepEqual(await submit(command,alpha.token),{status:403,json:{ok:false,code:'ATTEMPT_GRANT_CHANGED'}});
 assert.equal(dbWrites(),beforeDenied);
 transfer('qa-open');
 approvedByClass.delete('qa-open');
 const resumedRoster=dbWrites();
 assert.deepEqual(await submit(command,alpha.token),{status:403,json:{ok:false,code:'CLASS_NOT_OPEN'}});
 assert.equal(dbWrites(),resumedRoster);
 approvedByClass.set('qa-open',grant);
 assert.equal(quizWrites(),afterStart);
 const published=quiz.simulateApproval({grade,unit,version:'v2',digest:v2.digest,expectedCurrent:'v1',checked:true});
 assert.equal(published.ok,true);
 const writesAfterPublish=quizWrites();
 const score=await submit(command,alpha.token);
 assert.deepEqual(score,{status:200,json:{ok:true,correct:3,total:5,pass:true,version:'v1'}});
 assert.equal(quizWrites(),writesAfterPublish+1);
 const review = await start({unit:history.unit},alpha.token);
 assert.equal(review.status,200);assert.equal(review.json.attemptNumber,2);assert(review.json.questions.every(q=>q.prompt.includes('11')));
 const reviewAnswers=Object.fromEntries(review.json.questions.map((q,i)=>[q.id,i<3?String(Number.parseInt(q.prompt,10)*11):'wrong']));
 const reviewCommand={attemptId:review.json.attemptId,answers:reviewAnswers};
 const beforeReview=quizWrites();
 reviewByClass.delete('qa-open');
 assert.equal((await start({unit:history.unit},alpha.token)).status,403);
 assert.equal((await submit(reviewCommand,alpha.token)).status,403);
 assert.equal(quizWrites(),beforeReview);
 reviewByClass.set('qa-open',history);
 assert.deepEqual(await start({unit:history.unit},alpha.token),review);
 assert.deepEqual(await submit(reviewCommand,alpha.token),{status:200,json:{ok:true,correct:3,total:5,pass:true,version:'v1'}});

 const grantProof=await start({unit:history.unit},zeta.token);
 assert.equal(grantProof.status,200);
 const abandon=(attemptId,token)=>call(previewPath+'/abandon',{attemptId},token);
 assert.equal((await abandon(grantProof.json.attemptId,zeta.token)).status,409);
 assert.equal((await abandon(grantProof.json.attemptId,alpha.token)).status,404);
 assert.equal((await abandon('synthetic-missing-binding',zeta.token)).status,404);

 const beforeOld=quizWrites();
 reviewByClass.set('qa-open',{...history,reviewGrantId:2});
 assert.equal((await start({unit:history.unit},zeta.token)).status,403);
 assert.equal((await submit({attemptId:grantProof.json.attemptId,answers:{}},zeta.token)).status,403);
 assert.equal(quizWrites(),beforeOld);
 const beforeAbandon=quizWrites();
 const abandoned=await abandon(grantProof.json.attemptId,zeta.token);
 assert.equal(abandoned.status,200);
 assert(quizWrites()>beforeAbandon);
 const afterAbandon=quizWrites();
 assert.equal((await abandon(grantProof.json.attemptId,zeta.token)).status,200);
 assert.equal(quizWrites(),afterAbandon);
 const reOpened=await start({unit:history.unit},zeta.token);
 assert.equal(reOpened.status,200);assert.equal(reOpened.json.attemptNumber,2);
 assert.notEqual(reOpened.json.attemptId,grantProof.json.attemptId);

 const keeper = epsilon;
 const writeCheck=()=>quizWrites();
 for(let i=0;i<10;i++){
   const chosen=i%2===0?unit:history.unit;
   const attempt=await start({unit:chosen},keeper.token);
   assert.equal(attempt.status,200);assert.equal(attempt.json.attemptNumber,i+1);
   const answers=Object.fromEntries(attempt.json.questions.map(q=>[q.id,'wrong']));
   if(i===9){
     const currentHistory=reviewByClass.get('qa-open');
     reviewByClass.delete('qa-open');
     assert.equal((await abandon(attempt.json.attemptId,keeper.token)).status,200);
     reviewByClass.set('qa-open',{...currentHistory,reviewGrantId:3});
   }else{
     assert.equal((await submit({attemptId:attempt.json.attemptId,answers},keeper.token)).status,200);
   }
 }
 const afterTen=writeCheck();
 for(const selected of [unit,history.unit])assert.deepEqual(await start({unit:selected},keeper.token),{status:400,json:{ok:false,code:'DAILY_ATTEMPT_LIMIT'}});
 assert.equal(writeCheck(),afterTen);

 const beforeProtected=quizWrites();
 assert.equal((await abandon(review.json.attemptId,alpha.token)).status,409);
 db.prepare('UPDATE students SET class_id=? WHERE id=?').run('qa-transfer',candidates[5][0]);
 db.prepare('UPDATE users SET class_id_ref=? WHERE id=?').run('qa-transfer',zeta.user.id);
 assert.equal((await abandon(reOpened.json.attemptId,zeta.token)).status,403);
 db.prepare('UPDATE students SET class_id=? WHERE id=?').run('qa-open',candidates[5][0]);
 db.prepare('UPDATE users SET class_id_ref=? WHERE id=?').run('qa-open',zeta.user.id);
 assert.equal(quizWrites(),beforeProtected);
 now+=24*60*60*1000;
 assert.equal((await abandon(reOpened.json.attemptId,zeta.token)).status,409);
 assert.equal(quizWrites(),beforeProtected);
 const tomorrow=await start({unit:history.unit},zeta.token);
 assert.equal(tomorrow.status,200);assert.equal(tomorrow.json.attemptNumber,1);
 now-=24*60*60*1000;
 assert.equal((await call(previewPath+'/claim',{},alpha.token)).status,404);
 const stillV1=await start({},gamma.token);
 assert.equal(stillV1.status,200);
 assert(stillV1.json.questions.every(q=>q.prompt.includes(' × 7 =')));
 const newGradeGrant={grade,unit,version:'v2',digest:v2.digest};
 approvedByClass.set('qa-open',{...newGradeGrant,digest:'f'.repeat(64)});
 const beforeUnapproved=quizWrites();
 assert.deepEqual(await start({},delta.token),{status:403,json:{ok:false,code:'CLASS_VERSION_NOT_OPEN'}});
 assert.equal(quizWrites(),beforeUnapproved);
 approvedByClass.set('qa-open',newGradeGrant);
 const oldCommand={attemptId:stillV1.json.attemptId,answers:{}};
 assert.deepEqual(await submit(oldCommand,gamma.token),{status:403,json:{ok:false,code:'ATTEMPT_GRANT_CHANGED'}});
 assert.deepEqual(await start({},gamma.token),{status:403,json:{ok:false,code:'ATTEMPT_GRANT_CHANGED'}});
 assert.equal(quizWrites(),beforeUnapproved);
 const newV2=await start({},delta.token);
 assert.equal(newV2.status,200);
 assert(newV2.json.questions.every(q=>q.prompt.includes(' × 9 =')));
 // Pinned real schema has no student/account disable column. Role revocation is rechecked from the database.
 for(const table of ['users','students'])
   assert.equal(db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name==='is_active'),false);
 db.prepare("UPDATE users SET role='teacher' WHERE id=?").run(delta.user.id);
 const beforeRoleDenial=dbWrites(), quizBeforeRoleDenial=quizWrites();
 assert.deepEqual(await submit({attemptId:newV2.json.attemptId,answers:{}},delta.token),
   {status:403,json:{ok:false,code:'STUDENT_ROSTER_REQUIRED'}});
 assert.equal(dbWrites(),beforeRoleDenial);assert.equal(quizWrites(),quizBeforeRoleDenial);
 db.prepare("UPDATE users SET role='student' WHERE id=?").run(delta.user.id);
 assert.equal(counters(),before);assert.equal(dbWrites(),appWrites+10); // the ten fixture-only role/roster edits, not HTTP writes
 assert.deepEqual(privateQuizDb.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r=>r.name),['active','approvals','attempts','revisions']);
});
console.log('PASS signed Windows DEV preview: flag or non-DEV absent; own registered session, global v2 leaves old/new v1 until explicit class switch; v1 scorer; denial/transfer/revocation zero writes; classroom/Rank unchanged; no reward mount');
if(process.env.MOJING_QA_EDGE_ROOT) {
 const {createRequire}=await import('node:module');
 const {chromium}=createRequire(process.env.MOJING_QA_EDGE_ROOT+'/package.json')('playwright-core');
 const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']});
 try {for(const width of [390,1280]){
  const name='Synthetic Edge '+width, studentNo='990871'+width;
  add.run('qa-edge-'+width,'qa-open',name,studentNo);
  approvedByClass.set('qa-open',grant);
  reviewByClass.set('qa-open',{...originalReview,reviewGrantId:7});
  await withApp({},true,async (_call,origin)=>{
   const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
   const page=await context.newPage(), foreign=[], errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){foreign.push('foreign');return r.abort();}return r.continue();});
   const request=async (path,fn)=>{
    const reply=page.waitForResponse(r=>r.url().endsWith(path));await fn();return await reply;
   };
   await page.goto(origin+previewPath+'/ui');
   await page.locator('#student').fill(studentNo);await page.locator('#name').fill(name);
   assert.equal((await request('/student/login',()=>page.getByText('登录',{exact:true}).click())).status(),200);
   await page.getByRole('option',{name:/旧单元复习/}).waitFor({state:'attached'});
   await page.locator('#units').selectOption('demo-history');
   let result=await request('/start',()=>page.locator('#start').click());
   const original=await result.json();assert.equal(original.attemptNumber,1);
   await page.locator('#questions input').first().fill('仍在答题');
   result=await request('/start',()=>page.locator('#start').click());
   assert.equal((await result.json()).attemptId,original.attemptId);
   assert.equal(await page.locator('#questions input').first().inputValue(),'仍在答题');
   reviewByClass.set('qa-open',{...originalReview,reviewGrantId:8});
   result=await request('/availability',()=>page.locator('#refresh').click());
   assert.equal(result.status(),403);await page.locator('#abandon').waitFor();
   assert.equal(await page.locator('#questions input').count(),0);
   assert.equal((await request('/abandon',()=>page.locator('#abandon').click())).status(),200);
   await page.locator('#abandon').waitFor({state:'hidden'});
   await page.locator('#units').selectOption(unit);
   result=await request('/start',()=>page.locator('#start').click());
   assert.equal((await result.json()).attemptNumber,2);
   for(const input of await page.locator('#questions input').all())await input.fill('wrong');
   assert.equal((await request('/submit',()=>page.locator('#quiz button').click())).status(),200);
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('未发放任何奖励'));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(foreign,[]);assert.deepEqual(errors,[]);
   await context.close();
  });
 }
 console.log('PASS signed student QA Edge 390/1280: authenticated unit options, same-id resume, grant replacement and abandon, current group and scoring, loopback only');
 }finally{await browser.close();}
}

quiz.close();privateQuizDb.close();db.close();
