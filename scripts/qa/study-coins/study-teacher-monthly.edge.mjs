import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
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
 MOJING_STUDY_SESSION_QA:'1',MOJING_STUDY_TEACHER_QA:'1',MOJING_STUDY_MONTHLY_QA:'1'})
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
for(const [account,label,grade] of [['private-example-six','Demo-06','G6'],['private-example-seven','Demo-11','G7'],
 ['private-example-other','Demo-12','G7']]){
 source.prepare('INSERT INTO qa_monthly_cohorts VALUES (?,?,?,?)').run('2026-12',account,label,'Demo-'+grade)
 for(let i=1;i<=3;i++){
  clock=Date.parse('2026-12-0'+i+'T04:00:00Z')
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
 const monthly=mountStudyTeacherMonthly(app,{env,practiceEnabled:!!practice,pilot:monthlyPilot,viewPrevious:frozen.viewPrevious})
 const srv=app.listen(0,'127.0.0.1')
 try{await once(srv,'listening');return await fn('http://127.0.0.1:'+srv.address().port,{practice,monthly})}
 finally{await new Promise(done=>srv.close(done))}
}
for(const off of [{NODE_ENV:'production'},{MOJING_STUDY_MONTHLY_QA:'0'},{MOJING_STUDY_TEACHER_QA:'0'},{MOJING_STUDY_SESSION_QA:'0'}]){
 await withApp(off,async(origin,{monthly})=>{
  assert.equal(monthly,null);assert.equal((await fetch(origin+monthlyPath)).status,404);assert.equal((await fetch(origin+monthlyPage)).status,404)
 })
}
const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
try {await withApp({},async (origin,{practice,monthly})=>{
 const teach=db.prepare('INSERT INTO qa_study_teacher_grants VALUES (?,?,?,NULL)')
 teach.run('grade-teacher','qa-G7','G7');teach.run('ordinary-teacher','qa-G7','G7');teach.run('grade-six-teacher','qa-G6','G6')
 const practice7=practice.renew('grade-teacher','qa-G7')
 const sameGradePractice=practice.renew('ordinary-teacher','qa-G7')
 practice.renew('grade-six-teacher','qa-G6')
 let t7=monthly.setMonthly('grade-teacher','qa-G7','G7',true)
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
  return {month:'2026-12',grade,budget:g.budget,rows:g.rows,canGrant:false}
 }
 await read(null,401);await read(practice7,401);await read(sameGradePractice,401);
 const onlyClass=await fetch(origin+previewPath+'/teacher-class-status',{headers:{Authorization:'StudyPilot '+sameGradePractice}});
 assert.equal(onlyClass.status,200);assert.equal((await onlyClass.json()).classes.length,1);
 await read(t7,200,group('G7'));await read(t6,200,group('G6'));await read(t7,400,null,monthlyPath+'?grade=G6');
 assert.equal((await fetch(origin+monthlyPath,{method:'POST',headers:{Authorization:'StudyPilot '+t7}})).status,404)
 assert.equal((await fetch(origin+monthlyPath+'/grant',{method:'POST'})).status,404)
 for(const width of [390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:840},serviceWorkers:'block'})
  const p=await ctx.newPage(),errors=[],external=[]
  p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push('foreign'),r.abort()))
  const get=async phrase=>p.waitForFunction(text=>document.getElementById('summary').textContent.includes(text),phrase)
  await p.goto(origin+monthlyPage);await get('年级授权已失效')
  await p.evaluate(t=>sessionStorage.setItem('qa-monthly-pilot',t),t7)
  await p.getByRole('button',{name:'重新读取'}).click();await get('北京时间 2026-12 · G7 · 拟发总计 '+group('G7').budget)
  assert.equal(await p.locator('#ranks li').count(),2)
  assert.doesNotMatch(await p.locator('body').innerText(),/Demo-06|private-example|990869999|ROSTER MARKER/)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  monthly.setMonthly('grade-teacher','qa-G7','G7',false)
  const pre=appWrites.get(), src=fixed()
  await p.getByRole('button',{name:'重新读取'}).click();await get('年级授权已失效')
  assert.equal(await p.locator('#ranks li').count(),0)
  assert.equal(appWrites.get(),pre);assert.equal(fixed(),src)
  const old=t7;t7=monthly.setMonthly('grade-teacher','qa-G7','G7',true);await read(old,403)
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);await ctx.close()
 }
 clock=Date.parse('2027-02-02T04:00:00Z');await read(t6,404);
 clock=Date.parse('2027-01-02T04:00:00Z');
 practice.revoke('grade-teacher','qa-G7');await read(t7,403)
 now+=120;await read(t6,401)
 assert.equal(source.prepare('SELECT count(*) FROM qa_monthly_previews').get()['count(*)'],1)
 assert.equal(db.prepare('SELECT count(*) FROM game_points_records').pluck().get(),0)
 assert.equal(db.prepare('SELECT count(*) FROM pvp_rankings').pluck().get(),0)
 assert.equal(db.prepare('SELECT sum(total_points) FROM students').pluck().get(),0)
 console.log('PASS Windows grade-scoped teacher monthly 390/1280: explicit grade grant, course generation + grade revision, anonymous previous month, revoke clears; no awards')
})}finally{
 await browser.close();scorer.close();source.close();db.close()
 for(const file of readdirSync(directory))unlinkSync(join(directory,file));rmdirSync(directory)
}
