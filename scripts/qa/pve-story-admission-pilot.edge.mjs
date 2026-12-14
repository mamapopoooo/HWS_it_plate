import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync,realpathSync,unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { startAdmissionPilot } from './pve-story-admission-pilot.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
process.env.MOJING_PVE_FIRST_CLEAR_QA='1'
const A='qa-pilot-a',B='qa-pilot-b',T='qa-pilot-teacher',slot=randomUUID()
const identity=new Map([A,B,T].map(x=>[x,{subject:x,account:x+'-account',role:x===T?'teacher':'student',cohort:'qa-pilot-class',allowed:true,generation:1}]))
const pets=new Map()
function party(principal){return ['offense','support','guard'].map(role=>identity.get(principal).account+'-'+role)}
for(const [principal,m] of identity)
 for(const [i,id] of [...party(principal),m.account+'-reserve'].entries())pets.set(id,{id,account:m.account,role:['offense','support','guard','guard'][i],allowed:true})
let clock=1000
const opts={enabled:true,slot,readMember:id=>identity.get(id),readPet:id=>pets.get(id),readParty:party,clock:()=>clock}
const folder=join(realpathSync(tmpdir()),'mojing-pve-first-clear-synthetic-v1')
const path=join(folder,slot+'.sqlite')
delete process.env.MOJING_PVE_ADMISSION_PILOT
await assert.rejects(startAdmissionPilot(opts),/PVE_PILOT_DISABLED/)
assert(!existsSync(path))
process.env.MOJING_PVE_ADMISSION_PILOT='1'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const app=await startAdmissionPilot(opts)
let browser
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions']})
 const ctxA=await browser.newContext({viewport:{width:390,height:820},serviceWorkers:'block'})
 const ctxB=await browser.newContext({viewport:{width:1280,height:820},serviceWorkers:'block'})
 const tokenA=app.issueFixtureToken(A),tokenB=app.issueFixtureToken(B)
 assert.equal(tokenA.expiresAt,121000)
 assert.notEqual(tokenA.token,tokenB.token)
 assert.throws(()=>app.issueFixtureToken(T),/ACCESS_DENIED/)
 const state=(ctx,token)=>ctx.request.get(app.url+'/pilot/state',{headers:{Authorization:'Bearer '+token}})
 const pageErrors=[], outside=[], wire=[]
 const pages=await Promise.all([ctxA.newPage(),ctxB.newPage()])
 for(const p of pages){
  p.on('pageerror',err=>pageErrors.push(err.message))
  p.on('request',r=>{if(r.method()==='POST')wire.push([new URL(r.url()).pathname,r.postDataJSON()])})
  await p.route('**/*',r=>{if(!r.request().url().startsWith(app.url+'/')){outside.push(r.request().url());return r.abort()}return r.continue()})
 }
 const [a,b]=pages
 const result=async(p,selector,route,status)=>{
  const response=p.waitForResponse(r=>r.url()===app.url+'/pilot/'+route)
  await p.locator(selector).click()
  const r=await response;assert.equal(r.status(),status)
  return r.json()
 }
 const login=async(p,token)=>{
  await p.locator('#credential').fill(token)
  const got=await result(p,'#sign-in','state',200)
  await p.getByText('已进入授权测试。',{exact:true}).waitFor()
  assert.equal(await p.locator('#credential').inputValue(),'')
  return got
 }
 const start=p=>result(p,'#open','start',200)
 const turn=(p,status=200)=>result(p,'#commit','turn',status)
 async function round(p,n){await p.getByText('第 '+n+' 回合',{exact:true}).waitFor()}
 const document=await a.goto(app.url)
 assert.match(document.headers()['content-security-policy'],/connect-src 'self'/)
 assert.equal((await ctxA.request.get(app.url+'/pilot/state')).status(),401)
 assert.equal((await ctxA.request.get(app.url+'/pilot/token')).status(),404)
 assert.equal((await ctxA.request.get(app.url+'/duel')).status(),404,'the isolated host does not mount the formal route')
 assert.equal((await a.locator('#pilot').isVisible()),false)
 assert.equal((await login(a,tokenA.token)).summary.spiritCoins,0)
 const initial=await start(a)
 assert.equal(initial.room.round,1)
 assert.equal(initial.room.stage,'story-1')
 await round(a,1)
 let got=await turn(a);assert.equal(got.receipt,null)
 await round(a,2)
 got=await turn(a);assert.equal(got.receipt,null)
 await round(a,3)
 got=await turn(a)
 assert.equal(got.room.result,'win')
 assert.deepEqual(got.receipt.participants,party(A))
 assert.equal(got.receipt.coins,10);assert.equal(got.receipt.xpPerPet,15)
 await a.getByText('测试灵币：10',{exact:true}).waitFor()
 await a.getByText(/山门首通回执/).waitFor()
 await a.reload()
 assert.equal(await a.locator('#pilot').isVisible(),false,'no bearer token persisted in the browser')
 const readback=await login(a,tokenA.token)
 assert.deepEqual(readback.summary.receipts,[got.receipt])
 assert.equal(readback.room.id,initial.room.id)
 assert.deepEqual([...Object.keys(readback.summary.petXp)].sort(),party(A).slice().sort())
 const aStored=readback.summary
 assert.equal((await a.evaluate(()=>sessionStorage.length)),0)
 assert.equal((await a.evaluate(()=>localStorage.length)),0)

 await b.goto(app.url)
 assert.equal((await login(b,tokenB.token)).summary.spiritCoins,0)
 const originalB=await start(b)
 await round(b,1)
 await turn(b);await round(b,2)
 identity.get(B).allowed=false
 await turn(b,401)
 await b.getByText(/凭证到期或撤权后不能继续/).waitFor()
 assert.equal(await b.locator('#pilot').isVisible(),false)
 identity.get(B).allowed=true;identity.get(B).generation++
 assert.equal((await state(ctxB,tokenB.token)).status(),401)
 const grantB=app.issueFixtureToken(B)
 const fresh=await login(b,grantB.token)
 assert.equal(fresh.room,null)
 assert.deepEqual(fresh.summary,{spiritCoins:0,petXp:{},receipts:[],collectibles:[]})
 assert.notEqual((await start(b)).room.id,originalB.room.id)
 assert.deepEqual((await (await state(ctxA,tokenA.token)).json()).summary,aStored)
 clock+=120000
 assert.equal((await state(ctxA,tokenA.token)).status(),401,'short credential expires even if the member remains approved')
 assert.deepEqual((await login(a,app.issueFixtureToken(A).token)).summary,aStored)

 const db=new DatabaseSync(path,{readOnly:true})
 try{
  assert.deepEqual(db.prepare('SELECT account,stage,coins,xp FROM qa_pve_receipts').all().map(x=>[x.account,x.stage,x.coins,x.xp]),[[identity.get(A).account,'story-1',10,15]])
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM qa_pve_purchases').get().n,0)
 }finally{db.close()}
 assert(wire.some(([route,body])=>route==='/pilot/turn'&&body.choices.length===3))
 for(const [route,body] of wire){
  assert.deepEqual(Object.keys(body).sort(),route==='/pilot/start'?[]:['choices','id','round'])
  for(const action of body.choices??[])assert.deepEqual(Object.keys(action).sort(),['actor','move','target'])
 }
 assert.deepEqual(outside,[]);assert.deepEqual(pageErrors,[])
 console.log('PASS Windows Edge loopback: fixture token sign-in, three real pet actions and single story receipt, same-origin/readback, revoked room denied, other account and token expiry isolated')
}finally{
 await browser?.close()
 await app.close()
 for(const f of [path,path+'-wal',path+'-shm',path+'-journal'])if(existsSync(f))unlinkSync(f)
}
