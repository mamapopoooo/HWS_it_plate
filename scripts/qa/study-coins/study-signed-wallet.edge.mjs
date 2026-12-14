import assert from 'node:assert/strict'
import {checkpoint} from './study-signed-wallet-cold.check.mjs'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import express from 'express'
import {DatabaseSync} from 'node:sqlite'
import walletFixture from './dual-wallet.check.cjs'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'
import {createPerfectReview} from './study-perfect-review.mjs'

assert.equal(process.platform,'win32')
const cold=checkpoint(process.argv.slice(2))
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),MOJING_STUDY_SESSION_QA:'1',MOJING_STUDY_WALLET_QA:'1'})
const {db,initDb}=await import('../../../server/db.js')
const {migrateV2}=await import('../../../server/game/migrate-v2.js')
const {migrateV3}=await import('../../../server/game/migrate-v3.js')
const {migrateRoster}=await import('../../../server/game/migrate-roster.js')
const {default:authRoutes}=await import('../../../server/routes/auth.js')
const {mountStudyPreview,previewPath}=await import('./study-signed-preview.mjs')
initDb();migrateV2();migrateV3();migrateRoster()
db.exec("INSERT INTO classes(id,name) VALUES('qa-coin-class','Synthetic coin classroom'),('qa-coin-closed','Synthetic closed classroom')")
const add=db.prepare('INSERT INTO students(id,class_id,name,student_no,grade) VALUES(?,?,?,?,7)')
const walletDb=new DatabaseSync(':memory:');walletFixture.setup(walletDb)
const coin=walletDb.prepare("INSERT INTO wallet VALUES (?,'coin',15),(?,'classroom',0)")
const legacy=()=>[
 ...['users','game_points_records','player_character_skins','simulated_realm','pvp_rankings','player_pets'].map(tbl=>walletDb.prepare('SELECT * FROM '+tbl+' ORDER BY 1').all()),
 db.prepare('SELECT user_id,amount FROM game_points_records ORDER BY 1,2').all(),
 db.prepare('SELECT user_id,points,tier FROM pvp_rankings ORDER BY 1').all(),
 db.prepare('SELECT id,total_points FROM students ORDER BY 1').all(),
 db.prepare('SELECT id,game_points FROM users WHERE role=\'student\' ORDER BY 1').all()
]
const moment=Date.parse('2026-12-13T10:00:00Z'), clock=()=>moment
const quizDb=new DatabaseSync(':memory:');
const quiz=createVersionedStudyFixture({clock,database:quizDb})
const grade='G7', version='v1'
const grants=new Map()
for(const [unit,factor] of [['demo-multiply',7],['demo-history',11]]){
 const draft=quiz.stageDraft({synthetic:true,groups:[{grade,unit,unitVersion:version,questions:
  Array.from({length:10},(_,i)=>({questionId:unit+'-'+i,version,type:'short',stem:(i+11)+' × '+factor+' = ?',answers:[String((i+11)*factor)]}))}]})
 assert(draft.ok,JSON.stringify(draft.issues))
 assert(quiz.simulateApproval({grade,unit,version,digest:draft.digest,expectedCurrent:null,checked:true}).ok)
 grants.set(unit,{grade,unit,version,digest:draft.digest,openingId:1})
}
const planPerfect=createPerfectReview({db:quizDb,clock,allowed:(_account,classId)=>classId==='qa-coin-class'})
const approvedByClass=new Map([['qa-coin-class',grants.get('demo-multiply')]])
const reviewByClass=new Map([['qa-coin-class',{...grants.get('demo-history'),reviewGrantId:1}]])
async function withApp(delta,fn){
 const app=express()
 app.use('/api/auth',express.json(),authRoutes)
  mountStudyPreview(app,{env:{...process.env,MOJING_STUDY_PERFECT_QA:cold?'0':'1',...delta},quiz,approvedByClass,reviewByClass,walletDb,walletClock:clock,
  perfectReview:(account,attempt,classId)=>planPerfect(account,attempt,classId)})
 const server=app.listen(0,'127.0.0.1')
 try{await once(server,'listening');return await fn('http://127.0.0.1:'+server.address().port)}
 finally{await new Promise(done=>server.close(done))}
}
const login=async(origin,studentNo,realName)=>{
 const r=await fetch(origin+'/api/auth/student/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({studentNo,realName})})
 assert.equal(r.status,200);return r.json()
}
for(const config of [{NODE_ENV:'production'},{MOJING_STUDY_SESSION_QA:'0'},{MOJING_STUDY_WALLET_QA:'0'}]){
 await withApp(config,async origin=>{
  for(const k of ['wallet','claim','test-purchase']){
    const isRead=k==='wallet'
    assert.equal((await fetch(origin+previewPath+'/'+k,{method:isRead?'GET':'POST',...(isRead?{}:{body:'{}'})})).status,404)
  }
 })
}
const pw=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
const browser=await pw.chromium.launch({channel:'msedge',args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
try{await withApp({},async origin=>{
 add.run('outside','qa-coin-closed','Synthetic Outside','99087199')
 const outside=await login(origin,'99087199','Synthetic Outside')
 assert.equal((await fetch(origin+previewPath+'/wallet',{headers:{Authorization:'Bearer '+outside.token}})).status,403)
 for(const width of (cold?[390]:[390,1280])){
  const name='Synthetic Coin '+width, number='990871'+width
  add.run('coin-'+width,'qa-coin-class',name,number)
  if(cold){
   db.prepare("INSERT INTO users(id,username,password_hash,role,is_guest,game_points) VALUES (?,?,'','student',0,0)")
     .run('qa-signed-coin-cold-account',number)
  }
  const actor=await login(origin,number,name)
  if(cold?.phase==='restore'){
   const backed=cold.data, account=actor.user.id
   assert.equal(account,backed.account)
   assert.deepEqual([...grants.values()].map(x=>[x.unit,x.version,x.openingId,x.digest]),backed.grants)
   for(const x of backed.wallet)walletDb.prepare('INSERT INTO wallet VALUES(?,?,?)').run(account,x.currency,x.balance)
   for(const x of backed.ledger)walletDb.prepare('INSERT INTO ledger(account,kind,currency,event_id,delta,period,receipt) VALUES(?,?,?,?,?,?,?)')
     .run(account,x.kind,x.currency,x.event_id,x.delta,x.period,x.receipt)
   for(const x of backed.owns)walletDb.prepare('INSERT INTO owns VALUES(?,?)').run(account,x.sku)
   for(const x of backed.attempts)quizDb.prepare('INSERT INTO attempts(id,account,day,ordinal,unit,questions,answer_digest,result,abandoned_at) VALUES(?,?,?,?,?,?,?,?,?)')
     .run(x.id,account,x.day,x.ordinal,x.unit,x.questions,x.answer_digest,x.result,x.abandoned_at)
  }else coin.run(actor.user.id,actor.user.id)

  const original=legacy()
  const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'}), p=await context.newPage()
  const errors=[],outsideRequests=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){outsideRequests.push('foreign');return route.abort()}return route.continue()})
  const expect=async(id,text)=>p.waitForFunction(([id,text])=>document.getElementById(id)?.textContent.includes(text),[id,text])
  const react=async(path,fn)=>{
   const response=p.waitForResponse(r=>r.url().endsWith(path));await fn();const r=await response
   assert.equal(r.status(),200);return r.json()
  }
  const signin=async()=>{
   await p.locator('#student').fill(number);await p.locator('#name').fill(name)
   await react('/student/login',()=>p.locator('#login button').click())
   await p.locator('#qa-wallet').waitFor()
  }
  const action=async(unit,correct)=>{
   await p.locator('#units').selectOption(unit)
   const started=await react('/start',()=>p.locator('#start').click())
   assert.equal(started.questions.length,5);assert(!JSON.stringify(started).includes('accepted'))
   for(let i=0;i<5;i++){
    const match=/^(\d+) × (\d+)/u.exec(started.questions[i].prompt);assert(match)
    await p.locator('#questions input').nth(i).fill(i<correct?String(Number(match[1])*Number(match[2])):'wrong')
   }
   const done=await react('/submit',()=>p.locator('#quiz button').click())
   assert.equal(done.correct,correct);assert.equal(done.pass,correct>=3)
   assert.equal(done.coinEligible,correct>=3); if(correct!==5)assert.equal(done.perfectReview,undefined)
   return started
  }
  if(cold?.phase==='restore'){
   const backed=cold.data, receipt=JSON.parse(backed.ledger[0].receipt).receipt
   await p.goto(origin+previewPath+'/ui');await signin();await expect('wallet-balance','5')
   assert.equal(await p.locator('#wallet-buy').innerText(),'已购买测试丝带')
   const post=(url,body)=>fetch(origin+previewPath+url,{method:'POST',headers:{
    Authorization:'Bearer '+actor.token,'Content-Type':'application/json'},body:JSON.stringify(body)})
   const legacyAttempt=await post('/claim',{attemptId:backed.attempts[1].id})
   assert.equal(legacyAttempt.status,404) // do not invent or resurrect authorization for a prior attempt
   const duplicatePurchase=await post('/test-purchase',{sku:'demo-ribbon'})
   assert.equal(duplicatePurchase.status,200)
   const purchase=await duplicatePurchase.json()
   assert.equal(purchase.replayed,true);assert.equal(purchase.receipt,JSON.parse(backed.ledger[1].receipt).receipt)
   const next=await action('demo-history',3);assert.equal(next.attemptNumber,4)
   const duplicate=await react('/claim',()=>p.locator('#wallet-claim').click())
   assert.equal(duplicate.receipt,receipt);assert.equal(duplicate.replayed,true);assert.equal(duplicate.credited,0)
   await expect('wallet-balance','5')
   assert.equal(walletDb.prepare('SELECT count(*) FROM ledger WHERE account=?').get(actor.user.id)['count(*)'],2)
   assert.deepEqual(legacy(),original);assert.deepEqual(errors,[]);assert.deepEqual(outsideRequests,[])
   await context.close()
   console.log('PASS restored signed wallet: both receipts replay exactly and inherited attempt count')
   continue
  }

  await p.goto(origin+previewPath+'/ui');await signin();await expect('wallet-balance','15')
  assert(await p.locator('#wallet-buy').isDisabled())
  const failed=(await action('demo-multiply',2)).attemptId;assert(await p.locator('#wallet-claim').isHidden())
  const requestClaim=(token,body)=>fetch(origin+previewPath+'/claim',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal((await requestClaim(actor.token,{attemptId:failed})).status,409)
  assert.equal((await requestClaim(actor.token,{attemptId:failed,amount:99})).status,400)
  assert.equal((await requestClaim(outside.token,{attemptId:failed})).status,403)
  const first=(await action('demo-multiply',3)).attemptId
  assert.notEqual(first,failed)
  await p.locator('#wallet-daily-rule').filter({hasText:'当天有效题组答对至少 60%，每天最多领取一次学币。'}).waitFor({state:'visible'})
  assert(await p.locator('#wallet-claim').isVisible())
  const granted=await react('/claim',()=>p.locator('#wallet-claim').click())
  assert.equal(granted.credited,10);assert.equal(granted.replayed,false);assert.match(granted.receipt,/^[a-f\d-]{36}$/)
  await expect('wallet-balance','25');await expect('wallet-message',granted.receipt)
  await action('demo-history',4)
  const duplicate=await react('/claim',()=>p.locator('#wallet-claim').click())
  assert.equal(duplicate.replayed,true);assert.equal(duplicate.credited,0);assert.equal(duplicate.receipt,granted.receipt);await expect('wallet-balance','25')
  await expect('wallet-message','本日已领取，同一收据：'+granted.receipt)
  await p.locator('#wallet-daily-rule').waitFor({state:'visible'})
  if(!cold){
   const perfect=await action('demo-history',5);assert.equal(perfect.attemptNumber,4)
   await p.getByText(/满分额外积分已列为待审，本次未发分/).waitFor()
   const sameAward=await react('/claim',()=>p.locator('#wallet-claim').click())
   assert.equal(sameAward.receipt,granted.receipt);assert.equal(sameAward.credited,0)
   assert.equal(quizDb.prepare('SELECT class_id FROM qa_perfect_review WHERE account=?').get(actor.user.id).class_id,'qa-coin-class')
  }
  await react('/test-purchase',()=>p.locator('#wallet-buy').click());await expect('wallet-balance','5')
  await p.reload();await signin();await expect('wallet-balance','5')
  assert.equal(await p.locator('#wallet-buy').innerText(),'已购买测试丝带')
  const rows=walletDb.prepare('SELECT kind,currency,delta FROM ledger WHERE account=? ORDER BY kind').all(actor.user.id)
  assert.deepEqual(rows.map(r=>[r.kind,r.currency,r.delta]),[['daily','coin',10],['purchase','coin',-20]])
  assert.equal(walletDb.prepare("SELECT balance FROM wallet WHERE account=? AND currency='classroom'").get(actor.user.id).balance,0)
  assert.deepEqual(legacy(),original)
  assert.deepEqual(errors,[]);assert.deepEqual(outsideRequests,[])
  if(cold?.phase==='source'){
   const account=actor.user.id
   const rows=(db,table,by)=>db.prepare('SELECT * FROM '+table+' WHERE account=? ORDER BY '+by).all(account)
   cold.save({account,grants:[...grants.values()].map(x=>[x.unit,x.version,x.openingId,x.digest]),
    wallet:rows(walletDb,'wallet','currency'),ledger:rows(walletDb,'ledger','kind'),owns:rows(walletDb,'owns','sku'),
    attempts:rows(quizDb,'attempts','ordinal')})
  }

  await context.close()
 }
})}finally{await browser.close();quiz.close();quizDb.close();walletDb.close();db.close()}
console.log('PASS Windows signed Edge 390/1280: current/review, scoring, one daily receipt, test-only coin purchase, reload with remainder, isolated ledgers')
