import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { join,resolve } from 'node:path'

assert.equal(process.platform,'win32')
const dist=resolve(process.argv[2]??'dist'), baseline=process.argv.includes('--baseline')
process.env.PET_GARDEN_DB=':memory:'
process.env.NODE_ENV='development'
process.env.PET_GARDEN_RANKED_PRACTICE='0'
const {db,initDb}=await import('../../server/db.js')
assert.ok(db.prepare('PRAGMA database_list').all().every(r=>!r.file))
initDb()
for(const [m,f] of [['migrate-v2','migrateV2'],['migrate-v3','migrateV3'],['migrate-roster','migrateRoster'],['import-seeds','importSeeds']]){
 (await import('../../server/game/'+m+'.js'))[f]()
}
;(await import('../../server/utils/userSchema.js')).ensureUserColumns()
const req=createRequire(import.meta.url), express=req('express')
const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
db.prepare('INSERT INTO classes(id,name) VALUES(?,?)').run('qa-lobby','QA class')
const users=['QA-WIDE','QA-NARROW','QA-REPEAT','QA-OUTAGE','QA-MISSING-ART']
for(const key of users)db.prepare('INSERT INTO students(id,student_no,name,grade,class_id) VALUES(?,?,?,7,?)').run('fixture-'+key,key,'Synthetic '+key,'qa-lobby')
db.prepare(`INSERT INTO users(id,username,password_hash,role,real_name,grade,class_id_ref,is_guest,game_points)
 VALUES ('qa-repeat-id','QA-REPEAT','','student','Synthetic QA-REPEAT',7,'qa-lobby',0,13)`).run()
