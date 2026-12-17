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
const {renderHumanPvpBoard,projectHumanArenaFrame}=await fromRoot('scripts/qa/six-human-pvp-arena.mjs')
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
 host=app.listen(0,'127.0.0.1')
 await once(host,'listening')
 origin='http://127.0.0.1:'+host.address().port
 const {chromium}=createRequire('D:/工作/codex-tools/package.json')('playwright-core')
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const pages=await Promise.all([browser.newPage(),browser.newPage()])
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
 for(const [i,p] of pages.entries()){
  await press(p,'view')
  const arena=p.frameLocator('#rich').locator('#arena[data-committed-seq]')
  await arena.waitFor({state:'visible'})
  assert.equal(await arena.locator('.pet').count(),6)
  assert.equal(await arena.locator('.side[data-pvp-relation=ally]').count(),1)
 }
 console.log('PASS nickname entry to existing rich six-pet arena, backed by per-session live authoritative display frames')
 let count=0
 for(let n=0;n<12;n++){
   for(const [i,p] of pages.entries()){
     assert.equal((await press(p,'draft'))[0],200)
     assert.equal((await press(p,'confirm'))[0],200)
     const snap=(await press(p,'view'))[1]
     assert.equal(snap.last?.seq??0,i===0?n:n+1)
   }
   count++
   const s=(await press(pages[0],'view'))[1]
   if(!s.outcome)continue
   await pages[0].reload()
   const again=(await press(pages[0],'view'))[1]
   assert.deepEqual(again.last,s.last)
   assert.equal(again.outcome,s.outcome)
   const other=(await press(pages[1],'view'))[1]
   assert.deepEqual(other.last,s.last)
   assert.equal((await press(pages[1],'confirm'))[0],200)
   const stored=new Sqlite(join(dir,'room-'+room.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
   try{assert.equal(stored.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),count)}finally{stored.close()}
   console.log('PASS Windows Edge two contexts, terminal, reload, repeat, '+count+' durable rounds')
   break
 }
 assert.ok((await press(pages[0],'view'))[1].outcome)
 }finally{await browser.close()}}finally{
 if(host)await new Promise(resolve=>host.close(resolve))
 service?.close();accounts.close()
 for(const f of await readdir(dir)){
  assert.match(f,/^(mojing-beta|invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
  await unlink(join(dir,f))
 }
 await rmdir(dir)
}
