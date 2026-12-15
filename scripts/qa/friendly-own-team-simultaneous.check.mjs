import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {createRequire} from 'node:module'
import {createOwnedFriendlyV8Views} from './six-friendly-owned-v8.mjs'
import Database from 'better-sqlite3'
import { createFriendlyPvpService } from '../../candidates/friendly-pvp/friendly-pvp-service.mjs'
import { createFriendlyDatabaseAdapter } from '../../candidates/friendly-pvp/database-adapter.mjs'

assert.equal(process.platform,'win32')
const [phase,directory]=process.argv.slice(2)
const withDisplay=process.env.MOJING_CANDIDATE_OWNED_DISPLAY==='1'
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
  readVisibleContact:({actor,code})=>actor==='A'&&code==='QA-FRIEND-VISIBLE'?'B':null,
  readSelectedOwnedIds:id=>selected.get(id),readApprovedProfile:id=>profiles.get(id),
  readInstallation:()=>({installed:true,ready:true,approved:true}),
 })
 if(withDisplay&&phase==='resume')catalog.set('approved-A-0',replacement)
 const flow=createFriendlyPvpService({
  enabled:true,directory,mapVersion:withDisplay?'human-pvp-qa-maps-v3':'fixture-map',...adapter,
  ...(withDisplay?{approvedDisplay:{catalog,variants,available:id=>!!readPortrait(id)}}:{}) ,
  allowOrigin:req=>req.headers.origin==='http://'+req.headers.host,
 })
 const host=createServer(async(req,res)=>{
  let raw='';for await(const part of req)raw+=part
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
 }).listen(0,'127.0.0.1')
 await once(host,'listening')
 const origin='http://127.0.0.1:'+host.address().port
 const call=async(id,path,body)=>{
  const r=await fetch(origin+path,{headers:{Authorization:id,Origin:origin},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const value=await r.json()
  assert.doesNotMatch(JSON.stringify(value),/private-/)
  return {status:r.status,value}
 }
 const snap=async id=>{
  const r=await call(id,'/snapshot');assert.equal(r.status,200);return r.value
 }
 const info=(s,rest)=>({battleId:s.battleId,turn:s.turn,revision:s.own.revision,...rest})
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
   const sent=await call('A','/invite',invite);assert.equal(sent.status,201)
   const accept={inviteId:sent.value.inviteId}
   if(withDisplay)catalog.set('approved-A-0',replacement)
   selected.set('A',a.slice(1,4))
   selected.set('B',[b[0],b[1],a[0]])
   assert.equal((await call('B','/accept',accept)).status,409)
   selected.set('B',b.slice(1,4))
   assert.equal((await call('B','/accept',accept)).status,200)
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
    const next=await call('A','/invite',invite);assert.equal(next.status,201)
    assert.equal((await call('B','/accept',{inviteId:next.value.inviteId})).status,200)
    const [a,b]=await Promise.all(actors.map(snap))
    assert.notEqual(a.battleId,left.battleId);assert.deepEqual(a.displayBinding,b.displayBinding)
    assert.deepEqual(a.displayBinding.frozenDisplay[0],{actor:'player-1',...replacement})
    const nextBoards=await Promise.all(actors.map(id=>fetch(origin+'/pvp/arena',{headers:{Authorization:id}}).then(r=>r.text())))
    for(const board of nextBoards){
     assert(board.includes(replacement.name));assert(!board.includes(original.name))
     const sprites=JSON.parse(/^const sprites=(.+);$/m.exec(board)[1])
     assert.equal(sprites.p1.url,'data:image/webp;base64,'+variants.get(replacement.variant).bytes.toString('base64'))
    }
    console.log('PASS Windows cold old room keeps frozen name/art after live catalogue update; new room uses updated immutable variant')
   }
   console.log(JSON.stringify({pid:process.pid,battleId:right.battleId,deadline:right.deadline,seq:settled[0].seq,speedOrder:settled[0].last.events.map(e=>e.actor)}))
  }
 }finally{await new Promise(ok=>host.close(ok));flow.close();db.close()}
}
