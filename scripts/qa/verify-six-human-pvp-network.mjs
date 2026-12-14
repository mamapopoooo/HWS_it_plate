import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, existsSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import Sqlite from 'better-sqlite3'
import { fixture } from './six-replay-fixture.mjs'
import { startHumanPvpArena } from './six-human-pvp-arena.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const folder=mkdtempSync(join(tmpdir(),'mojing-network-pvp-')), file=join(folder,'fixture.sqlite')
const accounts=['qa-network-a','qa-network-b']
const cookies=['qa_network=fake-a','qa_network=fake-b']
const lookupAccount=raw=>accounts[cookies.indexOf(raw)]??null
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const within=(promise,label)=>{
 let timeout
 return Promise.race([promise,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error(label)),10000)})])
  .finally(()=>clearTimeout(timeout))
}
const state=fixture().state
for(const p of state.pets){p.max=100;p.hp=p.id==='player0'?70:100;p.skills=['hit',['cleave','heal','ward'][Number(p.id.at(-1))]]}
let browser,service,observer,offline=false,pending=null
const contexts=[]
const outside=[],errors=[],posted=[]
try{
 browser=await chromium.launch({channel:'msedge'})
 service=await startHumanPvpArena({enabled:true,lookupAccount,accounts,filename:file,state})
 observer=new Sqlite(file,{readonly:true,fileMustExist:true})
 const rounds=()=>observer.prepare('SELECT payload FROM round_commits ORDER BY turn').pluck().all().map(JSON.parse)
 const api=async(side,path='/pvp/snapshot')=>{
  const res=await fetch(service.origin+path,{headers:{Cookie:cookies[side]}})
  assert.equal(res.status,200)
  return res.json()
 }
 const pages=[]
 for(let side=0;side<2;side++){
  const context=await browser.newContext({viewport:side?{width:390,height:844}:{width:1280,height:800},reducedMotion:'reduce',serviceWorkers:'block'})
  contexts.push(context)
  await context.addCookies([{name:'qa_network',value:cookies[side].split('=')[1],url:service.origin,httpOnly:true,sameSite:'Strict'}])
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url()), path=url.pathname
   if(url.origin!==service.origin&&!route.request().url().startsWith('data:')){outside.push(url.origin);return route.abort()}
   if(!side&&offline&&['/pvp/snapshot','/pvp/arena-state'].includes(path))return route.abort('internetdisconnected')
   if(route.request().method()==='POST')posted.push({side,path})
   if(side||!pending||pending.path!==path)return route.continue()
   const stage=pending;pending=null
   const request=route.request().postDataJSON()
   stage.seen.resolve(request)
   try{
    if(stage.kind==='drop-before'){
     await stage.gate.promise
     await route.abort('internetdisconnected')
    }else if(stage.kind==='drop-after'){
     const res=await route.fetch()
     stage.upstream.resolve(res.status())
     await stage.gate.promise
     await route.abort('internetdisconnected')
    }else{
     await stage.gate.promise
     const res=await route.fetch()
     stage.upstream.resolve(res.status())
     await route.fulfill({response:res})
    }
   }catch(e){errors.push(e.message)}
  })
  const page=await context.newPage();pages.push(page)
  await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{const options=document.getElementById('pvp-action-fallback');if(options)options.open=true}))
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(service.origin+'/pvp')
  await page.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()
 }
 const [a,b]=pages
 const first=await api(0), other=await api(1)
 assert.equal(first.battleId,other.battleId);assert.equal(first.deadline,other.deadline)
 assert.equal(first.turnMs,30000)
 const pet=(page,index)=>page.getByRole('button',{name:'我方'+['甲','乙','丙'][index]+'灵宠卡',exact:true})
 const skills=page=>page.getByRole('group',{name:'技能按钮',exact:true})
 const targets=page=>page.getByRole('group',{name:'选择技能目标',exact:true})
 const names=['普攻','慢疗','急护']
 async function choose(page,index,name){
  const card=pet(page,index)
  // Keyboard activation avoids a moving layout retargeting a pointer between down/up.
  await card.press('Enter')
  assert.equal(await card.getAttribute('aria-pressed'),'true')
  await skills(page).getByRole('button',{name,exact:true}).press('Enter')
  const side=(await card.getAttribute('data-action-key')).split('-')[1].slice(0,-1)
  const target=name===names[0]?(side==='player'?'enemy':'player'):side
  await targets(page).locator('[data-action-key="target-'+target+'0"]').press('Enter')
 }
 async function save(page,index,name){
  const revision=await page.evaluate(()=>view.own.revision)
  const seen=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
  await choose(page,index,name)
  const response=await seen
  assert.equal(response.status(),200)
  const actor=(await pet(page,index).getAttribute('data-action-key')).slice(5)
  assert.ok(response.request().postDataJSON().actions.some(a=>a.actor===actor&&a.move===['hit','heal','ward'][names.indexOf(name)]))
  await page.waitForFunction(previous=>view.own.revision>previous&&!busy,revision)
 }
 async function confirm(page){
  const seen=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm')
  await page.getByRole('button',{name:'确认本轮',exact:true}).click()
  assert.equal((await seen).status(),200)
 }
 function begin(path,kind){
  assert.equal(pending,null)
  const episode={path,kind,seen:deferred(),gate:deferred(),upstream:deferred()}
  pending=episode
  return episode
 }
 async function restore(page,snapshot){
  await page.reload()
  await page.frameLocator('iframe').locator('#arena[data-committed-seq="'+snapshot.seq+'"]').waitFor()
  await page.waitForFunction(wanted=>view?.battleId===wanted.battleId&&view?.deadline===wanted.deadline&&view?.seq===wanted.seq,
   {battleId:snapshot.battleId,deadline:snapshot.deadline,seq:snapshot.seq})
 }
 async function observedRound(n){
  for(let i=0;i<200;i++){const list=rounds();if(list.length>=n)return list;await wait(25)}
  assert.fail('no authoritative round commit')
 }

 await save(a,0,names[0])
 const slow=begin('/pvp/draft','drop-before')
 await choose(a,1,names[1])
 assert.deepEqual((await within(slow.seen.promise,'missing held draft request')).actions.map(a=>a.actor),['player0','player1'])
 for(let i=0;i<3;i++)await save(b,i,names[i])
 await confirm(b)
 assert.deepEqual((await api(0)).own.actions.map(x=>x.actor),['player0'])
 assert.equal((await api(1)).own.locked,true)
 assert.ok(!JSON.stringify(await api(1)).includes('"move":"heal","target":"player0"'))
 assert.doesNotMatch(await a.locator('#locks').innerText(),/我方已确认/)
 offline=true
 slow.gate.resolve()
 await a.locator('#notice').getByText(/中断|未收到确认/).waitFor()
 offline=false
 const committed=await api(0)
 assert.equal(committed.battleId,first.battleId);assert.equal(committed.deadline,first.deadline)
 await restore(a,committed)
 assert.match(await pet(a,0).innerText(),/已存/)
 assert.match(await pet(a,1).innerText(),/未选/)
 assert.match(await a.locator('#locks').innerText(),/对方已确认/)

 const droppedAck=begin('/pvp/draft','drop-after')
 await choose(a,1,names[1])
 await within(droppedAck.seen.promise,'missing committed draft request')
 assert.equal(await within(droppedAck.upstream.promise,'draft was not committed'),200)
 assert.deepEqual((await api(0)).own.actions.map(x=>x.actor),['player0','player1'])
 assert.match(await pet(a,1).innerText(),/未选/)
 offline=true
 droppedAck.gate.resolve()
 await a.locator('#notice').getByText(/中断|未收到确认/).waitFor()
 offline=false
 await restore(a,committed)
 assert.match(await pet(a,1).innerText(),/已存/)
 await save(a,2,names[2])
 console.log('Network: pre-server loss left slot empty; response-only loss kept it after reload; B locked while A uncertain, same room/deadline.')

 for(const page of pages){
  const frame=page.frames().find(f=>f!==page.mainFrame())
  await frame.evaluate(()=>{
   window.__networkFx=0
   const arena=document.getElementById('arena')
   new MutationObserver(()=>{if(arena.querySelector('.heal-glow,.shield-orb,.strike-mark'))window.__networkFx++})
    .observe(arena,{childList:true,subtree:true})
  })
 }
 await wait(Math.max(0,first.deadline-Date.now()-1350))
 const late=begin('/pvp/confirm','slow')
 await a.getByRole('button',{name:'确认本轮',exact:true}).click()
 await within(late.seen.promise,'missing near-deadline confirm')
 const [closed]=await observedRound(1) // read-only DB observer, not a browser advance
 assert.equal(closed.reason,'timeout');assert.equal(closed.seq,1)
 late.gate.resolve()
 assert.equal(await within(late.upstream.promise,'missing late rejection'),409)
 const closedView=await api(0)
 assert.equal(closedView.turn,2)
 assert.equal(closedView.seq,1);assert.equal(rounds().length,1)
 assert.deepEqual((await api(1)).last,closedView.last)
 await a.locator('#notice').getByText(/本轮已截止/).waitFor()
 for(const page of pages){
  await page.frameLocator('iframe').locator('#arena[data-committed-seq="1"]').waitFor()
  const frame=page.frames().find(f=>f!==page.mainFrame())
  const count=await frame.evaluate(()=>window.__networkFx)
  assert.ok(count>0)
  await wait(480)
  assert.equal(await frame.evaluate(()=>window.__networkFx),count)
 }
 await restore(a,closedView)
 assert.equal(await a.frameLocator('iframe').locator('.strike-mark,.heal-glow,.shield-orb').count(),0)
 assert.equal((await api(1)).deadline,closedView.deadline)

 // A real confirmation gets committed, but its browser loses the response.
 // Until a healthy authenticated read it must not claim success.
 for(const page of pages)for(let i=0;i<3;i++)await save(page,i,names[0])
 await confirm(b)
 const lostConfirm=begin('/pvp/confirm','drop-after')
 await a.getByRole('button',{name:'确认本轮',exact:true}).click()
 await within(lostConfirm.seen.promise,'missing confirmation with dropped ack')
 assert.equal(await within(lostConfirm.upstream.promise,'missing committed confirmation'),200)
 await a.locator('#notice').getByText('本轮确认结果未明，正在核实服务器状态',{exact:true}).waitFor()
 offline=true
 assert.doesNotMatch(await a.locator('#locks').innerText(),/我方已确认/)
 const unavailable=a.waitForEvent('requestfailed',{predicate:r=>new URL(r.url()).pathname==='/pvp/snapshot'})
 lostConfirm.gate.resolve()
 await unavailable
 await a.locator('#notice').getByText('本轮确认结果未明，正在核实服务器状态',{exact:true}).waitFor()
 const next=await api(0);assert.equal(next.seq,2)
 assert.equal(next.last.reason,'confirmed');assert.equal(rounds().length,2)
 offline=false
 await a.waitForFunction(n=>view?.seq===n&&document.querySelector('#notice').textContent==='',next.seq)
 assert.doesNotMatch(await a.locator('#locks').innerText(),/我方已确认/)
 await restore(a,next)
 await restore(b,next)
 for(const page of pages)assert.equal(await page.frameLocator('iframe').locator('.strike-mark,.heal-glow,.shield-orb').count(),0)
 assert.equal(posted.filter(x=>x.side===0&&x.path==='/pvp/confirm').length,2)
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
 console.log('Network: late held confirmation 409, no double commit; committed confirmation with lost reply did not show success until sync; both latest snapshots/absolute deadlines identical; replay effects never repeat.')
}finally{
 await Promise.all(contexts.map(c=>c.close()))
 await browser?.close()
 observer?.close()
 await service?.close()
 for(const p of [file,file+'-wal',file+'-shm',file+'-journal'])if(existsSync(p))unlinkSync(p)
 rmdirSync(folder)
}