db.prepare("INSERT INTO player_pets(id,user_id,template_id,nickname,level) VALUES('qa-real-owned','qa-repeat-id','pet_luwu','',5)").run()
db.prepare("INSERT INTO users(id,username,password_hash,role,real_name,grade,class_id_ref,is_guest,game_points) VALUES('qa-missing-art-id','QA-MISSING-ART','','student','Synthetic QA-MISSING-ART',7,'qa-lobby',0,0)").run()
db.prepare("INSERT INTO player_pets(id,user_id,template_id,nickname,level) VALUES('qa-owned-chiru','qa-missing-art-id','pet_chiru','',4)").run()
const snapshot=()=>['player_pets','game_points_records','gacha_records','battle_records'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all())
const before=snapshot()
let mode='normal', release
const app=express()
app.use(express.json())
app.use('/api/auth',(await import('../../server/routes/auth.js')).default)
app.use('/api/v2',(await import('../../server/routes/game-v2.js')).default)
app.get('/api/v3/pets/my',(_req,res,next)=>{
 if(mode==='error')return res.status(503).json({error:'Synthetic fault'})
 if(mode==='hold'){release=()=>{mode='normal';next()};return}
 next()
})
app.use('/api/v3',(await import('../../server/routes/game-v3.js')).default)
app.use('/pet-garden',express.static(dist))
app.get(/^\/pet-garden\//,(_req,res)=>res.sendFile(join(dist,'index.html')))
const http=app.listen(0,'127.0.0.1')
await once(http,'listening')
const origin='http://127.0.0.1:'+http.address().port
let browser
try{
 browser=await chromium.launch({channel:'msedge'})
 const signIn=async (key,width)=>{
  const ctx=await browser.newContext({viewport:{width,height:width===390?844:850},serviceWorkers:'block',reducedMotion:'reduce'})
  const page=await ctx.newPage(),external=[],writes=[],errors=[]
  const artRequests=[]
  page.on('request',r=>{const url=new URL(r.url());if(url.pathname.includes('/pets/'))artRequests.push(url.pathname)})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin!==origin&&!['data:','blob:','about:'].includes(u.protocol)){external.push(u.origin);return r.abort()}
   if(u.pathname.startsWith('/api/')&&r.request().method()!=='GET')writes.push([r.request().method(),u.pathname])
   return r.continue()
  })
  await page.goto(origin+'/pet-garden/login')
  await page.getByPlaceholder(/2026241/).fill(key)
  await page.getByLabel('姓名',{exact:true}).fill('Synthetic '+key)
  const res=page.waitForResponse(r=>r.url()===origin+'/api/auth/student/login'&&r.request().method()==='POST')
  await page.getByRole('button',{name:'进入课堂',exact:true}).click()
  assert.equal((await res).status(),200)
  await page.waitForURL('**/lobby')
  return {page,artRequests,done:async(legacyDuel=false)=>{
   assert.deepEqual(writes,[['POST','/api/auth/student/login'],...(legacyDuel?[['POST','/api/v2/battle/pvp/match']]:[])])
   assert.deepEqual(external,[]);assert.deepEqual(errors,[])
   await ctx.close()
  }}
 }
 const owned=key=>db.prepare('SELECT COUNT(*) AS n FROM player_pets p JOIN users u ON p.user_id=u.id WHERE u.username=?').get(key).n
 if(baseline){
  const t=await signIn('QA-WIDE',1280)
  await t.page.locator('.stage__pet').waitFor()
  assert.equal(owned('QA-WIDE'),0)
  await t.done()
  console.log('BASELINE real login with no owned pet yet lobby displays built-in demo pet')
 }else{
  for(const [key,width] of [['QA-WIDE',1280],['QA-NARROW',390]]){
   mode='hold';release=undefined
   const t=await signIn(key,width),p=t.page
   await p.getByText('正在读取我的灵宠…',{exact:true}).waitFor()
   assert.equal(await p.locator('.stage__pet').count(),0)
   assert.equal(await p.getByRole('link',{name:'先看图鉴',exact:true}).count(),0)
   const response=p.waitForResponse(r=>r.url()===origin+'/api/v3/pets/my')
   for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,20))
   assert.ok(release);release();assert.equal((await response).status(),200)
   await p.getByText('还没有自己的灵宠',{exact:true}).waitFor()
   assert.equal(await p.locator('.stage__pet').count(),0)
   await p.getByRole('link',{name:'先看图鉴',exact:true}).click()
   await p.waitForURL('**/collection')
   await p.getByRole('heading',{name:'灵宠图鉴'}).waitFor()
   assert.equal(await p.locator('.card__pic img').count(),0)
   await p.goBack();await p.waitForURL('**/lobby')
   await p.getByRole('link',{name:'查看阵容准备',exact:true}).click()
   await p.waitForURL('**/student/battle')
   const closed=p.getByRole('button',{name:'正式对战尚未开放',exact:true})
   await closed.waitFor();assert.ok(await closed.isDisabled())
   assert.equal(await p.getByRole('link',{name:/六宠同段/}).count(),0)
   assert.equal(owned(key),0);await t.done()
   console.log(width+'px real login → held GET loading → zero pets → working catalog and closed lineup route')
  }
  const old=await signIn('QA-REPEAT',1280)
  await old.page.locator('.stage__pet img').waitFor()
  assert.match(await old.page.locator('.stage__pet img').getAttribute('src'),/\/luwu\/form1\.webp/)
  await old.page.locator('.cta').getByRole('button',{name:'旧版练习',exact:true}).click()
  await old.page.waitForURL('**/duel')
  await old.page.locator('.duel').waitFor()
  assert.equal(await old.page.getByRole('link',{name:/六宠同段/}).count(),0)
  // The existing duel startup uses POST for a read-only lookup; verify game tables below.
  await old.done(true)
  const missing=await signIn('QA-MISSING-ART',390)
  const art=missing.page.locator('.stage__pet')
  await art.locator('.altar__placeholder').waitFor()
  assert.equal(await art.locator('img').count(),0)
  assert.match(await art.locator('.altar__placeholder').getAttribute('title'),/赤鱬/)
  await missing.page.getByText('Lv.4',{exact:false}).first().waitFor()
  assert.equal(owned('QA-MISSING-ART'),1)
  assert.ok(!missing.artRequests.some(url=>url.includes('/chiru/')))
  await missing.done()
  console.log('Actual owned pet without a released portrait: truthful name and level, glyph, no image request')
  mode='error'
  const fail=await signIn('QA-OUTAGE',390)
  await fail.page.getByText('暂时无法确认灵宠持有情况。',{exact:true}).waitFor()
  assert.equal(await fail.page.locator('.stage__pet').count(),0)
  assert.equal(await fail.page.getByRole('link',{name:'先看图鉴',exact:true}).count(),0)
  assert.ok(await fail.page.locator('.cta').getByRole('button',{name:/阵容/}).isDisabled())
  await fail.done()
  console.log('Returning owned art and old duel preserved; GET failure not reported as zero ownership')
 }
 assert.deepEqual(snapshot(),before)
 assert.ok(db.prepare('SELECT username,game_points FROM users').all().every(r=>r.game_points===(r.username==='QA-REPEAT'?13:0)))
 console.log('Only expected signup/roster authentication writes; zero wallet, pet, gacha or battle writes, zero external requests')
}finally{await browser?.close();await new Promise(done=>http.close(done));db.close()}
