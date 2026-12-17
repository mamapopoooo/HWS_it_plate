import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {mkdtemp,readdir,unlink,rmdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL,fileURLToPath} from 'node:url'
if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1') throw Error('Disabled by default')
const root=fileURLToPath(new URL('../../',import.meta.url))
const require=createRequire(join(root,'package.json'))
const express=require('express'), Sqlite=require('better-sqlite3')
const fromRoot=path=>import(pathToFileURL(join(root,path)).href)
const {openBetaAccounts}=await fromRoot('candidates/beta/beta-accounts.mjs')
const {createFriendlyPvpService}=await fromRoot('candidates/friendly-pvp/friendly-pvp-service.mjs')
const {createFriendlyRouter}=await fromRoot('candidates/friendly-pvp/friendly-http-router.mjs')
const {renderHumanPvpBoard,projectHumanArenaFrame,renderHumanPvpArenaShell}=await fromRoot('scripts/qa/six-human-pvp-arena.mjs')
const dir=await mkdtemp(join(tmpdir(),'mojing-beta-loopback-data-'))
const accounts=openBetaAccounts({file:join(dir,'mojing-beta.sqlite'),enabled:true})
const app=express()
let origin, host,service
const ids=new Map()
const entry=await readFile(join(root,'candidates/beta/beta-entry.html'),'utf8'); app.get('/',(_req,res)=>res.type('html').send(entry)); app.get('/friendly-preview',(_req,res)=>res.type('html').send('<meta charset=utf-8><input id=input><button id=join>Join</button><button id=invite>Invite</button><button id=accept>Accept</button><button id=draft>Draft</button><button id=confirm>Confirm</button><button id=view>View</button><iframe title=Battle id=rich src=/rich style="width:100%;height:520px"></iframe><pre id=out></pre><script>'+String(frontend)+'</script><script>frontend()</script>'))
function frontend(){
 let draft
 const input=document.querySelector('#input'),out=document.querySelector('#out')
 const send=async(path,body)=>{
  const token=sessionStorage.getItem('beta')
  const res=await fetch(path,{headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  return [res.status,await res.json().catch(()=>null)]
 }
 const m=(p,b)=>send('/beta/friendly'+p,b)
 const controls={
  join:async()=>{const result=await send('/beta/join',{nickname:input.value});if(result[0]===201)sessionStorage.setItem('beta',result[1].token);return [result[0],null]},
  invite:()=>m('/invite',{recipientCode:input.value}),
  accept:()=>m('/accept',{inviteId:input.value}),
  view:async()=>{const r=await m('/snapshot');if(r[0]===200){const p=await send('/beta/frame'); if(p[0]===200)document.querySelector('#rich').contentWindow.postMessage(p[1],location.origin)}return r},
  draft:async()=>{const [,s]=await m('/snapshot');const result=await m('/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions:s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({actor:p.id,move:'hit',target:s.state.pets.find(t=>t.side!==s.side&&t.hp>0).id}))});if(result[0]===200)draft={battleId:s.battleId,turn:s.turn,revision:result[1].revision,requestId:'qa-'+s.side+'-'+s.turn};return result},
  confirm:()=>m('/confirm',draft)
 }
 for(const [id,fn] of Object.entries(controls))document.querySelector('#'+id).onclick=async()=>{try{out.textContent=JSON.stringify(await fn())}catch(e){out.textContent=JSON.stringify([500,e.message])}}
}
const subject=req=>accounts.read(req.get('authorization')?.match(/^Bearer (.+)$/)?.[1])?.id
const ownOrigin=req=>req.get('origin')===origin
const roster=id=>[0,1,2].map(i=>({id:id+'-beta-pet-'+i,hp:40,max:40,shield:0,speed:60-i,skills:['hit']}))
try{
 service=createFriendlyPvpService({enabled:true,directory:dir,mapVersion:'human-pvp-qa-maps-v3',lookupSubject:subject,canPlay:id=>[...ids.values()].includes(id),lookupContact:(_,code)=>code==='BETA-FRIEND-SECOND'?ids.get('BetaSecond'):null,allowNewRoom:(a,b)=>a===ids.get('BetaFirst')&&b===ids.get('BetaSecond'),allowOrigin:ownOrigin,readOwnRoster:roster})
 app.use(express.json({limit:'2kb'}))
 app.post('/beta/join',(req,res)=>{
  res.set('Cache-Control','private, no-store')
  if(!ownOrigin(req)||!['BetaFirst','BetaSecond'].includes(req.body?.nickname))return res.sendStatus(403)
  const result=accounts.join(req.body.nickname)
  if(!result.account)return res.status(409).json(result)
  ids.set(result.account.nickname,result.account.id)
  return res.status(201).json(result)
 })
 app.use('/beta/friendly',createFriendlyRouter({pilotApproved:true,service,capability:({context})=>subject(context)?{status:200,value:{friendly:true}}:{status:401,value:null}}))
 app.get('/rich',(_req,res)=>res.type('html').send(renderHumanPvpBoard()))
 app.get('/beta/frame',async(req,res)=>{
  res.set('Cache-Control','private, no-store')
  const snap=await service.handle({method:'GET',path:'/snapshot',context:req})
  if(snap.status!==200)return res.sendStatus(snap.status)
  return res.json(projectHumanArenaFrame(snap.value,{mapVersion:'human-pvp-qa-maps-v3'}))
 })

 app.get('/battle',(_req,res)=>{
  const injection="<script>(()=>{const f=window.fetch.bind(window); window.fetch=(path,opts={})=>typeof path==='string'&&path.startsWith('/pvp/')?f(path,{...opts,headers:{...(opts.headers||{}), Authorization:'Bearer '+(sessionStorage.getItem('beta')||'')}}):f(path,opts)})();</script>"
  res.type('html').send(renderHumanPvpArenaShell().replace('<script>',injection+'<script>'))
 })
 app.get('/pvp/arena',(_req,res)=>res.type('html').send(renderHumanPvpBoard()))
 app.get('/pvp/arena-state',async(req,res)=>{
  res.set('Cache-Control','private,no-store')
  const snap=await service.handle({method:'GET',path:'/snapshot',context:req})
  if(snap.status!==200)return res.sendStatus(snap.status)
  return res.json(projectHumanArenaFrame(snap.value,{mapVersion:'human-pvp-qa-maps-v3'}))
 })
 app.use('/pvp',createFriendlyRouter({pilotApproved:true,service,capability:({context})=>subject(context)?{status:200,value:{friendly:true}}:{status:401,value:null}}))
 host=app.listen(0,'127.0.0.1')
 await once(host,'listening')
 origin='http://127.0.0.1:'+host.address().port
 const {chromium}=createRequire('D:/工作/codex-tools/package.json')('playwright-core')
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const pages=await Promise.all([browser.newPage({viewport:{width:1920,height:880},reducedMotion:'reduce'}),browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})])
 const press=async(p,id,value)=>{
   if(value!==undefined)await p.locator('#input').fill(value)
   await p.locator('#out').evaluate(e=>e.textContent='')
   await p.locator('#'+id).click()
   await p.waitForFunction(()=>document.querySelector('#out').textContent!=='')
   return JSON.parse(await p.locator('#out').textContent())
 }
 for(const [i,p] of pages.entries()){
   await p.goto(origin)
   await p.locator('#nickname').fill(['BetaFirst','BetaSecond'][i]); await p.locator('button[type=submit]').click(); await p.waitForURL('**/friendly-preview'); assert.ok(await p.evaluate(()=>sessionStorage.getItem('beta')))
 }
 const inv=(await press(pages[0],'invite','BETA-FRIEND-SECOND'))[1]
 const [code,room]=await press(pages[1],'accept',inv.inviteId)
 assert.equal(code,200)
 assert.deepEqual([room.ranked,room.rewardEnabled],[false,false])

 const battle=pages.map(p=>p.frameLocator('#authoritative-arena'))
 await Promise.all(pages.map(p=>p.goto(origin+'/battle')))
 for(const f of battle)await f.locator('#arena[data-committed-seq]').waitFor({state:'visible'})
 async function read(p){
  return p.evaluate(async()=>await (await fetch('/pvp/snapshot')).json())
 }
 for(const p of pages)await p.locator('#round-feedback[data-state="waiting"]').waitFor()
 let count=0,lastRequest
 for(let n=0;n<12;n++){
   for(const [i,p] of pages.entries()){
     const f=battle[i], side=await read(p)
     const alive=side.state.pets.filter(x=>x.side===side.side&&x.hp>0).length
     const own=side.side==='player'?'left':'right'
     const actors=side.state.pets.filter(x=>x.side===side.side).map((x,j)=>[x,j+1]).filter(([x])=>x.hp>0)
     for(const [j,[,position]] of actors.entries()){
      await f.locator('[data-public-id="'+own+'-'+position+'"] .standee').click()
      await f.locator('[data-skill="hit"]').click()
      await f.locator('.side[data-pvp-relation=enemy] .standee:not(:disabled)').first().click()
      await p.waitForFunction(async size=>(await (await fetch('/pvp/snapshot')).json()).own.actions.length===size,j+1)
     }
     assert.ok(alive)
     const response=p.waitForResponse(r=>r.url().endsWith('/pvp/confirm')&&r.request().method()==='POST')
     await p.locator('#confirm').click()
     const r=await response;assert.equal(r.status(),200);lastRequest=r.request().postDataJSON()
     assert.equal((await read(p)).last?.seq??0,i===0?n:n+1)
     if(n===1&&i===0){
      const before=await read(p), peerBefore=await read(pages[1])
      assert.equal(before.own.locked,true);assert.equal(peerBefore.opponentLocked,true)
      await p.reload()
      await f.locator('#arena[data-committed-seq="1"]').waitFor({state:'visible'})
      await p.locator('#round-feedback[data-state="own-locked"]').waitFor()
      assert.equal(await p.locator('#confirm').isDisabled(),true)
      const after=await read(p),peerAfter=await read(pages[1])
      assert.deepEqual([after.battleId,after.turn,after.last,after.state,after.own],[before.battleId,before.turn,before.last,before.state,before.own])
      assert.deepEqual([peerAfter.turn,peerAfter.last,peerAfter.opponentLocked],[peerBefore.turn,peerBefore.last,true])
      console.log('PASS round two reload preserves locked choices and first receipt; peer still sees same round')
     }
     if(n===0&&i===0){
      await p.locator('#round-feedback[data-state="own-locked"]').waitFor()
      assert.equal(await p.locator('#confirm').isDisabled(),true)
      await pages[1].locator('#round-feedback[data-state="peer-locked"]').waitFor()
     }
     if(n===0&&i===1){
      await Promise.all(pages.map(async client=>{
       await client.locator('#round-feedback[data-state="replaying"]').waitFor()
       await client.locator('#round-feedback[data-state="next"]').waitFor()
       assert.equal(await client.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
      }))
     }
   }
   count++
   const s=await read(pages[0])
   if(!s.outcome)continue
   await pages[0].reload()
   await battle[0].locator('#arena[data-committed-seq]').waitFor({state:'visible'})
   assert.deepEqual((await read(pages[0])).last,s.last)
   assert.deepEqual((await read(pages[1])).last,s.last)
   assert.equal(await pages[1].evaluate(async payload=>(await fetch('/pvp/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).status,lastRequest),200)
   const stored=new Sqlite(join(dir,'room-'+room.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
   try{assert.equal(stored.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),count)}finally{stored.close()}
   assert.equal(count,6)
   console.log('PASS rich arena pet, attack, target and round confirm clicks, reload and '+count+' durable receipts')
   break
 }
 assert.ok((await read(pages[0])).outcome)
 }finally{await browser.close()}}finally{
 if(host)await new Promise(resolve=>host.close(resolve))
 service?.close();accounts.close()
 for(const f of await readdir(dir)){
  assert.match(f,/^(mojing-beta|invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
  await unlink(join(dir,f))
 }
 await rmdir(dir)
}
