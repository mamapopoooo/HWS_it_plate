import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import { once } from 'node:events'
import express from 'express'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {createRequire} from 'node:module'
import {createOwnedFriendlyV8Views} from './six-friendly-owned-v8.mjs'
import {boundFriendlyPath,bindFriendlyShell,friendlySameTabPage} from './six-friendly-same-tab.mjs'
import Database from 'better-sqlite3'
import { createFriendlyRouter } from '../../candidates/friendly-pvp/friendly-http-router.mjs'
import { createFriendlyPvpService } from '../../candidates/friendly-pvp/friendly-pvp-service.mjs'
import { createFriendlyDatabaseAdapter } from '../../candidates/friendly-pvp/database-adapter.mjs'

assert.equal(process.platform,'win32')
const [phase,directory]=process.argv.slice(2)
const withDisplay=process.env.MOJING_CANDIDATE_OWNED_DISPLAY==='1'
// An independent opt-in only for two synthetic, room-bound Edge tabs.
const sameTab=withDisplay&&process.env.MOJING_CANDIDATE_SAME_TAB==='1'
if(!phase){
 const directory=mkdtempSync(join(tmpdir(),'mojing-own-team-turn-'))
 try{
  const results=['prepare','resume'].map(phase=>{
   const cp=spawnSync(process.execPath,[fileURLToPath(import.meta.url),phase,directory],{encoding:'utf8',timeout:withDisplay?50000:15000})
   assert.equal(cp.status,0,cp.stderr)
   if(withDisplay)for(const line of cp.stdout.split(/\r?\n/))if(line.startsWith("PASS Windows"))console.log(line)
   return JSON.parse(cp.stdout.trim().split(/\r?\n/).at(-1))
  })
  const [before,after]=results
  assert.notEqual(before.pid,after.pid)
  assert.equal(before.battleId,after.battleId)
  assert.equal(before.deadline,after.deadline)
  assert.equal(after.seq,1);assert.deepEqual(before.speedOrder,after.speedOrder)
  console.log('PASS Windows two real host processes: distinct selected owned teams, same-turn private drafts, first lock survives cold start, both confirms resolve once in speed order')
 }finally{
  for(const name of readdirSync(directory)){
   assert.match(name,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
   unlinkSync(join(directory,name))
  }
  rmdirSync(directory)
 }
}else{
 assert.ok(['prepare','resume'].includes(phase))
 process.env.PET_GARDEN_DB=':memory:'
 const {db,initDb}=await import('../../server/db.js')
 assert.ok(db.prepare('PRAGMA database_list').all().every(x=>!x.file))
 initDb()
 for(const [file,name] of [['migrate-v2','migrateV2'],['migrate-roster','migrateRoster']]){
  (await import('../../server/game/'+file+'.js'))[name]()
 }
 db.exec("INSERT INTO classes(id,name) VALUES ('fixture','Synthetic'); CREATE TABLE qa_study_balance(actor TEXT PRIMARY KEY,coins INT)")
 const actors=['A','B'], pets=actor=>Array.from({length:4},(_,i)=>'private-'+actor+'-'+i)
 const profiles=new Map(), selected=new Map(), catalog=new Map()
 const names=['luwu','yingzhao','zheng'], variants=new Map(), versions=new Map()
 for(const art of names){
  const bytes=readFileSync(new URL('../../public/pets/'+art+'/form1.webp',import.meta.url))
  const variant=createHash('sha256').update(bytes).digest('hex')
  variants.set(variant,{art,bytes});versions.set(art,variant)
 }
 const readPortrait=id=>variants.has(id)?{kind:'webp',bytes:variants.get(id).bytes}:null
 const variantOf=(name,art)=>({name,art,variant:versions.get(art)})
 const original=variantOf('Fictional Pet A 0','luwu'),replacement=variantOf('Refreshed Pet A Zero','zheng')
 const arena=withDisplay?createOwnedFriendlyV8Views({catalog,readPortrait}):null
 for(const [n,id] of actors.entries()){
  db.prepare("INSERT INTO users(id,username,role,is_guest,grade,class_id_ref,password_hash,game_points) VALUES(?,?,'student',0,7,'fixture','',10)").run(id,id)
  db.prepare("INSERT INTO students(id,student_no,name,grade,class_id) VALUES(?,?,'Fictional',7,'fixture')").run(id,id)
  db.prepare("INSERT INTO qa_study_balance VALUES (?,5)").run(id)
  for(const [i,pet] of pets(id).entries()){
   const template='approved-'+id+'-'+i
   db.prepare("INSERT INTO pets_template(id,name,element,role,is_active) VALUES (?,'Fictional','fixture','fixture',1)").run(template)
   db.prepare('INSERT INTO player_pets(id,user_id,template_id) VALUES (?,?,?)').run(pet,id,template)
   profiles.set(template,{approved:true,hp:80,speed:10*(i+1)+n,skills:['hit'],speciesKey:template})
   catalog.set(template,variantOf('Fictional Pet '+id+' '+i,names[(i+n)%names.length]))
  }
  selected.set(id,phase==='prepare'?pets(id).slice(0,3):pets(id).slice(1,4))
 }
 const changes=()=>db.prepare('SELECT total_changes()').pluck().get()
 const before=changes()
 const adapter=createFriendlyDatabaseAdapter(db,{
  enabled:true,campusId:'fixture-campus',termId:'fixture-term',
  authenticatedSubject:req=>actors.includes(req.headers.authorization)?{id:req.headers.authorization}:null,
  accountActive:id=>actors.includes(id),
  readClassScope:id=>id==='fixture'?{allowed:true,campusId:'fixture-campus',termId:'fixture-term'}:null,
  readVisibleContact:({actor,code})=>code==='QA-FRIEND-VISIBLE'&&(actor==='A'||sameTab&&actor==='B')?(actor==='A'?'B':'A'):null,
  readSelectedOwnedIds:id=>selected.get(id),readApprovedProfile:id=>profiles.get(id),
  readInstallation:()=>({installed:true,ready:true,approved:true}),
 })
 if(withDisplay&&phase==='resume')catalog.set('approved-A-0',replacement)
 const flow=createFriendlyPvpService({
  enabled:true,directory,mapVersion:withDisplay?'human-pvp-qa-maps-v3':'fixture-map',...adapter,
  ...(withDisplay?{approvedDisplay:{catalog,variants,available:id=>!!readPortrait(id)}}:{}) ,
  allowOrigin:req=>req.headers.origin==='http://'+req.headers.host,
  allowNewRoom:(sender,recipient)=>adapter.lookupContact(sender,'QA-FRIEND-VISIBLE')===recipient,
 })
 const hostApp=express()
 const candidate=createFriendlyRouter({pilotApproved:true,service:flow,capability:adapter.capability})
 hostApp.use('/friendly',candidate)
 if(sameTab)hostApp.get('/invite-lobby',(_req,res)=>{
  const html=readFileSync(new URL('./six-friendly-lobby.html',import.meta.url),'utf8').replace('href="/pvp"','href="/pvp/same-tab"')
  res.set('Cache-Control','private, no-store').type('html').send(html)
 })
 const roomJson=express.json({limit:'4kb'})
 hostApp.use('/pvp',(req,res,next)=>{
  if(!sameTab||req.method!=='POST'||!['/draft','/confirm'].includes(req.path)||req.query.battle===undefined)return next()
  void (async()=>{
   const current=await flow.handle({method:'GET',path:'/snapshot',context:req})
   if(current.status!==200)return res.status(current.status).json(current.value)
   const bound=boundFriendlyPath(new URL(req.originalUrl,'http://127.0.0.1'))
   if(!bound||bound!==current.value.battleId)return res.status(409).json({code:'FRIENDLY_ROOM_CHANGED'})
   if(!req.is('application/json'))return res.status(415).json({code:'JSON_REQUIRED'})
   return roomJson(req,res,error=>{
    if(error)return next(error)
    if(req.body?.battleId!==bound)return res.status(409).json({code:'FRIENDLY_ROOM_CHANGED'})
    return candidate(req,res,next)
   })
  })().catch(next)
 })
 hostApp.use(async(req,res)=>{
  let raw='';for await(const part of req)raw+=part
  if(sameTab&&req.url.startsWith('/pvp/')){
   const url=new URL(req.url,'http://127.0.0.1')
   if(url.pathname==='/pvp/same-tab'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'})
    return res.end(friendlySameTabPage())
   }
   if(url.pathname==='/pvp/binding'||url.searchParams.has('battle')){
    const reply=(status,value)=>{
     res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'})
     return res.end(JSON.stringify(value))
    }
    const current=await flow.handle({method:'GET',path:'/snapshot',context:req})
    if(current.status!==200)return reply(current.status,current.value)
    const binding=current.value.displayBinding
    if(req.method==='GET'&&url.pathname==='/pvp/binding')return reply(200,{battleId:binding.battleId})
    const bound=boundFriendlyPath(url)
    if(!bound||bound!==binding.battleId)return reply(409,{code:'FRIENDLY_ROOM_CHANGED'})
    const path=url.pathname.slice(4)
    if(req.method==='GET'){
     if(path==='/snapshot')return reply(200,current.value)
     if(path==='/arena-state'){
      const frame=arena.project(current.value,binding)
      return frame?reply(200,{...frame,battleId:bound}):reply(503,{code:'FRIENDLY_DISPLAY_UNAVAILABLE'})
     }
     if(path==='/room'||path==='/arena'){
      const html=path==='/room'?arena.shellFor(binding):arena.boardFor(binding)
      res.writeHead(html?200:503,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'})
      return res.end(html&&path==='/room'?bindFriendlyShell(html,bound):html??'')
     }
    }
    if(req.method==='POST'&&(path==='/draft'||path==='/confirm')){
     const body=raw?JSON.parse(raw):null
     if(body?.battleId!==bound)return reply(409,{code:'FRIENDLY_ROOM_CHANGED'})
     const result=await flow.handle({method:req.method,path,context:req,body})
     return reply(result.status,result.value)
    }
    return reply(404,{code:'FRIENDLY_ROOM_NOT_FOUND'})
   }
  }
  if(withDisplay&&req.method==='GET'&&['/pvp','/pvp/arena','/pvp/arena-state'].includes(req.url)){
   const projected=await flow.handle({method:'GET',path:'/snapshot',context:req})
   if(projected.status!==200){res.writeHead(projected.status);return res.end()}
   const {displayBinding}=projected.value
   if(req.url==='/pvp/arena-state'){
    const frame=arena.project(projected.value,displayBinding)
    res.writeHead(frame?200:503,{'Content-Type':'application/json'});return res.end(JSON.stringify(frame))
   }
   const html=req.url==='/pvp'?arena.shellFor(displayBinding):arena.boardFor(displayBinding)
   res.writeHead(html?200:503,{'Content-Type':'text/html; charset=utf-8'});return res.end(html??'')
  }
  const path=withDisplay&&req.url.startsWith('/pvp/')?req.url.slice(4):req.url
  const answer=await flow.handle({method:req.method,path,context:req,body:raw?JSON.parse(raw):undefined})
  res.writeHead(answer.status,{'Content-Type':'application/json','Cache-Control':'private, no-store'})
  res.end(JSON.stringify(answer.value))
 })
 const host=hostApp.listen(0,'127.0.0.1')
 await once(host,'listening')
 const origin='http://127.0.0.1:'+host.address().port
 const call=async(id,path,body)=>{
  const r=await fetch(origin+'/friendly'+path,{headers:{Authorization:id,Origin:origin,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const value=await r.json()
  assert.doesNotMatch(JSON.stringify(value),/private-/)
  return {status:r.status,value}
 }
 async function inviteInWindows(sender,recipient,afterSend){
  const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']})
  const clients=[]
  const error=[]
  try{
   for(const [i,id] of [sender,recipient].entries()){
    const context=await browser.newContext({viewport:{width:i?390:1280,height:850},extraHTTPHeaders:{Authorization:id}})
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort())
    const page=await context.newPage();page.on('pageerror',e=>error.push(e.message))
    clients.push(page)
    await page.goto(origin+'/invite-lobby')
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),i?390:1280)
   }
   const [a,b]=clients
   await a.locator('#code').fill('QA-FRIEND-VISIBLE')
   const sent=a.waitForResponse(r=>r.url()===origin+'/friendly/invite'&&r.request().method()==='POST')
   await a.locator('#send button').click()
   const response=await sent;assert.equal(response.status(),201)
   const invitation=await response.json()
   await afterSend(invitation)
   const accepted=b.waitForResponse(r=>r.url()===origin+'/friendly/accept'&&r.request().method()==='POST')
   await b.locator('#invites li .buttons button').first().press('Enter')
   const result=await accepted;assert.equal(result.status(),200)
   const room=await result.json()
   for(const page of clients){
    await page.locator('#enter').waitFor()
    await page.locator('#enter').click()
    await page.locator('#room iframe[data-battle="'+room.battleId+'"]').waitFor()
    assert.equal(new URL(page.url()).pathname,'/pvp/same-tab')
   }
   assert.deepEqual(error,[])
   console.log('PASS Windows Edge 1280/390 invitation lobby: typed code, recipient keyboard acceptance, both enter the same candidate room')
  }finally{await browser.close()}
 }
 const snap=async id=>{
  const r=await call(id,'/snapshot');assert.equal(r.status,200);return r.value
 }
 const info=(s,rest)=>({battleId:s.battleId,turn:s.turn,revision:s.own.revision,...rest})
 async function openSameTab(old){
  const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']})
  const clients=[]
  try{
   for(const [i,id] of actors.entries()){
    const context=await browser.newContext({viewport:{width:i?390:1280,height:850},extraHTTPHeaders:{Authorization:id}})
    const page=await context.newPage(), errors=[], consoleErrors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',msg=>{
     if(msg.type()!=='error')return
     const url=msg.location().url
     if(!url.startsWith(origin+'/pvp/')||!url.endsWith('?battle='+old.battleId)||!msg.text().includes('409'))
      consoleErrors.push(msg.text())
    })
    const c={id,page,errors,consoleErrors,newCalls:0,allowNew:false,holdOld:false}
    const oldResponse=await fetch(origin+'/pvp/arena-state?battle='+old.battleId,{headers:{Authorization:id}})
    assert.equal(oldResponse.status,200);const oldFrame=await oldResponse.json()
    assert.equal(oldFrame.seq,0);assert.equal(oldFrame.turn,1)
    c.oldFrame=oldFrame
    await context.route('**/*',async route=>{
     if(!route.request().url().startsWith(origin+'/'))return route.abort()
     const url=new URL(route.request().url())
     if(url.pathname==='/pvp/arena-state'){
      if(url.searchParams.get('battle')===old.battleId){
       if(c.holdOld){
        c.releaseOld??=Promise.withResolvers()
        await c.releaseOld.promise
        return route.fulfill({json:oldFrame}).catch(()=>{})
       }
      }else{
       ++c.newCalls
       if(!c.allowNew)return route.fulfill({json:oldFrame})
      }
     }
     return route.continue()
    })
    clients.push(c)
    await page.goto(origin+'/pvp/same-tab')
    const board=page.frameLocator('#room iframe').frameLocator('#authoritative-arena')
    await board.locator('#arena[data-committed-seq="0"]').waitFor()
    assert.equal(await page.locator('#room iframe').getAttribute('data-battle'),old.battleId)
    c.holdOld=true
    for(let attempt=0;attempt<16&&!c.releaseOld;attempt++)await new Promise(ok=>setTimeout(ok,125))
    assert.ok(c.releaseOld,'old room has one pending response before the switch')
   }
   return {
    async verify(a,b){
     assert.deepEqual([a.side,b.side],['enemy','player'])
     assert.ok([a,b].every(s=>s.turn===1&&s.seq===0&&!s.own.locked&&s.own.actions.length===0))
     assert.notEqual(a.battleId,old.battleId)
     assert.notDeepEqual(a.displayBinding.displaySpecies,old.displayBinding.displaySpecies)
     for(const c of clients){
      const {page}=c
      await page.locator('#room iframe[data-battle="'+a.battleId+'"]').waitFor()
      const shell=page.frameLocator('#room iframe'), board=shell.frameLocator('#authoritative-arena')
      await board.locator('#arena').waitFor({state:'attached'})
      for(let attempt=0;attempt<16&&!c.newCalls;attempt++)await new Promise(ok=>setTimeout(ok,125))
      assert.ok(c.newCalls>0&&c.releaseOld,'both the late frame and current-room poll were exercised')
      c.releaseOld.resolve()
      assert.equal(await board.locator('#arena[data-committed-seq]').count(),0)
      c.allowNew=true
      await board.locator('#arena[data-committed-seq="0"]').waitFor()
      assert.equal(await board.locator('#arena .pet .standee img').count(),6)
      assert(await board.locator('#arena .pet .standee img').evaluateAll(async rows=>{await Promise.all(rows.map(x=>x.decode()));return rows.every(x=>x.naturalWidth>100)}))
      for(const row of a.displayBinding.frozenDisplay)assert((await board.locator('body').innerText()).includes(row.name))
      assert(!(await board.locator('body').innerText()).includes(old.displayBinding.frozenDisplay[0].name))
      assert.equal(await shell.locator('#confirm').isDisabled(),true)
      assert.equal(await board.locator('#arena-picker').isHidden(),true)
      assert.equal(await board.locator('.side[data-pvp-relation="ally"]').evaluate(n=>n.classList.contains('enemy')),c.id==='A')
      assert.deepEqual(c.errors,[]);assert.deepEqual(c.consoleErrors,[])
     }
     const prev=await fetch(origin+'/pvp/arena-state?battle='+old.battleId,{headers:{Authorization:'A'}})
     assert.equal(prev.status,409)
     for(const battle of [old.battleId,a.battleId]){
      const obsolete=await fetch(origin+'/pvp/confirm?battle='+battle,{
       method:'POST',headers:{Authorization:'A',Origin:origin,'Content-Type':'application/json'},
       body:JSON.stringify(info(old,{requestId:'second-room-obsolete-confirm'})),
      })
      assert.equal(obsolete.status,409)
     }
     assert.equal((await snap('A')).seq,0)
     console.log('PASS Windows Edge same-tab 1280/390: opposite seats, new frozen roster at identical turn 1/seq 0, in-flight old frame and injected old room packet discarded')
    },
    async clickRound(a,b){
     const confirmed=[]
     for(const [c,snapshot] of [[clients[0],a],[clients[1],b]]){
      const {id,page}=c, own=snapshot.side==='player'?'left':'right', foe=own==='left'?'right':'left'
      const shell=page.frameLocator('#room iframe'), board=shell.frameLocator('#authoritative-arena')
      const figure=alias=>board.locator('#arena .pet[data-public-id="'+alias+'"]')
      const standee=alias=>figure(alias).locator('.standee')
      const picker=board.locator('#arena-picker')
      const responseFor=path=>page.waitForResponse(r=>{
       const url=new URL(r.url())
       return r.request().method()==='POST'&&url.pathname==='/pvp/'+path&&url.searchParams.get('battle')===a.battleId
      },{timeout:7000})
      for(let i=1;i<=3;i++){
       const actor=standee(own+'-'+i), target=standee(foe+'-'+i)
       await actor.waitFor()
       assert.equal(await target.isDisabled(),true,'foe is not selectable as an actor')
       if(i===1) {
        const box=await target.boundingBox()
        assert.ok(box)
        await page.mouse.click(box.x+box.width/2,box.y+box.height/2)
        assert.equal(await picker.isHidden(),true)
       }
       await actor.click({timeout:5000})
       const skill=picker.locator('[data-skill="hit"]')
       await skill.waitFor({timeout:5000})
       if(id==='B'&&i===3)await skill.press('Enter')
       else await skill.click()
       await figure(foe+'-'+i).and(board.locator('.arena-pick-ready')).waitFor({timeout:5000})
       assert.equal(await actor.isDisabled(),true,'allied pet is not a valid hit target')
       const saved=responseFor('draft')
       if(id==='B'&&i===3)await target.press('Enter')
       else await target.click({timeout:5000})
       assert.equal((await saved).status(),200)
       const draft=await snap(id)
       assert.deepEqual(draft.own.actions,actionFor(snapshot).slice(0,i))
      }
      const ready=await snap(id)
      assert.equal(ready.turn,1);assert.equal(ready.seq,0)
      assert.equal(ready.own.locked,false);assert.ok(Date.now()<ready.deadline)
      await shell.locator('#locks').filter({hasText:'我方草稿已保存，尚未确认'}).waitFor()
      await shell.locator('#round-rules').filter({hasText:'未确认的一方待命'}).waitFor()
      assert.equal(await shell.locator('#submission-help').textContent(),'选技能和目标只会保存草稿。选好所有存活灵宠后，点「确认本轮」才算提交。')
      const submitting=responseFor('confirm')
      await shell.locator('#confirm').click({timeout:5000})
      const submitted=await submitting
      assert.equal(submitted.status(),200)
      const packet=submitted.request().postDataJSON(), receipt=await submitted.json()
      assert.equal(packet.battleId,a.battleId);assert.equal(packet.turn,1)
      assert.equal(packet.revision,ready.own.revision);assert.equal(receipt.seq,id==='A'?0:1)
      confirmed.push([id,packet,receipt])
      if(id==='A'){
       const [left,right]=await Promise.all(actors.map(snap))
       assert.ok(left.own.locked&&right.opponentLocked&&!right.own.locked)
       assert.equal(left.seq,0);assert.equal(right.seq,0);assert.equal(right.last,null)
       await shell.locator('#locks').filter({hasText:'我方已确认 · 等待对方确认'}).waitFor()
       assert.equal(await shell.locator('#confirm').textContent(),'本轮已确认')
       assert.equal(await shell.locator('#confirm').isDisabled(),true)
      }
     }
     for(const [id,packet,receipt] of confirmed){
      const duplicate=await call(id,'/confirm',packet)
      assert.deepEqual(duplicate,{status:200,value:receipt})
     }
     for(const c of clients){
      const board=c.page.frameLocator('#room iframe').frameLocator('#authoritative-arena')
      await board.locator('#arena[data-committed-seq="1"]').waitFor({timeout:7000})
      assert.deepEqual(c.errors,[]);assert.deepEqual(c.consoleErrors,[])
     }
     console.log('PASS Windows Edge second-room UI: 6 own pet clicks, 6 target selections including keyboard, actual A/B confirms (first waits), captured retries stable')
    },
    async cold(seq){
     for(const c of clients){
      await c.page.addInitScript(()=>{
       window.candidateSawReplay=false
       new MutationObserver(changes=>{
        if(changes.some(change=>change.attributeName==='data-fx-stage'))window.candidateSawReplay=true
       }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-fx-stage']})
      })
      await c.page.reload()
      const board=c.page.frameLocator('#room iframe').frameLocator('#authoritative-arena')
      await board.locator('#arena[data-committed-seq="'+seq+'"]').waitFor()
      assert.equal(await board.locator('body').evaluate(()=>window.candidateSawReplay),false)
      assert.deepEqual(c.errors,[]);assert.deepEqual(c.consoleErrors,[])
     }
     console.log('PASS Windows Edge cold reload in second room at seq 1: no old action animation, one durable confirm commit, no page or unexpected console errors')
    },
    async close(){for(const c of clients)c.releaseOld?.resolve();await browser.close()}
   }
  }catch(e){for(const c of clients)c.releaseOld?.resolve();await browser.close();throw e}
 }
 const invite={recipientCode:'QA-FRIEND-VISIBLE'}
 const actionFor=s=>s.state.pets.filter(p=>p.side===s.side).map((p,i)=>({
  actor:p.id,move:'hit',target:s.state.pets.filter(q=>q.side!==s.side).at(i).id,
 }))
 try{
  if(phase==='prepare'){
   const a=pets('A'),b=pets('B')
   selected.set('A',[a[0],a[0],a[1]])
   assert.equal((await call('A','/invite',invite)).status,409)
   selected.set('A',[a[0],a[2],a[3]])
   if(withDisplay){
    const old=catalog.get('approved-A-0')
    catalog.delete('approved-A-0')
    assert.equal((await call('A','/invite',invite)).status,409)
    catalog.set('approved-A-0',old)
   }
   async function afterSend(sent){
    const accept={inviteId:sent.inviteId}
    if(withDisplay)catalog.set('approved-A-0',replacement)
    selected.set('A',a.slice(1,4))
    selected.set('B',[b[0],b[1],a[0]])
    assert.equal((await call('B','/accept',accept)).status,409)
    selected.set('B',b.slice(1,4))
    return accept
   }
   if(sameTab)await inviteInWindows('A','B',afterSend)
   else{
    const sent=await call('A','/invite',invite);assert.equal(sent.status,201)
    const accept=await afterSend(sent.value)
    assert.equal((await call('B','/accept',accept)).status,200)
   }
   selected.set('B',b.slice(0,3))
   const [left,right]=await Promise.all(actors.map(snap))
   assert.equal(left.battleId,right.battleId);assert.equal(left.deadline,right.deadline)
   assert.deepEqual([left.side,right.side],['player','enemy'])
   assert.deepEqual(left.state.pets.map(p=>p.speed),[10,30,40,21,31,41])
   if(withDisplay){
    const expected=['approved-A-0','approved-A-2','approved-A-3','approved-B-1','approved-B-2','approved-B-3']
    assert.deepEqual(left.displayBinding.displaySpecies,expected);assert.deepEqual(left.displayBinding,right.displayBinding)
    assert.deepEqual(left.displayBinding.frozenDisplay[0],{actor:'player-1',...original})
    const saved=variants.get(original.variant)
    variants.delete(original.variant)
    assert.equal((await call('A','/snapshot')).value.code,'FRIENDLY_DISPLAY_UNAVAILABLE')
    variants.set(original.variant,saved)
    const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
    const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking']})
    try{
     for(const [i,id] of actors.entries()){
      const ctx=await browser.newContext({viewport:{width:i?390:1280,height:850},extraHTTPHeaders:{Authorization:id}})
      try{
       await ctx.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort())
       const page=await ctx.newPage(), errors=[]
       page.on('pageerror',e=>errors.push(e.message))
       await page.goto(origin+'/pvp')
       const frame=page.frameLocator('iframe')
       await frame.locator('#arena[data-committed-seq="0"]').waitFor()
       const imgs=frame.locator('#arena .pet .standee img')
       assert.equal(await imgs.count(),6)
       assert(await imgs.evaluateAll(async rows=>{await Promise.all(rows.map(x=>x.decode()));return rows.every(x=>x.naturalWidth>100)}))
       for(const row of left.displayBinding.frozenDisplay)assert((await frame.locator('body').innerText()).includes(row.name))
       assert.deepEqual(errors,[])
      }finally{await ctx.close()}
     }
     console.log('PASS Windows Edge 1280/390 formal candidate: both frozen teams; six real WebP sprites decoded')
    }finally{await browser.close()}
   }
   const lefts=actionFor(left), rights=actionFor(right)
   assert.equal((await call('A','/draft',info(left,{actions:rights}))).value.code,'INVALID_ACTOR_OR_MOVE')
   assert.equal((await call('B','/draft',info(right,{actions:lefts}))).value.code,'INVALID_ACTOR_OR_MOVE')
   const results=await Promise.all([call('A','/draft',info(left,{actions:lefts})),call('B','/draft',info(right,{actions:rights}))])
   assert.deepEqual(results.map(r=>r.status),[200,200])
   const draft=await Promise.all(actors.map(snap))
   assert.deepEqual(draft.map(s=>s.own.actions),[lefts,rights])
   for(const action of rights)assert.ok(!JSON.stringify(draft[0]).includes(JSON.stringify(action)))
   for(const action of lefts)assert.ok(!JSON.stringify(draft[1]).includes(JSON.stringify(action)))
   assert.ok(draft.every(s=>s.seq===0&&s.last===null&&s.turn===1&&!s.opponentLocked))
   const hold=await call('A','/confirm',info(draft[0],{requestId:'same-round-a'}))
   assert.equal(hold.status,200);assert.equal(hold.value.seq,0)
   const locked=await snap('B');assert.equal(locked.opponentLocked,true)
   assert.equal(locked.last,null);assert.deepEqual(locked.own.actions,rights)
   assert.equal(changes(),before)
   console.log(JSON.stringify({pid:process.pid,battleId:left.battleId,deadline:left.deadline,speedOrder:['enemy-3','player-3','enemy-2','player-2','enemy-1','player-1']}))
  }else{
   const [left,right]=await Promise.all(actors.map(snap))
   assert.equal(left.turn,1);assert.equal(right.turn,1);assert.equal(right.seq,0)
   if(withDisplay){
    assert.deepEqual(left.displayBinding.displaySpecies,['approved-A-0','approved-A-2','approved-A-3','approved-B-1','approved-B-2','approved-B-3'])
    assert.deepEqual(left.displayBinding,right.displayBinding)
    assert.deepEqual(left.displayBinding.frozenDisplay[0],{actor:'player-1',...original})
    const boards=await Promise.all(actors.map(id=>fetch(origin+'/pvp/arena',{headers:{Authorization:id}}).then(r=>r.text())))
    for(const cold of boards){
     assert(cold.includes(original.name));assert(!cold.includes(replacement.name))
     const sprites=JSON.parse(/^const sprites=(.+);$/m.exec(cold)[1])
     assert.equal(sprites.p1.url,'data:image/webp;base64,'+variants.get(original.variant).bytes.toString('base64'))
    }
   }
   assert.equal(left.own.locked,true);assert.equal(right.own.locked,false)
   assert.equal(left.battleId,right.battleId);assert.equal(left.deadline,right.deadline)
   assert.deepEqual(left.own.actions,actionFor(left));assert.deepEqual(right.own.actions,actionFor(right))
   let tab
   if(sameTab)tab=await openSameTab(left)
   try{
   const first=await call('A','/confirm',info(left,{requestId:'same-round-a'}))
   assert.equal(first.status,200);assert.equal(first.value.seq,0)
   const packet=info(right,{requestId:'same-round-b'})
   const results=await Promise.all([call('B','/confirm',packet),call('B','/confirm',packet)])
   assert.deepEqual(results[0],results[1]);assert.equal(results[0].status,200);assert.equal(results[0].value.seq,1)
   const settled=await Promise.all(actors.map(snap))
   assert.deepEqual(settled[0].last,settled[1].last)
   assert.equal(settled[0].last.reason,'confirmed')
   const room=new Database(join(directory,'room-'+right.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
   try{assert.equal(room.prepare('SELECT count(*) FROM round_commits').pluck().get(),1)}finally{room.close()}
   assert.deepEqual([settled[0].mode,settled[0].ranked,settled[0].rewardEnabled],['friendly',false,false])
   assert.equal(changes(),before)
   if(withDisplay){
    let ended=settled[0]
    while(!ended.outcome){
     for(const id of actors){
      const s=await snap(id), target=s.state.pets.find(x=>x.side!==s.side&&x.hp>0)
      const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({actor:p.id,move:'hit',target:target.id}))
      assert.equal((await call(id,'/draft',info(s,{actions}))).status,200)
      const ready=await snap(id)
      assert.equal((await call(id,'/confirm',info(ready,{requestId:'catalog-'+id+'-'+s.turn}))).status,200)
     }
     ended=await snap('A')
    }
    selected.set('A',pets('A').slice(0,3))
    if(sameTab)selected.set('B',pets('B').slice(0,3))
    const next=await call(sameTab?'B':'A','/invite',invite);assert.equal(next.status,201)
    assert.equal((await call(sameTab?'A':'B','/accept',{inviteId:next.value.inviteId})).status,200)
    const [a,b]=await Promise.all(actors.map(snap))
    assert.notEqual(a.battleId,left.battleId);assert.deepEqual(a.displayBinding,b.displayBinding)
    const changedSlot=sameTab?'enemy-1':'player-1'
    assert.deepEqual(a.displayBinding.frozenDisplay.find(x=>x.actor===changedSlot),{actor:changedSlot,...replacement})
    if(sameTab){
     await tab.verify(a,b)
     await tab.clickRound(a,b)
     const room=new Database(join(directory,'room-'+a.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
     try{assert.equal(room.prepare('SELECT count(*) FROM round_commits').pluck().get(),1)}finally{room.close()}
     await tab.cold(1)
    }
    const nextBoards=await Promise.all(actors.map(id=>fetch(origin+'/pvp/arena',{headers:{Authorization:id}}).then(r=>r.text())))
    for(const board of nextBoards){
     assert(board.includes(replacement.name));assert(!board.includes(original.name))
     const sprites=JSON.parse(/^const sprites=(.+);$/m.exec(board)[1])
     assert.equal(sprites[sameTab?'e1':'p1'].url,'data:image/webp;base64,'+variants.get(replacement.variant).bytes.toString('base64'))
    }
    console.log('PASS Windows cold old room keeps frozen name/art after live catalogue update; new room uses updated immutable variant')
   }
   console.log(JSON.stringify({pid:process.pid,battleId:right.battleId,deadline:right.deadline,seq:settled[0].seq,speedOrder:settled[0].last.events.map(e=>e.actor)}))
   }finally{await tab?.close()}
  }
 }finally{await new Promise(ok=>host.close(ok));flow.close();db.close()}
}
