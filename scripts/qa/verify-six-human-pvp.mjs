import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, existsSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import Sqlite from 'better-sqlite3'
import { openHumanPvpRoom, startHumanPvp } from './six-human-pvp.mjs'
import { fixture } from './six-replay-fixture.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'

assert.equal(process.platform,'win32')
assert.equal(resolveSixRound(fixture().state,[]).code,'ACTION_REQUIRED')
assert.equal(resolveSixRound(fixture().state,[],{skippedActors:['player0']}).code,'ACTION_REQUIRED')
assert.equal(resolveSixRound(fixture().state,[],{skippedActors:fixture().state.pets.map(p=>p.id)}).ok,true)
process.env.NODE_ENV='development'
await assert.rejects(()=>startHumanPvp(),/disabled/)
process.env.NODE_ENV='production'
await assert.rejects(()=>startHumanPvp({enabled:true}),/disabled/)
process.env.NODE_ENV='development'

const root=mkdtempSync(join(tmpdir(),'mojing-human-pvp-'))
const files=['main-a','main-b','expiry','admitted-terminal'].map(name=>join(root,name+'.sqlite'))
const accounts=['qa-student-left','qa-student-right']
const cookie=['pvp_qa=synthetic-left','pvp_qa=synthetic-right']
const lookupAccount=raw=>accounts[cookie.indexOf(raw)]??null
const require=process.env.MOJING_PLAYWRIGHT_ROOT
 ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
const {chromium}=require('playwright-core')
let browser,service
function boot(filename,turnMs){return startHumanPvp({enabled:true,accounts,lookupAccount,filename,turnMs})}
async function call(side,path,body){
 const response=await fetch(service.origin+'/pvp/'+path,{method:body===undefined?'GET':'POST',
  headers:{Cookie:cookie[side],...(body===undefined?{}:{'Content-Type':'application/json'})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})})
 assert.equal(response.headers.get('cache-control'),'private, no-store')
 return {status:response.status,body:await response.json()}
}
async function snapshot(side){const a=await call(side,'snapshot');assert.equal(a.status,200);return a.body}
const confirm=(s,requestId)=>({battleId:s.battleId,turn:s.turn,revision:s.own.revision,requestId})
const draft=(s,actions)=>({battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions})
const firstActor={actor:'player0',move:'hit',target:'enemy0'}

