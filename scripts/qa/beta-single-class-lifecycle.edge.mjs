import assert from 'node:assert/strict'
import {generateKeyPairSync,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL,fileURLToPath} from 'node:url'

if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1')throw Error('Disabled by default')
const root=fileURLToPath(new URL('../../',import.meta.url)), dataArg=process.argv[2]

const require=createRequire(join(root,'package.json'))
const express=require('express'),DB=require('better-sqlite3')
const fromRoot=p=>import(pathToFileURL(join(root,p)).href)
const [{openBetaAccounts},{openBetaCollectibles},{openClassGameSwitch},{archiveBetaCold,restoreBetaCold,verifyBetaRestore},{createFriendlyPvpService},{createFriendlyRouter}]=await Promise.all([
 'candidates/beta/beta-accounts.mjs','candidates/beta/beta-collectibles.mjs','candidates/beta/class-game-switch.mjs','candidates/beta/beta-cold-snapshot.mjs',
 'candidates/friendly-pvp/friendly-pvp-service.mjs','candidates/friendly-pvp/friendly-http-router.mjs'
].map(fromRoot))
const names=['LifeAlpha','LifeBravo','LifeCharlie','LifeDelta']
const catalog={pet:new Set(['qa-pet']),skin:new Set(['qa-skin'])}
const scope={allowed:true,campusId:'Life-QA',termId:'Life-QA',classId:'A'}
const page='<!doctype html><meta charset=utf-8><button id=check>Check admission</button><output id=state></output><script>document.querySelector("#check").onclick=async()=>{const t=sessionStorage.getItem("beta"); const r=await fetch("/beta/status",{cache:"no-store",headers:t?{Authorization:"Bearer "+t}:{}});document.querySelector("#state").textContent=r.status===401?"Sign in required":(await r.json()).open?"Open":"Closed"}</script>'
if(dataArg){
 if(typeof process.send!=='function'||basename(dataArg)!=='mojing-beta-data')throw Error('IPC-only synthetic child')
 const actual=await realpath(dataArg), temp=await realpath(tmpdir())
 const restored=process.argv[3]==='restored'
 const actualBase=restored?dirname(dirname(actual)):dirname(actual)
 const expected=restored?join(actualBase,'restored','mojing-beta-data'):join(actualBase,'mojing-beta-data')
 if(dirname(actualBase).toLowerCase()!==temp.toLowerCase()||!/^mojing-beta-single-entry-lifecycle-[A-Za-z0-9]+$/.test(basename(actualBase))||
    actual.toLowerCase()!==expected.toLowerCase()||
    !process.argv[4]||(await readFile(join(actualBase,'.synthetic-lifecycle-qa'),'utf8'))!==process.argv[4])throw Error('Only a fresh generated QA data directory is allowed')
 if(process.argv[3]==='restored')assert.equal(verifyBetaRestore(dataArg),3)
 let teacherActive=true
 const teacher=randomUUID(),ids=new Map(),gateDb=new DB(':memory:')
 const gate=openClassGameSwitch(gateDb,{enabled:true,readTeacherControl:(id,c)=>teacherActive&&id===teacher&&c==='A'?scope:null,readStudentScope:id=>[...ids.values()].includes(id)?scope:null})
 const file=join(dataArg,'mojing-beta.sqlite')
 const accounts=openBetaAccounts({file,enabled:true})
 const items=openBetaCollectibles({file,enabled:true,catalog})
 let origin
 const token=req=>req.get('authorization')?.replace(/^Bearer /,'')
 const subject=req=>accounts.read(token(req))?.id
 const ownOrigin=req=>req.get('origin')===origin
 const canAct=id=>gate.admit(id,()=>true)===true
 const roster=id=>[0,1,2].map(i=>({id:id+'-beta-pet-'+i,hp:40,max:40,shield:0,speed:60-i,skills:['hit']}))
 const service=createFriendlyPvpService({
  enabled:true,directory:dataArg,mapVersion:'beta-fixture',lookupSubject:subject,
  canPlay:id=>[...ids.values()].includes(id),lookupContact:(_,code)=>code==='LIFECYCLE-FRIEND-BRAVO'?ids.get(names[1]):null,
  allowNewRoom:(a,b)=>a===ids.get(names[0])&&b===ids.get(names[1]),allowOrigin:ownOrigin,allowNewAction:canAct,readOwnRoster:roster
 })
 const app=express()
 app.use(express.json({limit:'2kb'}))
 app.use((_q,r,n)=>{r.set('Cache-Control','private,no-store');n()})
 app.get('/',(_q,r)=>r.type('html').send(page))
 app.post('/beta/join',(req,res)=>{
  if(!ownOrigin(req)||!names.includes(req.body?.nickname))return res.sendStatus(403)
  const result=accounts.join(req.body.nickname)
  if(!result.account)return res.status(409).json(result)
  const {id,nickname}=result.account
  ids.set(nickname,id)
  if(nickname===names[0])items.grant({owner:id,grantKey:'life-starter-pet',kind:'pet',item:'qa-pet'})
  if(nickname===names[1])items.grant({owner:id,grantKey:'life-starter-skin',kind:'skin',item:'qa-skin'})
  return res.status(201).json(result)
 })
 app.get('/beta/status',(req,res)=>{const id=subject(req);return id?res.json({open:canAct(id)}):res.sendStatus(401)})
 app.put('/beta/teacher/:classId',(req,res)=>{
  if(!ownOrigin(req)||token(req)!==teacher)return res.sendStatus(403)
  const outcome=gate.set(teacher,req.params.classId,req.body?.open)
  return res.status(outcome.status).json(outcome.body)
 })
 app.use('/beta/friendly',createFriendlyRouter({pilotApproved:true,service,capability:({context})=>subject(context)?{status:200,value:{friendly:true}}:{status:401,value:null}}))
 const server=app.listen(0,'127.0.0.1');await once(server,'listening')
 origin='http://127.0.0.1:'+server.address().port
 process.on('message',async message=>{
  if(message==='fixture-revoke-teacher'){teacherActive=false;process.send({kind:'fixture-revoked'});return}
  if(message!=='stop')return
  await new Promise(resolve=>server.close(resolve))
  service.close();items.close();accounts.close();gateDb.close()
  process.disconnect()
 })
 process.send({origin,teacher,pid:process.pid})
}else{
 const pwRoot=process.env.MOJING_PLAYWRIGHT_ROOT
 if(!pwRoot)throw Error('Windows Playwright root required')
 const {chromium}=createRequire(join(pwRoot,'package.json'))('playwright-core')
 const base=await mkdtemp(join(tmpdir(),'mojing-beta-single-entry-lifecycle-'))
 const aDir=join(base,'mojing-beta-data'), restoreBase=join(base,'restored')
 const bDir=join(restoreBase,'mojing-beta-data'),archive=join(base,'beta-backup.enc')
 await mkdir(aDir);await mkdir(restoreBase)
 const marker=randomUUID(); await writeFile(join(base,'.synthetic-lifecycle-qa'),marker,{flag:'wx'})
 const live=new Set()
 async function launch(dir,kind){
  const child=fork(fileURLToPath(import.meta.url),[dir,kind,marker])
  const exited=once(child,'exit')
  live.add(child)
  const [{origin,teacher,pid}]=await Promise.race([once(child,'message'),exited.then(()=>{throw Error('Child exited before ready')})])
  const call=async(path,token,body,method=body?'POST':'GET')=>{
   const h={Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})}
   const r=await fetch(origin+path,{method,headers:h,...(body?{body:JSON.stringify(body)}:{})})
   return [r.status,await r.json().catch(()=>null)]
  }
  return {origin,call,pid,teacher,revokeTeacher:async()=>{const response=once(child,'message');child.send('fixture-revoke-teacher');assert.deepEqual((await response)[0],{kind:'fixture-revoked'})},set:(open,supplied=teacher,classId='A')=>call('/beta/teacher/'+classId,supplied,{open},'PUT'),stop:async()=>{
   child.send('stop');assert.deepEqual(await exited,[0,null]);live.delete(child)
  }}
 }
 const roomRows=(dir,id)=>{
  assert.match(id,/^[a-f0-9-]{36}$/)
  const db=new DB(join(dir,'room-'+id+'.sqlite'),{readonly:true,fileMustExist:true})
  try{return db.prepare('SELECT payload FROM round_commits').pluck().all().map(JSON.parse)}finally{db.close()}
 }
 const bind=async(browser,origin,t)=>{
  const p=await browser.newPage();await p.goto(origin);await p.evaluate(t=>sessionStorage.setItem('beta',t),t)
  return p
 }
 const check=async(p,text)=>{
  await p.locator('#state').evaluate(e=>e.textContent='')
  await p.locator('#check').click();await p.waitForFunction(t=>document.querySelector('#state').textContent===t,text)
 }
 const browser=await chromium.launch({channel:'msedge'})
 async function runCloseOrder(order) {
  const trial = await mkdtemp(join(tmpdir(),'mojing-beta-single-entry-lifecycle-'))
  await writeFile(join(trial,'.synthetic-lifecycle-qa'),marker,{flag:'wx'})
  const dir = join(trial,'mojing-beta-data')
  await mkdir(dir)
  const host = await launch(dir,'original')
  const post = (path,t,b) => host.call('/beta/friendly'+path,t,b)
  try {
    const joined = await Promise.all(names.slice(0,3).map(nickname =>
      host.call('/beta/join',null,{nickname})))
    assert.deepEqual(joined.map(([status])=>status),[201,201,201])
    const [left,right,outsider] = joined.map(([,x])=>x.token)
    assert.equal((await host.set(true,left))[0],403)
    assert.equal((await host.set(true,host.teacher,'not-class-A'))[0],403)
    assert.equal((await host.set(true))[0],200)
    const [invStatus,invite]=await post('/invite',left,{recipientCode:'LIFECYCLE-FRIEND-BRAVO'})
    assert.equal(invStatus,201)
    const [roomStatus,room]=await post('/accept',right,{inviteId:invite.inviteId})
    assert.equal(roomStatus,200)
    assert.deepEqual([room.ranked,room.rewardEnabled],[false,false])
    const commands=[]
    for(const [i,t] of [left,right].entries()) {
      const [s,view]=await post('/snapshot',t)
      assert.equal(s,200); assert.equal(view.last,null)
      const target=view.state.pets.find(p=>p.side!==view.side).id
      const actions=view.state.pets.filter(p=>p.side===view.side).map(p=>({actor:p.id,move:'hit',target}))
      const [draftStatus,next]=await post('/draft',t,{battleId:view.battleId,turn:view.turn,revision:view.own.revision,actions})
      assert.equal(draftStatus,200)
      commands.push({battleId:view.battleId,turn:view.turn,revision:next.revision,requestId:'qa-close-race-'+i})
    }
    assert.equal((await post('/confirm',left,commands[0]))[0],200)
    assert.equal((await post('/snapshot',left))[1].last,null)
    assert.deepEqual(roomRows(dir,room.battleId),[])
    let accepted
    const before = (await post('/snapshot',left))[1]
    if(order==='close-first') {
      assert.equal((await host.set(false))[0],200) // deterministic server response barrier
      assert.equal((await post('/confirm',right,commands[1]))[0],403)
      accepted = null
    } else {
      assert.equal(order,'confirm-first')
      assert.equal((await post('/confirm',right,commands[1]))[0],200) // deterministic barrier
      accepted=(await post('/snapshot',right))[1].last
      assert.equal(accepted.seq,1)
      assert.equal((await host.set(false))[0],200)
    }
    await host.revokeTeacher()
    assert.equal((await host.set(true))[0],403)
    assert.equal((await host.set(true,host.teacher,'not-class-A'))[0],403)
    assert.equal((await host.set(true,left))[0],403)
    assert.equal((await host.call('/beta/status',left))[1].open,false)
    for(const [i,t] of [left,right].entries()) {
      const [readStatus,readBody]=await post('/snapshot',t)
      assert.equal(readStatus,200);assert.deepEqual(readBody.last,accepted)
      if(order==='close-first'){assert.equal(readBody.turn,before.turn);assert.deepEqual(readBody.state,before.state)}
      assert.equal((await post('/confirm',t,commands[i]))[0],403)
      // Each host.call is independent fetch; new auth/request transport (no old UI state),
      // not proof of physical-device reconnection or post-restore owner recovery.
      const [repeatStatus,repeatBody]=await post('/snapshot',t)
      assert.equal(repeatStatus,200);assert.deepEqual(repeatBody.last,accepted)
    }
    const fresh=await bind(browser,host.origin,right)
    try {
      await check(fresh,'Closed')
      const snap=await fresh.evaluate(async()=>{
        const r=await fetch('/beta/friendly/snapshot',{cache:'no-store',headers:{Authorization:'Bearer '+sessionStorage.getItem('beta')}})
        return [r.status,(await r.json()).last]
      })
      assert.deepEqual(snap,[200,accepted])
    } finally { await fresh.close() }
    assert.equal((await post('/snapshot',null))[0],401)
    const [outsiderStatus,outsiderResult]=await post('/snapshot',outsider)
    assert.ok([403,404,409].includes(outsiderStatus))
    assert.ok(!JSON.stringify(outsiderResult).includes(room.battleId))
    assert.deepEqual(roomRows(dir,room.battleId),accepted?[accepted]:[])
    console.log('PASS '+order+': durable receipt count '+(accepted?1:0)+', closed mutations denied, only participants read')
  } finally { await host.stop() }
}
 try{
  await runCloseOrder('close-first')
  await runCloseOrder('confirm-first')
  const a=await launch(aDir,'original')
  const created=await Promise.all(names.slice(0,2).map(nickname=>a.call('/beta/join',null,{nickname})))
  assert.deepEqual(created.map(([s])=>s),[201,201])
  const credentials=created.map(([,body])=>body),[left,right]=credentials.map(x=>x.token)
  const ap=await bind(browser,a.origin,left)
  await check(ap,'Closed')
  assert.equal((await a.set(true,left))[0],403);assert.equal((await a.set(true,a.teacher,'B'))[0],403)
  assert.equal((await a.call('/beta/friendly/invite',left,{recipientCode:'LIFECYCLE-FRIEND-BRAVO'}))[0],403)
  assert.equal((await a.set(true))[0],200)
  await check(ap,'Open')
  const [iStatus,invite]=await a.call('/beta/friendly/invite',left,{recipientCode:'LIFECYCLE-FRIEND-BRAVO'})
  assert.equal(iStatus,201)
  const [rStatus,room]=await a.call('/beta/friendly/accept',right,{inviteId:invite.inviteId})
  assert.equal(rStatus,200);assert.deepEqual([room.ranked,room.rewardEnabled],[false,false])
  const confirms=[]
  for(const [i,t] of [left,right].entries()){
   const [s,snapshot]=await a.call('/beta/friendly/snapshot',t)
   assert.equal(s,200);assert.equal(snapshot.last,null)
   const target=snapshot.state.pets.find(x=>x.side!==snapshot.side).id
   const actions=snapshot.state.pets.filter(x=>x.side===snapshot.side).map(x=>({actor:x.id,move:'hit',target}))
   const [d,draft]=await a.call('/beta/friendly/draft',t,{battleId:snapshot.battleId,turn:snapshot.turn,revision:snapshot.own.revision,actions})
   assert.equal(d,200)
   confirms[i]={battleId:snapshot.battleId,turn:snapshot.turn,revision:draft.revision,requestId:'beta-lifecycle-round-'+i}
   assert.equal((await a.call('/beta/friendly/confirm',t,confirms[i]))[0],200)
  }
  const [,after]=await a.call('/beta/friendly/snapshot',left)
  assert.equal(after.last.seq,1);assert.deepEqual(roomRows(aDir,room.battleId),[after.last])
  assert.equal((await a.set(false))[0],200);await check(ap,'Closed')
  assert.equal((await a.call('/beta/friendly/confirm',left,confirms[0]))[0],403)
  assert.deepEqual((await a.call('/beta/friendly/snapshot',left))[1].last,after.last)
  assert.equal((await a.set(true))[0],200);await check(ap,'Open')
  await a.stop()

  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072})
  archiveBetaCold({source:aDir,archive,publicKey,stopped:true})
  assert.ok(!(await readFile(archive,'utf8')).includes(left))
  restoreBetaCold({archive,target:bDir,privateKey})
  assert.equal(verifyBetaRestore(bDir),3)
  assert.deepEqual(roomRows(bDir,room.battleId),[after.last])
  const owned=openBetaCollectibles({file:join(bDir,'mojing-beta.sqlite'),catalog,enabled:true})
  try{
   assert.deepEqual(owned.read(credentials[0].account.id),[{kind:'pet',item:'qa-pet'}])
   assert.deepEqual(owned.read(credentials[1].account.id),[{kind:'skin',item:'qa-skin'}])
  }finally{owned.close()}
  const b=await launch(bDir,'restored')
  assert.notEqual(b.pid,a.pid);assert.notEqual(b.teacher,a.teacher)
  assert.equal((await b.set(true,a.teacher))[0],403)
  const bpOld=await bind(browser,b.origin,left);await check(bpOld,'Sign in required')
  for(const [i,t] of [left,right].entries()){
   assert.equal((await b.call('/beta/friendly/snapshot',t))[0],401)
   assert.equal((await b.call('/beta/friendly/confirm',t,confirms[i]))[0],401)
  }
  assert.equal((await b.call('/beta/join',null,{nickname:names[0]}))[0],409)
  const [fresh,freshbody]=await b.call('/beta/join',null,{nickname:names[2]})
  assert.equal(fresh,201);const bt=freshbody.token
  const bp=await bind(browser,b.origin,bt);await check(bp,'Closed')
  assert.notEqual(freshbody.account.id,credentials[0].account.id)
  assert.equal((await b.set(true,bt))[0],403)
  assert.equal((await b.set(true))[0],200);await check(bp,'Open')
  const [hidden,result]=await b.call('/beta/friendly/snapshot',bt)
  assert.ok([403,404,409].includes(hidden))
  assert.ok(!JSON.stringify(result).includes(room.battleId))
  assert.equal((await b.call('/beta/friendly/confirm',bt,confirms[0]))[0]===200,false)
  assert.equal((await b.call('/api/auth/student/sign-in',null,{}))[0],404)
  assert.equal((await b.set(false))[0],200);await check(bp,'Closed')
  await b.stop()
  assert.deepEqual(roomRows(bDir,room.battleId),[after.last])
  console.log('PASS same localhost launcher across separate processes: Edge closed/open/closed; two confirmations -> 1 authoritative receipt; encrypted cold restore in second directory, fresh default closed, old token denied, fresh teacher controls, assets and 1 stored receipt preserved; fresh guest cannot read or alter prior receipt')
  console.log('Known gap: no trusted owner recovery after cold restore; historical receipt for its original user is not browser-verified, and is not granted by matching nickname. QA-only.')
 }finally{
  await browser.close()
  for(const c of live)if(c.connected)c.send('stop')
 }
}
