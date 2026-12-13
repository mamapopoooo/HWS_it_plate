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
 const enter=async p=>{
  await p.getByRole('button',{name:'灵宠',exact:true}).click()
  await p.waitForURL('**/student/pets')
 }
 for(const [key,width] of [['QA-WIDE',1280],['QA-NARROW',390]]){
   mode='normal'
   const t=await signIn(key,width),p=t.page
   await p.getByText('还没有自己的灵宠',{exact:true}).waitFor()
   mode=baseline?'normal':'hold';release=undefined
   await enter(p)
   if(baseline){
    await p.getByText('暂无宠物，去求签获取吧',{exact:true}).waitFor()
    assert.equal(await p.locator('.power-value').innerText(),'0')
   }else{
    await p.getByText('正在读取我的灵宠…',{exact:true}).waitFor()
    assert.equal(await p.locator('.pet-card,.power-summary').count(),0)
    assert.equal(await p.getByRole('link',{name:'查看阵容准备'}).count(),0)
    for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,20))
    assert.ok(release);release()
    await p.getByText('还没有自己的灵宠。图鉴中可以查看灵宠资料，不代表已拥有。',{exact:true}).waitFor()
    assert.equal(await p.locator('.pet-card,.power-summary').count(),0)
    assert.equal(await p.locator('.v3-pets a[href*="gacha"]').count(),0)
    const catalog=p.getByRole('link',{name:'查看灵宠图鉴',exact:true})
    assert.equal(await catalog.getAttribute('href'),'/pet-garden/collection')
    await p.getByRole('link',{name:'查看阵容准备',exact:true}).click()
    await p.waitForURL('**/student/battle')
    assert.ok(await p.getByRole('button',{name:'正式对战尚未开放',exact:true}).isDisabled())
   }
   await t.done()
   console.log(width+'px real login and actual lobby dock: '+(baseline?'misleading no-pets/gacha and power=0 reproduced':'loading then confirmed empty, no false cards/power/purchase; real links'))
 }
 if(!baseline){
  const t=await signIn('QA-OUTAGE',390),p=t.page
  await p.getByText('还没有自己的灵宠',{exact:true}).waitFor()
  mode='error';await enter(p)
  await p.getByText('暂时无法读取灵宠持有情况。',{exact:true}).waitFor()
  assert.equal(await p.locator('.pet-card,.power-summary').count(),0)
  assert.equal(await p.getByRole('link',{name:'查看阵容准备'}).count(),0)
  mode='normal';await p.getByRole('button',{name:'重试',exact:true}).click()
  await p.getByText('还没有自己的灵宠。图鉴中可以查看灵宠资料，不代表已拥有。',{exact:true}).waitFor()
  assert.equal(await p.getByText('暂时无法读取灵宠持有情况。',{exact:true}).count(),0)
  await t.done()
  const old=await signIn('QA-REPEAT',1280),op=old.page
  await enter(op);const card=op.locator('.pet-card')
  await card.waitFor()
  assert.match(await card.innerText(),/陆吾/)
  assert.match(await card.innerText(),/Lv.5/)
  await card.getByRole('button',{name:/觉醒/}).waitFor()
  assert.equal(await op.locator('.power-summary').count(),0)
  const tiers=op.locator('.filter-bar button')
  await tiers.nth(await tiers.count()-1).click()
  await op.getByText('这一品阶暂无已持有灵宠。',{exact:true}).waitFor()
  await op.getByRole('button',{name:'清除筛选',exact:true}).click()
  await card.waitFor()
  await card.locator('.pet-name').click()
  await op.getByText('已选阵容战力',{exact:true}).waitFor()
  await card.locator('.pet-name').click()
  assert.equal(await op.locator('.power-summary').count(),0)
  await old.done()
  console.log('503 retry succeeds; true returning pet and existing action preserved; filter reset and explicit selection power verified')
 }
 assert.deepEqual(snapshot(),before)
 assert.ok(db.prepare('SELECT username,game_points FROM users').all().every(r=>r.game_points===(r.username==='QA-REPEAT'?13:0)))
 console.log('Only expected signup/roster authentication writes; zero wallet, pet, gacha or battle writes, zero external requests')
}finally{await browser?.close();await new Promise(done=>http.close(done));db.close()}
