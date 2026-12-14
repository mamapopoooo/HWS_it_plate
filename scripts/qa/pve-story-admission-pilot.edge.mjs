import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync,realpathSync,unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { startAdmissionPilot } from './pve-story-admission-pilot.mjs'
import { towerStages } from './pve-story-tower.mjs'
import { enemyChoices } from './pve-story-enemy.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'

// Predicts legal player choices for automation only. HTTP turn() is authoritative.
function tactics(room){
 const state=room.state, team=state.pets.filter(x=>x.side==='player'&&x.hp), foes=state.pets.filter(x=>x.side==='enemy'&&x.hp)
 const level=towerStages.find(x=>x.id===room.stage)
 if(!level)return team.map(x=>({actor:x.id,move:'hit',target:foes[0].id}))
 const replies=enemyChoices(state,level,room.round)
 let chosen=[], best=-Infinity
 function search(i,steps,cost){
  if(i===team.length){
   const next=resolveSixRound(state,[...steps,...replies])
   if(!next.ok)return
   let score=next.state.energy.player*.25
   for(const p of next.state.pets){
    if(p.side==='player')score+=(p.hp?45:0)+p.hp*.75+Math.min(p.shield,28)*.36
    else score-=(p.hp?70:0)+p.hp*(p.skills.some(x=>x==='ward'||x==='heal')?1.45:1.05)+Math.min(p.shield,28)*.30
   }
   if(!next.state.pets.some(p=>p.side==='enemy'&&p.hp))score+=1000
   if(!next.state.pets.some(p=>p.side==='player'&&p.hp))score-=1000
   if(score>best){chosen=steps;best=score}
   return
  }
  const p=team[i]
  for(const move of p.skills){
   const r=resolveSixRound.moveRule(move)
   if(cost+r.cost>state.energy.player)continue
   const targets=r.mode==='all'?[null]:(r.mode==='ally'?team:foes).map(x=>x.id)
   for(const target of targets)search(i+1,[...steps,{actor:p.id,move,target}],cost+r.cost)
  }
 }
 search(0,[],0);assert.equal(chosen.length,team.length)
 return chosen
}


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
 const stageButton=(p,id)=>p.locator('[data-stage="'+id+'"]')
 const start=(p,id='story-1')=>result(p,'[data-stage="'+id+'"]','start',200)
 const turn=(p,status=200)=>result(p,'#commit','turn',status)
 async function round(p,n){await p.getByText('第 '+n+' 回合',{exact:true}).waitFor()}
 const document=await a.goto(app.url)
 assert.match(document.headers()['content-security-policy'],/connect-src 'self'/)
 assert.equal((await ctxA.request.get(app.url+'/pilot/state')).status(),401)
 assert.equal((await ctxA.request.get(app.url+'/pilot/token')).status(),404)
 assert.equal((await ctxA.request.get(app.url+'/duel')).status(),404,'the isolated host does not mount the formal route')
 assert.equal((await a.locator('#pilot').isVisible()),false)
 assert.equal((await login(a,tokenA.token)).summary.spiritCoins,0)
 assert(await stageButton(a,'tower-1').isDisabled())
 assert(await stageButton(a,'zhange-listen').isDisabled())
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
 await a.getByText('首通回执：1 张',{exact:true}).waitFor()
 await a.reload()
 assert.equal(await a.locator('#pilot').isVisible(),false,'no bearer token persisted in the browser')
 const readback=await login(a,tokenA.token)
 assert.deepEqual(readback.summary.receipts,[got.receipt])
 assert.equal(readback.room.id,initial.room.id)
 assert.deepEqual([...Object.keys(readback.summary.petXp)].sort(),party(A).slice().sort())
 const originalReceipt=readback.summary.receipts[0]
 assert.equal((await a.evaluate(()=>sessionStorage.length)),0)
 assert.equal((await a.evaluate(()=>localStorage.length)),0)

 // Drive real HTTP from the same Edge page. Only the first scene and two branch gates use visible buttons.
 let requestsViaPage=0
 async function fromPage(route,body,status=200){
  const result=await a.evaluate(async ({route,body,key})=>{
   const res=await fetch('/pilot/'+route,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)})
   return {status:res.status,response:await res.json()}
  },{route,body,key:tokenA.token})
  requestsViaPage++
  assert.equal(result.status,status,JSON.stringify(result.response))
  return result.response
 }
 const completed=['story-1']
 async function battle(id,coins,xp,visible=false){
  let view=visible?await start(a,id):await fromPage('start',{stage:id})
  if(visible){await round(a,1);view=await turn(a)}
  for(let i=0;i<12&&!view.room.result;i++){
   const {room}=view
   view=await fromPage('turn',{id:room.id,round:room.round,choices:tactics(room)})
  }
  assert.equal(view.room.result,'win',id)
  assert.equal(view.receipt?.stage,id)
  assert.deepEqual([view.receipt.coins,view.receipt.xpPerPet,view.receipt.participants],[coins,xp,party(A)])
  completed.push(id)
  return view
 }
 assert.equal((await fromPage('start',{stage:'tower-1'},409)).code,'ROOM_UNAVAILABLE')
 assert.equal((await fromPage('start',{stage:'zhange-listen'},409)).code,'ROOM_UNAVAILABLE')
 for(const id of ['story-focus','story-ward','story-heal'])await battle(id,10,15)
 await battle('story-boss',20,30)
 const branch=await result(a,'#refresh','state',200)
 assert.equal(branch.summary.spiritCoins,60)
 await a.locator('[data-stage="tower-1"]:enabled').waitFor()
 assert(await stageButton(a,'zhange-listen').isEnabled())
 assert(await stageButton(a,'tower-2').isDisabled())
 assert(await stageButton(a,'zhange-swap').isDisabled())
 const didTower1=await battle('tower-1',5,15,true)
 assert(didTower1.catalog.find(x=>x.id==='zhange-listen').unlocked)
 await result(a,'#refresh','state',200)
 await a.locator('[data-stage="zhange-listen"]:enabled').waitFor()
 const listened=await battle('zhange-listen',10,15,true)
 assert(listened.catalog.find(x=>x.id==='tower-2').unlocked)
 for(const id of ['zhange-swap','zhange-echo','zhange-offbeat'])await battle(id,10,15)
 await battle('zhange-boss',20,30)
 for(let n=2;n<=10;n++)await battle('tower-'+n,[5,10].includes(n)?15:5,[5,10].includes(n)?30:15)
 const aStored=(await result(a,'#refresh','state',200)).summary
 assert(requestsViaPage>20)
 assert.equal(completed.length,20)
 assert.deepEqual(aStored.receipts.map(x=>x.stage).sort(),completed.sort())
 assert.equal(aStored.spiritCoins,190)
 assert.deepEqual(aStored.petXp,Object.fromEntries(party(A).map(id=>[id,360])))
 assert.deepEqual(aStored.receipts.find(x=>x.stage==='story-1'),originalReceipt)
 assert.deepEqual(aStored.collectibles,[])
 await a.getByText('测试灵币：190',{exact:true}).waitFor()
 await a.getByText('首通回执：20 张',{exact:true}).click()
 assert.equal(await a.locator('#receipts li:visible').count(),20)
 await a.locator('#receipts li[data-receipt-stage="tower-10"]').waitFor()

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
  const saved=db.prepare('SELECT account,stage,coins,xp FROM qa_pve_receipts ORDER BY stage').all()
  assert.deepEqual(saved.map(x=>[x.account,x.stage,x.coins,x.xp]),aStored.receipts.map(x=>[identity.get(A).account,x.stage,x.coins,x.xpPerPet]))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM qa_pve_purchases').get().n,0)
 }finally{db.close()}
 assert(wire.some(([route,body])=>route==='/pilot/turn'&&body.choices.length===3))
 for(const [route,body] of wire){
  assert.deepEqual(Object.keys(body).sort(),route==='/pilot/start'?['stage']:['choices','id','round'])
  for(const action of body.choices??[])assert.deepEqual(Object.keys(action).sort(),['actor','move','target'])
 }
 assert.deepEqual(outside,[]);assert.deepEqual(pageErrors,[])
 console.log('PASS Windows Edge loopback: 20 same-origin wins, 190 coins and 360 XP, manual mountain rounds and branch gates, receipt readback, revoked room/other account/expiry isolated')
}finally{
 await browser?.close()
 await app.close()
 for(const f of [path,path+'-wal',path+'-shm',path+'-journal'])if(existsSync(f))unlinkSync(f)
}
