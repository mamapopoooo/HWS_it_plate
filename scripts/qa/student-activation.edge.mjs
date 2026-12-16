import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import express from 'express'
import Sqlite from 'better-sqlite3'
import { openStudentActivation } from '../../candidates/student-login/activation.mjs'

assert.equal(process.platform,'win32')
const require=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))
const { chromium }=require('playwright-core')
const db=new Sqlite(':memory:')
const app=express()
const html=await readFile(new URL('../../candidates/student-login/preview.html',import.meta.url),'utf8')
db.exec(`CREATE TABLE classes(id TEXT PRIMARY KEY);
CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,role TEXT,is_guest INTEGER,class_id_ref TEXT);
CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT);
INSERT INTO classes VALUES ('fixture');
INSERT INTO users VALUES ('fake-a','00901','student',0,'fixture'),('fake-b','00902','student',0,'fixture');
INSERT INTO students VALUES ('00901','fixture','甲虚构','FictionA'),('00902','fixture','乙虚构','FictionB');`)
const auth=openStudentActivation(db,{enabled:true})
const {issued}=auth.prepare(['00901','00902'],{preview:false})
app.use(express.json({limit:'2kb'}))
app.use((_req,res,next)=>{res.set('Cache-Control','no-store');next()})
app.get('/',(_req,res)=>res.type('html').send(html))
const reply=(result,res)=>{
 const {status,userId,...body}=result
 res.status(status).json(body)
}
app.post('/student/login',(req,res)=>reply(auth.signIn(req.body?.studentNo,req.body?.proof),res))
app.post('/student/activate',(req,res)=>reply(auth.change(req.body?.activation,req.body?.password,req.body?.nickname),res))
app.get('/leaderboard',(_req,res)=>res.json(['fake-a','fake-b'].map(auth.publicName).filter(Boolean)))
const server=app.listen(0,'127.0.0.1');await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
 for(const [i,width] of [390,1366].entries()){
  const ctx=await browser.newContext({viewport:{width,height:850}})
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const page=await ctx.newPage(), errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin)
  await page.getByLabel('学号',{exact:true}).fill(issued[i].studentNo)
  await page.getByLabel('密码或启用码').fill(issued[i].code)
  await page.getByRole('button',{name:'登录',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByText('首次登录：设置密码和昵称').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await modal.isVisible(),true)
  assert.equal(await page.getByText(/登录成功/).isVisible(),false)
  await modal.getByLabel('新密码',{exact:true}).fill('Mountain-test-42'+i)
  await modal.getByLabel('确认新密码').fill('Mountain-test-41'+i)
  await modal.getByLabel('排行榜昵称').fill(i?'青溪_2':'墨云_1')
  await modal.getByRole('button',{name:'保存并登录'}).click()
  await modal.getByText('两次输入的密码不一致。').waitFor()
  await modal.getByLabel('确认新密码').fill('Mountain-test-42'+i)
  await modal.getByRole('button',{name:'保存并登录'}).click()
  await page.getByText('登录成功 · 排行榜昵称：'+(i?'青溪_2':'墨云_1')).waitFor()
  assert.equal(await modal.isVisible(),false)
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0])
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true)
  assert.deepEqual(errors,[])
  await ctx.close()
 }
 const data=await (await fetch(origin+'/leaderboard')).json()
 assert.deepEqual(data,[{nickname:'墨云_1'},{nickname:'青溪_2'}])
 console.log('PASS Windows Edge 390/1366: automatic modal, Escape blocked, mismatch rejected, nickname only, no storage')
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close()}
