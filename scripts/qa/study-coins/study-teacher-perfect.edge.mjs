import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import express from 'express'
import {createPerfectReview,createPerfectTotals} from './study-perfect-review.mjs'
import {createStudyPilotFixture} from './study-pilot-credential.mjs'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'

assert.equal(process.platform,'win32')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),MOJING_STUDY_SESSION_QA:'1',
 MOJING_STUDY_TEACHER_QA:'1',MOJING_STUDY_PERFECT_TEACHER_QA:'1'})
const {db,initDb}=await import('../../../server/db.js')
const {migrateV2}=await import('../../../server/game/migrate-v2.js')
const {migrateV3}=await import('../../../server/game/migrate-v3.js')
const {migrateRoster}=await import('../../../server/game/migrate-roster.js')
const {previewPath}=await import('./study-signed-preview.mjs')
const {mountStudyTeacherOpening}=await import('./study-teacher-opening.mjs')
initDb();migrateV2();migrateV3();migrateRoster()
db.exec("INSERT INTO classes(id,name) VALUES('qa-A','虚构甲班'),('qa-B','虚构乙班'); CREATE TABLE mock_ledgers(kind TEXT PRIMARY KEY, amount INTEGER); INSERT INTO mock_ledgers VALUES('classroom',12),('study-coin',25),('rank',2200)")
const addUser=db.prepare('INSERT INTO users(id,username,password_hash,role,class_id_ref,grade) VALUES(?,?,?,?,?,7)')
addUser.run('teacher-A','teacher-A','qa-fixture-disabled-password','teacher','qa-A')
addUser.run('teacher-B','teacher-B','qa-fixture-disabled-password','teacher','qa-B')
const quizDb=new DatabaseSync(':memory:')
let dayTime=Date.parse('2027-01-03T15:00:00Z'), epoch=1800000000
const clock=()=>dayTime, grade='G7', version='v1', quiz=createVersionedStudyFixture({clock,database:quizDb})
const assigned=new Map([['fake-a','qa-A'],['fake-b','qa-B'],['fake-c','qa-B']])
const plan=createPerfectReview({db:quizDb,clock,allowed:(account,classId)=>assigned.get(account)===classId})
const totals=createPerfectTotals({db:quizDb,clock})
for(const unit of ['demo-multiply','demo-history']){
 const draft=quiz.stageDraft({synthetic:true,groups:[{grade,unit,unitVersion:version,questions:Array.from({length:10},(_,i)=>({
  questionId:unit+'-qa-'+i,version,type:'short',stem:(i+1)+' 加倍',answers:[String((i+1)*2)],
 }))}]})
 assert.equal(draft.ok,true)
 assert(quiz.simulateApproval({grade,unit,version,digest:draft.digest,expectedCurrent:null,checked:true}).ok)
}
function submit(account,unit){
 const profile={account,grade,allowedUnits:[unit]}
 const a=quiz.start(profile,unit)
 const gradeResult=quiz.submit(profile,a.id,Object.fromEntries(a.questions.map(q=>[q.id,String(Number(/^\d+/.exec(q.prompt)[0])*2)])))
 assert.equal(gradeResult.correct,5)
 return a.id
}
const gradedA=submit('fake-a','demo-multiply')
assert.equal(plan('fake-a',gradedA,'qa-A').proposedPoints,1)
assert.equal(plan('fake-a',gradedA,'qa-A').replayed,true)
for(const account of ['fake-b','fake-c'])assert(plan(account,submit(account,'demo-multiply'),'qa-B'))
assigned.set('fake-a','qa-B')
assert.equal(plan('fake-a',submit('fake-a','demo-history'),'qa-B'),null)
assert.equal(plan('fake-a',gradedA,'qa-B'),null)
const pilot=createStudyPilotFixture(()=>epoch,'class-perfect')
const classStatus=createStudyPilotFixture(()=>epoch)
const api=previewPath+'/teacher-perfect-review'
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>本班满分待审</title><main><h1>本班满分待审</h1><p id="summary" role="status"></p><button>刷新汇总</button></main><script>const summary=document.querySelector("#summary");async function read(){summary.textContent="读取中";try{const t=sessionStorage.getItem("qa-pilot");const r=await fetch('+JSON.stringify(api)+',{headers:t?{Authorization:"StudyPilot "+t}:{}});if(!r.ok)throw Error();const d=await r.json();summary.textContent=d.label+" · "+d.week+" · "+d.pendingCount+" 人待审 · 建议 "+d.proposedPoints+" 分（未发放）";}catch{summary.textContent="本班待审暂不可见";}}document.querySelector("button").onclick=read;read();</script>'
const settings={...process.env}
async function service(delta,fn){
 const app=express()
 const mount=mountStudyTeacherOpening(app,{env:{...settings,...delta},quiz,readOnly:true,pilot,perfectTotals:totals})
 if(mount)app.get('/qa/perfect',(_q,res)=>res.type('html').set('Cache-Control','no-store').send(html))
 const srv=app.listen(0,'127.0.0.1')
 try{await once(srv,'listening');await fn('http://127.0.0.1:'+srv.address().port,mount)}
 finally{await new Promise(done=>srv.close(done))}
}
const request=(origin,t,url=api)=>fetch(origin+url,{headers:t?{Authorization:'StudyPilot '+t}:{}})
for(const cfg of [{NODE_ENV:'production'},{MOJING_STUDY_PERFECT_TEACHER_QA:'0'},{MOJING_STUDY_TEACHER_QA:'0'}]){
 await service(cfg,async(origin,mount)=>{assert.equal(mount,null);assert.equal((await request(origin)).status,404)})
}
const req=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=req('playwright-core')
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
try{await service({},async(origin,mount)=>{
 const grant=db.prepare('INSERT INTO qa_study_teacher_grants VALUES (?,?,?,NULL)')
 grant.run('teacher-A','qa-A','G7');grant.run('teacher-B','qa-B','G7')
 let a=mount.renew('teacher-A','qa-A')
 const b=mount.renew('teacher-B','qa-B')
 const other=classStatus.issue('teacher-A','qa-A',1)
 assert.equal((await request(origin,other)).status,401)
 assert.equal((await request(origin,a,api+'?classId=qa-B')).status,400)
 assert.equal((await fetch(origin+api,{method:'POST'})).status,404)
 const writes=()=>[db.prepare('SELECT total_changes()').pluck().get(),quizDb.prepare('SELECT total_changes() AS n').get().n]
 const before=writes()
 for(let i=0;i<3;i++){
  const checks=[[a,'虚构甲班',1],[b,'虚构乙班',2]]
  for(const [token,label,n] of checks){
   const r=await request(origin,token);assert.equal(r.status,200)
   assert.equal(r.headers.get('cache-control'),'private, no-store')
   assert.deepEqual(await r.json(),{ok:true,label,week:'2026-W53',pendingCount:n,proposedPoints:n,rewardsEnabled:false})
  }
 }
 assert.deepEqual(writes(),before)
 for(const width of [390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'}),page=await ctx.newPage()
  try{
   await page.goto(origin+'/qa/perfect')
   await page.evaluate(t=>sessionStorage.setItem('qa-pilot',t),a)
   await page.getByRole('button',{name:'刷新汇总'}).click()
   await page.getByText(/虚构甲班.*1 人待审.*未发放/).waitFor()
   assert.doesNotMatch(await page.locator('main').innerText(),/虚构乙班|fake-a|demo-multiply/)
   const old=a
   mount.revoke('teacher-A','qa-A')
   await page.getByRole('button',{name:'刷新汇总'}).click()
   await page.getByText('本班待审暂不可见',{exact:true}).waitFor()
   assert.equal(await page.getByText(/1 人待审/).count(),0)
   a=mount.renew('teacher-A','qa-A')
   assert.equal((await request(origin,old)).status,403)
  }finally{await ctx.close()}
 }
 dayTime=Date.parse('2027-01-03T16:01:00Z')
 assert.deepEqual(await request(origin,a).then(r=>r.json()),{ok:true,label:'虚构甲班',week:'2027-W01',pendingCount:0,proposedPoints:0,rewardsEnabled:false})
 epoch+=120; assert.equal((await request(origin,a)).status,401)
 assert.deepEqual(db.prepare('SELECT kind,amount FROM mock_ledgers ORDER BY kind').all(),
  [{kind:'classroom',amount:12},{kind:'rank',amount:2200},{kind:'study-coin',amount:25}])
 console.log('PASS Windows Edge 390/1280: scoped perfect review aggregates; transfer keeps original class, revoked/expired denied, no writes to mock classroom/coin/Rank')
})}finally{await browser.close();quiz.close();quizDb.close();db.close()}
