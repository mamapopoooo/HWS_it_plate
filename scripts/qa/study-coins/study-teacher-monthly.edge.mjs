import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {mkdtempSync,readdirSync,unlinkSync,rmdirSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import express from 'express'
import {DatabaseSync} from 'node:sqlite'
import {createStudyQuizFixture} from './study-quiz-fixture.mjs'
import {createMonthlyStudyPreview} from './study-monthly-freeze.mjs'
import {createStudyPilotFixture} from './study-pilot-credential.mjs'

assert.equal(process.platform,'win32')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),
 MOJING_STUDY_SESSION_QA:'1',MOJING_STUDY_TEACHER_QA:'1',MOJING_STUDY_MONTHLY_QA:'1',MOJING_STUDY_MONTHLY_REVIEW_QA:'1'})
const {db,initDb}=await import('../../../server/db.js')
const {migrateV2}=await import('../../../server/game/migrate-v2.js')
const {migrateV3}=await import('../../../server/game/migrate-v3.js')
const {migrateRoster}=await import('../../../server/game/migrate-roster.js')
const {mountStudyTeacherOpening}=await import('./study-teacher-opening.mjs')
const {mountStudyTeacherMonthly,monthlyPath,monthlyPage}=await import('./study-teacher-monthly.mjs')
const {previewPath}=await import('./study-signed-preview.mjs')
initDb();migrateV2();migrateV3();migrateRoster()
db.exec("INSERT INTO classes(id,name) VALUES('qa-G7','Synthetic Grade 7 class'),('qa-G6','Synthetic Grade 6 class')")
for(const [a,grade] of [['grade-teacher',7],['ordinary-teacher',7],['grade-six-teacher',6]]){
 db.prepare("INSERT INTO users(id,username,password_hash,role,grade,class_id_ref) VALUES (?,?,'qa-no-login','teacher',?,?)")
  .run(a,a,grade,'qa-G'+grade)
}
db.prepare("INSERT INTO students(id,class_id,name,student_no,grade) VALUES('no-leak','qa-G7','QA PRIVATE ROSTER MARKER','990869999',7)").run()
const directory=mkdtempSync(join(realpathSync(tmpdir()),'mojing-synthetic-monthly-'))
const source=new DatabaseSync(join(directory,'synthetic-monthly.sqlite'))
let clock=Date.parse('2026-12-01T04:00:00Z'),now=1800000000
const bank={demo:Array.from({length:5},(_,i)=>({id:'demo-'+i,version:'v1',prompt:'synthetic '+i,accepted:['yes']}))}
const scorer=createStudyQuizFixture({bank,clock:()=>clock,database:source})
const frozen=createMonthlyStudyPreview({database:source,clock:()=>clock})
const learners=[['private-example-six','Demo-20','G6',3],
 ...[12,11,10,9,8,7,6,5,4,3,3,3].map((days,i)=>['private-example-seven-'+i,'Demo-'+String(i+1).padStart(2,'0'),'G7',days])];
for(const [account,label,grade,days] of learners){
 source.prepare('INSERT INTO qa_monthly_cohorts VALUES (?,?,?,?)').run('2026-12',account,label,'Demo-'+grade)
 for(let i=1;i<=days;i++){
  clock=Date.parse('2026-12-'+String(i).padStart(2,'0')+'T04:00:00Z')
  const profile={account,allowedUnits:['demo']}, a=scorer.start(profile,'demo')
  assert(a.ok)
  assert.equal(scorer.submit(profile,a.id,Object.fromEntries(a.questions.map(q=>[q.id,'yes']))).correct,5)
 }
}