try {
 browser=await chromium.launch({channel:'msedge'})
 for(const [test,width,height] of [[0,1280,800],[1,390,844]]){
  service=await boot(files[test])
  const unauthorized=await fetch(service.origin+'/pvp/snapshot');assert.equal(unauthorized.status,401)
  const [startA,startB]=await Promise.all([snapshot(0),snapshot(1)])
  assert.equal(startA.turnMs,30000)
  assert.equal(startA.battleId,startB.battleId)
  assert.equal(startA.deadline,startB.deadline)
  assert.ok(startA.deadline-startA.serverNow>25000)
  assert.deepEqual([startA.side,startB.side],['player','enemy'])
  assert.ok(!Object.hasOwn(startA.tie,'seed'))
  assert.equal((await call(0,'confirm',confirm(startA,'early'))).body.code,'INCOMPLETE_PLAN')
  assert.equal((await call(0,'draft',{...draft(startA,[]),skippedActors:['player0']})).status,400)
  assert.equal((await call(0,'draft',draft(startA,[{actor:'enemy0',move:'hit',target:'player0'}]))).status,400)

  const external=[],errors=[],contexts=[],pages=[]
  for(let side=0;side<2;side++){
   const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'})
   contexts.push(ctx)
   await ctx.addCookies([{name:'pvp_qa',value:cookie[side].split('=')[1],url:service.origin,httpOnly:true,sameSite:'Strict'}])
   await ctx.route('**/*',route=>{
    if(new URL(route.request().url()).origin===service.origin)return route.continue()
    external.push(route.request().url());return route.abort()
   })
   const page=await ctx.newPage();pages.push(page)
   page.on('pageerror',err=>errors.push(err.message))
   await page.goto(service.origin+'/pvp')
   await page.getByText('第 1 回合',{exact:true}).waitFor()
   assert.equal(await page.locator('.pet').count(),6)
   assert.equal(await page.locator('.mover').count(),3)
   assert.ok(await page.getByRole('button',{name:'确认本轮'}).isDisabled())
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
  }
  const [a,b]=pages
  async function choose(page,skill){
   for(const slot of ['甲','乙','丙']){
    const saved=page.waitForResponse(res=>new URL(res.url()).pathname==='/pvp/draft')
    await page.getByLabel('我方'+slot+'技能').selectOption(slot==='甲'?skill:'hit')
    assert.equal((await saved).status(),200)
    await page.waitForFunction(()=>!document.getElementById('controls').querySelector('select').disabled)
   }
  }
  await choose(a,'cleave')
  const privateB=await snapshot(1)
  assert.deepEqual(privateB.own.actions,[]);assert.equal(privateB.opponentLocked,false)
  assert.ok(!JSON.stringify(privateB).includes('"move":"cleave"'))
  await choose(b,'hit')
  const ready=a.waitForRequest(req=>new URL(req.url()).pathname==='/pvp/confirm')
  await a.getByRole('button',{name:'确认本轮'}).click()
  const exact=(await ready).postDataJSON()
  await a.getByText('我方已确认 · 对方未确认',{exact:true}).waitFor()
  const hidden=await snapshot(1)
  assert.equal(hidden.opponentLocked,true)
  assert.ok(!JSON.stringify(hidden).includes('"move":"cleave"'))
  assert.equal((await snapshot(0)).seq,0)
  const locked=await snapshot(0)
  assert.equal((await call(0,'draft',draft(locked,[]))).body.code,'ALREADY_LOCKED')
  await a.reload()
  await a.getByText('我方已确认 · 对方未确认',{exact:true}).waitFor()
  assert.equal(await a.getByLabel('我方甲技能').inputValue(),'cleave')
  await b.getByRole('button',{name:'确认本轮'}).click()
  await a.getByText(/第 1 回合 · 双方确认 · 已结算一次/).waitFor()
  await b.getByText(/第 1 回合 · 双方确认 · 已结算一次/).waitFor()
  const finished=await snapshot(0)
  assert.equal(finished.last.reason,'confirmed')
  assert.equal(finished.last.seq,1);assert.equal(finished.turn,2)
  assert.deepEqual(finished.last.skipped,[])
  assert.ok(finished.last.events.some(e=>e.actor==='player0'&&e.move==='cleave'))
  assert.ok(finished.last.events.some(e=>e.actor.startsWith('enemy')&&e.move==='hit'))
  assert.equal((await call(0,'confirm',exact)).status,200)
  assert.equal((await call(0,'confirm',{...exact,requestId:'new-late'})).body.code,'TURN_CLOSED')
  assert.equal((await snapshot(1)).seq,1)
  assert.deepEqual(errors,[]);assert.deepEqual(external,[])
  await Promise.all(contexts.map(ctx=>ctx.close()))
  await service.close();service=await boot(files[test])
  assert.equal((await call(0,'confirm',exact)).status,200)
  assert.equal((await snapshot(0)).seq,1)
  assert.deepEqual((await snapshot(0)).last,finished.last)
  await service.close();service=null
  console.log(width+'x'+height+' Edge: two bound accounts, private drafts, locks, one immediate shared resolution, refreshed UI and restarted SQLite retain stable result.')
 }

 service=await boot(files[2],1200)
 const start=await snapshot(0)
 assert.equal((await call(0,'draft',draft(start,[firstActor]))).status,200)
 assert.equal((await call(0,'confirm',{...confirm(start,'partial'),revision:1})).body.code,'INCOMPLETE_PLAN')
 const observer=new Sqlite(files[2],{readonly:true,fileMustExist:true})
 const rounds=()=>observer.prepare('SELECT payload FROM round_commits ORDER BY turn').pluck().all().map(JSON.parse)
 const waitRows=async n=>{
  for(let i=0;i<100;i++){const list=rounds();if(list.length>=n)return list;await wait(35)}
  assert.fail('deadline did not advance without browsers')
 }
 try{
  // No HTTP requests while observing these committed rows through a separate read-only connection.
  const [partial,empty]=await waitRows(2)
  assert.equal(partial.reason,'timeout');assert.equal(partial.skipped.length,5)
  assert.deepEqual(partial.events.map(x=>x.actor),['player0'])
  assert.equal(empty.reason,'timeout');assert.equal(empty.skipped.length,6);assert.deepEqual(empty.events,[])
  assert.deepEqual([partial.seq,empty.seq],[1,2])
  assert.equal((await call(1,'confirm',confirm(start,'too-late'))).body.code,'TURN_CLOSED')
 }finally{observer.close()}
 console.log('Timeout: no browser traffic; lone saved move, five standby; both absent next turn, six standby; rejected late confirmation.')
 await service.close();service=null
 const trustedState=fixture().state
 for(const pet of trustedState.pets)pet.skills=['hit']
 const room=openHumanPvpRoom({
  enabled:true,accounts,roomId:'fixture-admission-42',state:trustedState,filename:files[3],turnMs:100
 })
 try{
  assert.equal(room.snapshot('unbound').status,401)
  const start=room.snapshot(accounts[0]).value
  assert.equal(start.battleId,'fixture-admission-42')
  assert.deepEqual(start.state,trustedState)
  const readDb=new Sqlite(files[3],{readonly:true,fileMustExist:true})
  try{
   const rows=readDb.prepare('SELECT payload FROM round_commits ORDER BY turn').pluck()
   for(let i=0;i<100&&rows.all().length<12;i++)await wait(30)
   const results=rows.all().map(JSON.parse)
   assert.equal(results.length,12)
   assert.ok(results.every(x=>x.reason==='timeout'&&x.skipped.length===6&&!x.events.length))
   assert.equal(results.at(-1).outcome,'draw')
   await wait(240)
   assert.equal(rows.all().length,12)
   assert.equal(room.snapshot(accounts[0]).value.deadline,null)
  }finally{readDb.close()}
 }finally{room.close()}
 console.log('Host room receives trusted admission ID and state, has exactly twelve autonomous commits when idle, then stops.')

} finally {
 await browser?.close()
 await service?.close()
 for(const file of files)for(const p of [file,file+'-wal',file+'-shm',file+'-journal'])if(existsSync(p))unlinkSync(p)
 rmdirSync(root)
}
