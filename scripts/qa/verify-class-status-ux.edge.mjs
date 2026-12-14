// Windows synthetic-only UX seam. No production mount, migrations, or writable delegation route.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import express from 'express'
import {schema,openClassStatusGrants} from '../../server/utils/class-status-grants.mjs'

assert.equal(process.platform,'win32')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex')})
const {db,initDb}=await import('../../server/db.js')
const {ensureUserColumns}=await import('../../server/utils/userSchema.js')
const {default:auth}=await import('../../server/routes/auth.js')
const {privateSchoolMiddleware}=await import('../../server/middleware/auth.js')
const {hashPassword}=await import('../../server/utils/password.js')
initDb();ensureUserColumns();db.exec(schema)
const fakePassword='Test-only-password!'
const add=db.prepare('INSERT INTO users(id,username,password_hash,role,is_guest) VALUES(?,?,?,?,0)')
for(const [user,role] of [['qa-admin','admin'],['qa-teacher','teacher'],['qa-peer','teacher']])add.run(user,user,hashPassword(fakePassword),role)
db.exec("INSERT INTO classes(id,name) VALUES('qa-class','Sample class A'),('qa-other','Different classroom'); INSERT INTO school_confirmed_classes VALUES('qa-class','qa-admin',1,NULL)")
const grants=openClassStatusGrants(db,{readStatus:id=>id==='qa-class'?'open':'closed'})
const path='/qa/class-status', status=path+'/read'
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Class status: synthetic read only</title>
<main><h1>Class status: synthetic read only</h1><button id="refresh">Refresh</button><p id="status" role="status"></p><ul id="classes"></ul></main>
<script>
const list=document.getElementById('classes'), note=document.getElementById('status')
let generation=0;
async function refresh(){
 const seen=++generation
 list.replaceChildren();note.textContent='Reading'
 try{
  const token=sessionStorage.getItem('synthetic-qa-token')
  const response=await fetch('${status}',{cache:'no-store',headers:token?{Authorization:'Bearer '+token}:{}})
  if(response.status===401||response.status===403){if(seen===generation)note.textContent='当前没有获准查看的班级';return}
  if(!response.ok)throw Error()
  const {classes}=await response.json()
  if(seen!==generation)return
  for(const row of classes){const li=document.createElement('li');li.textContent=row.label+' / '+row.state;list.append(li)}
  note.textContent=classes.length?'仅显示已获准查看的班级':'当前没有获准查看的班级'
 }catch{if(seen===generation)note.textContent='网络暂不可用，暂时无法确认访问状态。请稍后重试'}
}
document.getElementById('refresh').onclick=refresh;
refresh()
</script></html>`
async function host(enabled=false){
 const app=express()
 if(enabled&&process.env.NODE_ENV==='development'&&process.env.PET_GARDEN_DB===':memory:'&&db.prepare('PRAGMA database_list').all().every(x=>!x.file)){
  app.use('/qa/auth',(req,res,next)=>req.method==='POST'&&req.path==='/login'?next():res.sendStatus(404),express.json(),auth)
  app.get(path,(_req,res)=>{
   res.set('Cache-Control','private, no-store')
   res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'")
   res.type('html').send(html)
  })
  app.get(status,privateSchoolMiddleware,(req,res)=>res.json({classes:grants.read(req.userId)}))
 }
 const server=app.listen(0,'127.0.0.1');await once(server,'listening')
 return {origin:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(done=>server.close(done))}
}
const off=await host()
try{assert.equal((await fetch(off.origin+path)).status,404);assert.equal((await fetch(off.origin+status)).status,404)}
finally{await off.close()}
const app=await host(true)
const pw=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
let browser
try{
 const login=async username=>{
  const res=await fetch(app.origin+'/qa/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({username,password:fakePassword})})
  assert.equal(res.status,200)
  return res.json()
 }
 const admin=await login('qa-admin'), teacher=await login('qa-teacher'),peer=await login('qa-peer')
 assert.equal(admin.user.role,'admin');assert.equal(teacher.user.role,'teacher')
 const read=token=>fetch(app.origin+status,{headers:{Authorization:'Bearer '+token}})
 assert.deepEqual(await (await read(admin.token)).json(),{classes:[]})
 assert.deepEqual(await (await read(peer.token)).json(),{classes:[]})
 assert.equal(grants.grant(admin.user.id,teacher.user.id,'qa-class',0).generation,1)
 const current=await read(teacher.token)
 assert.equal(current.headers.get('cache-control'),'private, no-store')
 assert.deepEqual(await current.json(),{classes:[{label:'Sample class A',state:'open'}]})
 browser=await pw.chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
 let generation=1
 const role=db.prepare("UPDATE users SET role=? WHERE id='qa-teacher'")
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:810},serviceWorkers:'block'})
  try{
   const page=await context.newPage(),errors=[],outside=[]
   await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===app.origin)return r.continue()
    outside.push(r.request().url());return r.abort()
   })
   page.on('pageerror',e=>errors.push(e.message))
   await context.addInitScript(t=>sessionStorage.setItem('synthetic-qa-token',t),teacher.token)
   await page.goto(app.origin+path)
   await page.getByText('Sample class A / open').waitFor()
   assert.equal(await page.locator('#classes li').count(),1)
   if(width===1280){
    await context.setOffline(true)
    await page.locator('#refresh').press('Enter')
    await page.getByText('网络暂不可用，暂时无法确认访问状态。请稍后重试').waitFor()
    assert.equal(await page.locator('#classes li').count(),0)
    await context.setOffline(false)
    await page.locator('#refresh').press('Enter')
    await page.getByText('Sample class A / open').waitFor()
    const revoked=grants.revoke(admin.user.id,teacher.user.id,'qa-class',generation)
    assert.equal(revoked.changed,true);generation=revoked.generation
   }else{
    role.run('student')
   }
   await page.locator('#refresh').press('Enter')
   await page.getByText('当前没有获准查看的班级').waitFor()
   assert.equal(await page.locator('#classes li').count(),0)
   if(width===1280){
    const again=grants.grant(admin.user.id,teacher.user.id,'qa-class',generation)
    assert.equal(again.changed,true);generation=again.generation
   }else{
    role.run('teacher')
    await page.reload();await page.getByText('当前没有获准查看的班级').waitFor()
    assert.equal(await page.locator('#classes li').count(),0)
   }
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  }finally{await context.close()}
 }
 console.log('PASS Windows Edge 1280/390: ordinary signed login, explicit core grant, read-only minimum DTO, revoke and departure clear, default off')
}finally{await browser?.close();await app.close();db.close()}