clock=Date.parse('2027-01-02T04:00:00Z')
const plan=frozen.freezePrevious()
const fixed=()=>source.prepare('SELECT total_changes()').get()['total_changes()'];
const appWrites=db.prepare('SELECT total_changes()').pluck()
const classPilot=createStudyPilotFixture(()=>now), monthlyPilot=createStudyPilotFixture(()=>now,'grade-monthly')
async function withApp(override,fn){
 const env={...process.env,...override},app=express()
 const practice=mountStudyTeacherOpening(app,{env,quiz:{hasApproval:()=>false},readOnly:true,pilot:classPilot})
 const monthly=mountStudyTeacherMonthly(app,{env,practiceEnabled:!!practice,pilot:monthlyPilot,viewPrevious:frozen.viewPrevious,qaReview:{record:frozen.recordGradeReview,caps:{G6:2,G7:50}}})
 const srv=app.listen(0,'127.0.0.1')
 try{await once(srv,'listening');return await fn('http://127.0.0.1:'+srv.address().port,{practice,monthly})}
 finally{await new Promise(done=>srv.close(done))}
}
for(const off of [{NODE_ENV:'production'},{MOJING_STUDY_MONTHLY_QA:'0'},{MOJING_STUDY_TEACHER_QA:'0'},{MOJING_STUDY_SESSION_QA:'0'}]){
 await withApp(off,async(origin,{monthly})=>{
  assert.equal(monthly,null);assert.equal((await fetch(origin+monthlyPath)).status,404);assert.equal((await fetch(origin+monthlyPage)).status,404)
 })
}
await withApp({MOJING_STUDY_MONTHLY_REVIEW_QA:'0'},async(origin,{monthly})=>{
 assert(monthly);
 assert.equal((await fetch(origin+monthlyPath+'/review',{method:'POST'})).status,404);
});
const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
try {await withApp({},async (origin,{practice,monthly})=>{
 const teach=db.prepare('INSERT INTO qa_study_teacher_grants VALUES (?,?,?,NULL)')
 teach.run('grade-teacher','qa-G7','G7');teach.run('ordinary-teacher','qa-G7','G7');teach.run('grade-six-teacher','qa-G6','G6')
 const practice7=practice.renew('grade-teacher','qa-G7')
 const sameGradePractice=practice.renew('ordinary-teacher','qa-G7')
 practice.renew('grade-six-teacher','qa-G6')
 let t7=monthly.setMonthly('grade-teacher','qa-G7','G7',true,true)
 const t6=monthly.setMonthly('grade-six-teacher','qa-G6','G6',true)
 assert.throws(()=>monthly.setMonthly('grade-teacher','qa-G7','G6',true),/Current practice/)
 async function read(token,status,expected,route=monthlyPath){
  const pre=appWrites.get(), src=fixed()
  const r=await fetch(origin+route,{headers:token?{Authorization:'StudyPilot '+token}:{}})
  assert.equal(r.status,status);assert.equal(r.headers.get('cache-control'),'private, no-store');
  if(expected)assert.deepEqual(await r.json(),expected);
  assert.equal(appWrites.get(),pre);assert.equal(fixed(),src)
 }
 const group=grade=>{
  const g=plan.grades.find(x=>x.grade===grade)
  const warnings=grade==='G7'?['cutoff_tie']:['budget_over']
  return {month:'2026-12',grade,budget:g.budget,rows:g.rows,canGrant:false,warnings,
   ...(grade==='G7'?{reviewRef:createHash('sha256').update(JSON.stringify([plan.digest,grade,warnings])).digest('hex')}: {})}
 }
 await read(null,401);await read(practice7,401);await read(sameGradePractice,401);
 const onlyClass=await fetch(origin+previewPath+'/teacher-class-status',{headers:{Authorization:'StudyPilot '+sameGradePractice}});
 assert.equal(onlyClass.status,200);assert.equal((await onlyClass.json()).classes.length,1);
 await read(t7,200,group('G7'));await read(t6,200,group('G6'));await read(t7,400,null,monthlyPath+'?grade=G6');
 assert.equal((await fetch(origin+monthlyPath,{method:'POST',headers:{Authorization:'StudyPilot '+t7}})).status,404)
 assert.equal((await fetch(origin+monthlyPath+'/grant',{method:'POST'})).status,404)

 const post=(token,body)=>fetch(origin+monthlyPath+'/review',{method:'POST',headers:{Authorization:'StudyPilot '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
 assert.equal((await post(t6,{reference:group('G7').reviewRef})).status,403)
 assert.equal((await post(t7,{reference:group('G7').reviewRef,amount:900})).status,400)
 assert.equal((await post(t7,{reference:'0'.repeat(64)})).status,409)
 assert.equal((await post(sameGradePractice,{reference:group('G7').reviewRef})).status,401)
 let savedReceipt

 for(const width of [390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:840},serviceWorkers:'block'})
  const p=await ctx.newPage(),errors=[],external=[]
  p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push('foreign'),r.abort()))
  const get=async phrase=>p.waitForFunction(text=>document.getElementById('summary').textContent.includes(text),phrase)
  await p.goto(origin+monthlyPage);await get('年级授权已失效')
  await p.evaluate(t=>sessionStorage.setItem('qa-monthly-pilot',t),t7)
  await p.getByRole('button',{name:'重新读取'}).click();await get('北京时间 2026-12 · G7 · 拟发总计 '+group('G7').budget)
  assert.equal(await p.locator('#ranks li').count(),12)
  assert.doesNotMatch(await p.locator('body').innerText(),/Demo-20|private-example|990869999|ROSTER MARKER/)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))

  assert.match(await p.locator('#review-warning').innerText(),/第 10 名并列.*需复核.*未发放/)
  const action=p.getByRole('button',{name:'记录 QA 复核'})
  await action.waitFor()
  const pending=p.waitForResponse(r=>r.url().endsWith('/review')&&r.request().method()==='POST')
  await action.click();const response=await pending;assert.equal(response.status(),200)
  const rec=await response.json();assert.match(rec.receipt,/^[a-f0-9]{64}$/)
  if(savedReceipt){assert.equal(rec.receipt,savedReceipt);assert.equal(rec.replayed,true)}
  else {savedReceipt=rec.receipt;assert.equal(rec.replayed,false)}
  await p.waitForFunction(()=>document.getElementById('review-result').textContent.includes('未发放'))
  await p.evaluate(t=>sessionStorage.setItem('qa-monthly-pilot',t),t6)
  await p.getByRole('button',{name:'重新读取'}).click();await get('北京时间 2026-12 · G6')
  assert.match(await p.locator('#review-warning').innerText(),/拟发超预算.*未发放/)
  assert(await action.isHidden());assert.equal(await p.locator('#ranks li').count(),1)
  await p.evaluate(t=>sessionStorage.setItem('qa-monthly-pilot',t),t7)
  await p.getByRole('button',{name:'重新读取'}).click();await get('北京时间 2026-12 · G7')

  monthly.setMonthly('grade-teacher','qa-G7','G7',false)
  const pre=appWrites.get(), src=fixed()
  await p.getByRole('button',{name:'重新读取'}).click();await get('年级授权已失效')
  assert.equal(await p.locator('#ranks li').count(),0)
  assert.equal(appWrites.get(),pre);assert.equal(fixed(),src)
  const old=t7;t7=monthly.setMonthly('grade-teacher','qa-G7','G7',true,true);await read(old,403)
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);await ctx.close()
 }
 clock=Date.parse('2027-02-02T04:00:00Z');await read(t6,404);
 clock=Date.parse('2027-01-02T04:00:00Z');
 practice.revoke('grade-teacher','qa-G7');await read(t7,403)
 now+=120;await read(t6,401)

 assert.equal(source.prepare('SELECT count(*) FROM qa_monthly_review_receipts').get()['count(*)'],1);
 assert.throws(()=>source.exec("UPDATE qa_monthly_review_receipts SET actor='other'"),/immutable/);
 assert.throws(()=>source.exec("DELETE FROM qa_monthly_review_receipts"),/immutable/);
 const reopened=new DatabaseSync(join(directory,'synthetic-monthly.sqlite'));
 try{
  const rebuilt=createMonthlyStudyPreview({database:reopened,clock:()=>Date.parse('2027-01-02T04:00:00Z')});
  assert.deepEqual(rebuilt.recordGradeReview({actor:'synthetic-other',grade:'G7',digest:plan.digest}),{id:savedReceipt,replayed:true});
  assert.equal(reopened.prepare('SELECT total_changes() n').get().n,0);
 }finally{reopened.close();}

 assert.equal(source.prepare('SELECT count(*) FROM qa_monthly_previews').get()['count(*)'],1)
 assert.equal(db.prepare('SELECT count(*) FROM game_points_records').pluck().get(),0)
 assert.equal(db.prepare('SELECT count(*) FROM pvp_rankings').pluck().get(),0)
 assert.equal(db.prepare('SELECT sum(total_points) FROM students').pluck().get(),0)
 console.log('PASS Windows grade-scoped teacher monthly 390/1280: explicit grade grant, course generation + grade revision, anonymous previous month, revoke clears; no awards')
})}finally{
 await browser.close();scorer.close();source.close();db.close()
 for(const file of readdirSync(directory))unlinkSync(join(directory,file));rmdirSync(directory)
}
