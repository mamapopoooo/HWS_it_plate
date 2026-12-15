// Windows synthetic-only UX seam. No production mount, migrations, or writable delegation route.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import Database from 'better-sqlite3'
import {createStudyPilotFixture} from './study-coins/study-pilot-credential.mjs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import express from 'express'
import {schema,openClassStatusGrants} from '../../server/utils/class-status-grants.mjs'

assert.equal(process.platform,'win32')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
assert.notEqual(process.env.NODE_ENV,'production')
const db=new Database(':memory:')
db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,is_guest INT); CREATE TABLE classes(id TEXT PRIMARY KEY,name TEXT,user_id TEXT); INSERT INTO users VALUES('qa-admin','admin',0),('qa-teacher','teacher',0),('qa-peer','teacher',0); INSERT INTO classes VALUES('qa-class','Sample class A',NULL),('qa-other','Different classroom','qa-peer')")
db.exec(schema)
db.exec("INSERT INTO school_confirmed_classes VALUES('qa-class','qa-admin',1,NULL)")
const grants=openClassStatusGrants(db,{readStatus:()=> 'open'})
const pilot=createStudyPilotFixture(()=>1_000)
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
  const response=await fetch('${status}',{cache:'no-store',headers:token?{Authorization:'StudyPilot '+token}:{}})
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
 if(enabled){
  app.get(path,(_req,res)=>{
   res.set('Cache-Control','private, no-store')
   res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'")
   res.type('html').send(html)
  })

app.get(status,(req,res)=>{
   res.set('Cache-Control','private, no-store')
   const c=pilot.parse(req.headers.authorization)
   const classes=c?grants.read(c.sub,{classId:c.grant,generation:c.generation}):[]
   res.status(classes.length?200:403).json({classes})
  })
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

 const reader=t=>fetch(app.origin+status,{headers:{Authorization:'StudyPilot '+t}})
 assert.equal(grants.grant('qa-admin','qa-teacher','qa-class',0).generation,1)
 const original=pilot.issue('qa-teacher','qa-class',1)
 const current=await reader(original)
 assert.equal(current.headers.get('cache-control'),'private, no-store')
 assert.deepEqual(await current.json(),{classes:[{label:'Sample class A',state:'open'}]})
 assert.equal((await reader(pilot.issue('qa-peer','qa-other',1))).status,403)
 const writes=db.prepare('SELECT total_changes()').pluck()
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
   await context.addInitScript(t=>sessionStorage.setItem('synthetic-qa-token',t),pilot.issue('qa-teacher','qa-class',generation))
   const before=writes.get()
   await page.goto(app.origin+path)
   await page.getByText('Sample class A / open').waitFor()
   assert.equal(await page.locator('#classes li').count(),1)
   assert.equal(writes.get(),before)
   if(width===1280){
    const revoked=grants.revoke('qa-admin','qa-teacher','qa-class',generation)
    assert.equal(revoked.changed,true);generation=revoked.generation
   }else{
    role.run('student')
   }
   const afterChange=writes.get()
   await page.locator('#refresh').click()
   await page.getByText('当前没有获准查看的班级').waitFor()
   assert.equal(await page.locator('#classes li').count(),0)
   assert.equal(writes.get(),afterChange)
   if(width===1280){
    const again=grants.grant('qa-admin','qa-teacher','qa-class',generation)
    assert.equal(again.changed,true);generation=again.generation
    assert.equal((await reader(original)).status,403)
    await page.locator('#refresh').click()
    await page.getByText('当前没有获准查看的班级').waitFor()
    assert.equal(await page.locator('#classes li').count(),0)
   }else{
    role.run('teacher')
    await page.reload();await page.getByText('当前没有获准查看的班级').waitFor()
    assert.equal(await page.locator('#classes li').count(),0)
   }
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  }finally{await context.close()}
 }
 console.log('PASS Windows Edge 1280/390: scoped synthetic short ticket, current grant, no-store read, revoke and regrant separation, role departure clears, default off')
}finally{await browser?.close();await app.close();db.close()}
