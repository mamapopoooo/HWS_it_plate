import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { startFriendlyPvp } from './six-friendly-invites.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='production'
await assert.rejects(()=>startFriendlyPvp({enabled:true}),/disabled/)
process.env.NODE_ENV='development'
await assert.rejects(()=>startFriendlyPvp(),/disabled/)
const require=process.env.MOJING_PLAYWRIGHT_ROOT
 ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const browser=await chromium.launch({channel:'msedge'})
const people=['qa-left','qa-right','qa-outsider']
const cookies=['pvp_friendly=left-fixture','pvp_friendly=right-fixture','pvp_friendly=outsider-fixture']
const codes=['QA-LEFT-7A230F1','QA-RIGHT-4C29BD2']
const lookupAccount=raw=>people[cookies.indexOf(raw)]??null
// The host has only two approved private contact mappings. Outsider gets no roster/search.
const selfCode='QA-SELF-62D3513'
const lookupTarget=(actor,code)=>actor===people[0]&&code===selfCode?people[0]:
 actor===people[0]&&code===codes[1]?people[1]:
 actor===people[1]&&code===codes[0]?people[0]:null
try {
 for(const [width,height] of [[1280,800],[390,844]]){
  const folder=mkdtempSync(join(tmpdir(),'mojing-friendly-pvp-'))
  let now=Date.now()
  let service
  const contexts=[]
  try{
   service=await startFriendlyPvp({enabled:true,lookupAccount,lookupTarget,directory:folder,clock:()=>now})
   async function request(side,path,body){
    const res=await fetch(service.origin+path,{method:body===undefined?'GET':'POST',
     headers:{Cookie:cookies[side],...(body===undefined?{}:{'Content-Type':'application/json'})},
     ...(body===undefined?{}:{body:JSON.stringify(body)})})
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    return {status:res.status,body:await res.json()}
   }
   async function countAdmissions(){
    const db=new Sqlite(join(folder,'invites.sqlite'),{readonly:true,fileMustExist:true})
    try{return db.prepare('SELECT count(*) FROM friendly_admissions').pluck().get()}finally{db.close()}
   }
   async function noRoom(){
    assert.equal(await countAdmissions(),0)
    assert.deepEqual(readdirSync(folder).filter(name=>name.startsWith('room-')),[])
    for(const side of [0,1])assert.equal((await request(side,'/pvp/snapshot')).status,404)
   }
   const blocked=[],errors=[],traffic=[],pages=[]
   for(let side=0;side<2;side++){
    const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'})
    contexts.push(context)
    await context.addCookies([{name:'pvp_friendly',value:cookies[side].split('=')[1],url:service.origin,httpOnly:true,sameSite:'Strict'}])
    await context.route('**/*',route=>{
     if(new URL(route.request().url()).origin===service.origin)return route.continue()
     blocked.push(route.request().url());return route.abort()
    })
    const page=await context.newPage();pages.push(page)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>traffic.push(new URL(r.url()).pathname))
    await page.goto(service.origin+'/friendly')
    await page.getByText('暂无邀请',{exact:true}).waitFor()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
   }
   const [a,b]=pages
   async function invite(){
    await a.getByLabel('朋友私下分享的接收码').fill(codes[1])
    const reply=a.waitForResponse(x=>new URL(x.url()).pathname==='/friendly/invite')
    await a.getByRole('button',{name:'发送友谊邀请'}).click()
    const res=await reply;assert.equal(res.status(),201);return res.json()
   }
   assert.equal((await request(0,'/friendly/invite',{recipientCode:selfCode})).status,404)
   assert.equal((await request(2,'/friendly/invite',{recipientCode:codes[1]})).status,404)
   const reject=await invite()
   await b.getByText('我收到 · 待处理',{exact:true}).waitFor()
   assert.equal(await a.getByRole('button',{name:'接受邀请'}).count(),0)
   assert.equal((await request(0,'/friendly/accept',{inviteId:reject.inviteId})).status,404)
   assert.equal((await request(2,'/friendly/accept',{inviteId:reject.inviteId})).status,404)
   assert.deepEqual((await request(2,'/friendly/inbox')).body.invites,[])
   await b.getByRole('button',{name:'拒绝邀请'}).click()
   await a.getByText('我发出 · 已拒绝',{exact:true}).waitFor()
   assert.equal((await request(1,'/friendly/accept',{inviteId:reject.inviteId})).body.code,'INVITE_REJECTED')
   await noRoom()

   now+=1
   const expired=await invite()
   now=expired.expiresAt
   assert.equal((await request(1,'/friendly/accept',{inviteId:expired.inviteId})).status,410)
   await b.getByText('我收到 · 已过期',{exact:true}).waitFor()
   assert.equal(await b.getByRole('button',{name:'接受邀请'}).count(),0)
   await noRoom()

   now+=1
   const pending=await invite()
   assert.equal((await request(0,'/friendly/invite',{recipientCode:codes[1]})).body.inviteId,pending.inviteId)
   assert.equal((await request(1,'/friendly/invite',{recipientCode:codes[0]})).body.code,'INVITE_ALREADY_RECEIVED')
   let parallel
   await b.route('**/friendly/accept',async route=>{
    parallel=request(1,'/friendly/accept',{inviteId:pending.inviteId})
    await route.continue()
   },{times:1})
   await b.getByRole('button',{name:'接受邀请'}).click()
   await b.getByRole('link',{name:'进入当前友谊赛'}).waitFor()
   const concurrent=await parallel
   assert.equal(concurrent.status,200)
   assert.ok(concurrent.body.battleId)
   await a.getByRole('link',{name:'进入当前友谊赛'}).waitFor()
   assert.equal(await countAdmissions(),1)
   assert.equal(readdirSync(folder).filter(name=>/^room-.*\.sqlite$/.test(name)).length,1)
   assert.equal((await request(2,'/pvp/snapshot')).status,404)
   const [startA,startB]=await Promise.all([request(0,'/pvp/snapshot'),request(1,'/pvp/snapshot')])
   assert.equal(startA.body.battleId,concurrent.body.battleId);assert.equal(startB.body.battleId,concurrent.body.battleId)
   assert.deepEqual([startA.body.side,startB.body.side],['player','enemy'])
   assert.equal(startA.body.deadline,startB.body.deadline)
   assert.equal(startA.body.turnMs,30000)
   assert.ok(startA.body.deadline-startA.body.serverNow>26000)
   for(const start of [startA,startB])assert.deepEqual([start.body.mode,start.body.ranked,start.body.rewardEnabled],['friendly',false,false])
   await Promise.all(pages.map(p=>p.getByRole('link',{name:'进入当前友谊赛'}).click()))
   await Promise.all(pages.map(p=>p.getByText(/本机友谊赛.*不上分、无奖励/).waitFor()))

   let result
   for(let round=1;round<=12;round++){
    for(const page of pages){
     await page.getByText('第 '+round+' 回合',{exact:true}).waitFor()
     for(const slot of ['甲','乙','丙']){
      const skill=page.getByLabel('我方'+slot+'技能')
      if(!await skill.count())continue
      const saved=page.waitForResponse(x=>new URL(x.url()).pathname==='/pvp/draft')
      await skill.selectOption('hit')
      assert.equal((await saved).status(),200)
      await page.waitForFunction(()=>!document.querySelector('select').disabled)
     }
    }
    await a.getByRole('button',{name:'确认本轮'}).click()
    await b.getByText('我方未确认 · 对方已确认',{exact:true}).waitFor()
    await b.getByRole('button',{name:'确认本轮'}).click()
    await Promise.all(pages.map(p=>p.getByText(new RegExp('第 '+round+' 回合 · 双方确认 · 已结算一次')).waitFor()))
    const [left,right]=await Promise.all([request(0,'/pvp/snapshot'),request(1,'/pvp/snapshot')])
    assert.deepEqual(left.body.last,right.body.last)
    assert.equal(left.body.last.seq,round)
    if(left.body.outcome){
     result=left.body
     assert.equal(left.body.outcome,right.body.outcome)
     break
    }
   }
   assert.ok(result?.outcome)
   await Promise.all(pages.map(p=>p.getByText(/对战结束/).waitFor()))
   const roomDb=new Sqlite(join(folder,'room-'+result.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
   try{
    const sqlTables=roomDb.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").pluck().all()
    assert.deepEqual(sqlTables,['room','round_commits'])
    assert.equal(roomDb.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),result.seq)
   }finally{roomDb.close()}
   assert.equal(await countAdmissions(),1)
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[])
   assert.ok(traffic.every(path=>['/friendly','/friendly/inbox','/friendly/invite','/friendly/accept','/friendly/reject','/pvp','/pvp/snapshot','/pvp/draft','/pvp/confirm'].includes(path)))
   console.log(width+'x'+height+': invited/declined/expired, two concurrent accepts yielded one room, 30s strategy, '+result.seq+' both-confirm rounds to shared terminal; zero external or economy requests.')
  } finally {
   await Promise.all(contexts.map(ctx=>ctx.close()))
   await service?.close()
   for(const name of readdirSync(folder)){
    assert.match(name,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
    unlinkSync(join(folder,name))
   }
   rmdirSync(folder)
  }
 }
}finally{await browser.close()}
