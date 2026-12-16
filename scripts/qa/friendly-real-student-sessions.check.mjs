import assert from 'node:assert/strict'
import express from 'express'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { createFriendlyPvpService } from '../../candidates/friendly-pvp/friendly-pvp-service.mjs'

import { createFriendlyRouter } from '../../candidates/friendly-pvp/friendly-http-router.mjs'
import { installStudentCutover } from '../../candidates/student-login/install-cutover.mjs'

assert.equal(process.env.NODE_ENV,'test')

const worker = "const [mod,directory,phase,inviteId]=process.argv.slice(1)\nconst {createFriendlyPvpService}=await import(mod)\nconst first=phase==='invite', users=['synthetic-left','synthetic-right']\nconst service=createFriendlyPvpService({\n enabled:true,directory,mapVersion:'fixture',lookupSubject:ctx=>ctx.actor,\n canPlay:id=>users.includes(id), lookupContact:()=>users[1], allowOrigin:()=>true,\n readOwnRoster:actor=>[0,1,2].map(i=>{\n  const max=actor===users[0]?(first?41:71):53\n  return {id:actor+'-inventory-'+i,hp:max,max,shield:0,speed:60-i,skills:['hit']}\n }),\n})\ntry {\n const input=first?{path:'/invite',body:{recipientCode:'QA-FRIEND-XYZ'},actor:users[0]}:\n   {path:'/accept',body:{inviteId},actor:users[1]}\n const result=await service.handle({method:'POST',path:input.path,body:input.body,context:{actor:input.actor}})\n const view=first?null:await service.handle({method:'GET',path:'/snapshot',context:{actor:users[1]}})\n console.log(JSON.stringify({pid:process.pid,result,view}))\n} finally {service.close()}"
const restartDir=await mkdtemp(join(tmpdir(),'mojing-friendly-invite-restart-'))
try{
 const mod=new URL('../../candidates/friendly-pvp/friendly-pvp-service.mjs',import.meta.url).href
 function run(phase,id=''){
  const child=spawnSync(process.execPath,['--input-type=module','-e',worker,mod,restartDir,phase,id],{encoding:'utf8',timeout:15000})
  assert.equal(child.status,0,child.stderr)
  return JSON.parse(child.stdout)
 }
 const first=run('invite')
 assert.equal(first.result.status,201)
 const second=run('accept',first.result.value.inviteId)
 assert.notEqual(second.pid,first.pid)
 assert.equal(second.result.status,200)
 assert.equal(second.view.status,200)
 assert.deepEqual(second.view.value.state.pets.map(p=>p.max),[41,41,41,53,53,53])
 assert(!JSON.stringify(second).includes('-inventory-'))
 console.log('PASS two child processes: persisted invitation keeps old sender roster; recipient uses current roster; no owned IDs')
}finally{
 for(const file of await readdir(restartDir)){
  assert.match(file,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
  await unlink(join(restartDir,file))
 }
 await rmdir(restartDir)
}

const directory=await mkdtemp(join(tmpdir(),'mojing-friendly-api-'))
const accounts=['fixture-a','fixture-b']
const eligible=new Set(accounts)
let pairAllowed=true
const chosen=new Map(accounts.map(id=>[id,0]))
const roster=actor=>accounts.includes(actor)?[0,1,2].map((_,i)=>({
 id:actor+'-private-pet-'+chosen.get(actor)+'-'+i,hp:40+chosen.get(actor),max:40+chosen.get(actor),shield:0,speed:60-i,skills:['hit'],
})):null
const loginDb=new Sqlite(':memory:')
loginDb.exec(`
 CREATE TABLE classes(id TEXT PRIMARY KEY);
 CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,role TEXT,is_guest INT,class_id_ref TEXT);
 CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT,gender TEXT);
 CREATE TABLE trainers(user_id TEXT PRIMARY KEY);
 CREATE TABLE characters(id TEXT PRIMARY KEY,user_id TEXT UNIQUE,gender TEXT,created_at INT,updated_at INT);
 INSERT INTO classes VALUES('fixture-class');
 INSERT INTO users VALUES('fixture-a','9001','student',0,'fixture-class'),('fixture-b','9002','student',0,'fixture-class');
 INSERT INTO students VALUES('9001','fixture-class','Source fixture A','',''),('9002','fixture-class','Source fixture B','','');
`)
const tokens=new Map()
const config={enabled:true,directory,mapVersion:'friendly-map-fixture',
 lookupSubject:req=>req.app.locals.studentCutover.resolve(req,req.headers.authorization?.replace(/^Bearer /,''),()=>null)?.userId,
 canPlay:actor=>eligible.has(actor),
 allowNewRoom:(sender,recipient)=>pairAllowed&&sender===accounts[0]&&recipient===accounts[1],
 lookupContact:(_actor,code)=>code==='QA-FRIEND-XYZ'?accounts[1]:null,
 readOwnRoster:roster,
 allowOrigin:req=>req.headers.origin===qaOrigin,
}
assert.throws(()=>createFriendlyPvpService(),/not configured/)
for(const dep of ['lookupSubject','canPlay','lookupContact','readOwnRoster','allowOrigin'])
 assert.throws(()=>createFriendlyPvpService({...config,[dep]:undefined}),/not configured/)
const wallet=new Sqlite(':memory:')
wallet.exec('CREATE TABLE amounts (rank INTEGER, classroom INTEGER, study INTEGER); INSERT INTO amounts VALUES (900,11,5)')
const readWallet=()=>wallet.prepare('SELECT * FROM amounts').get()
const startWallet=readWallet(), walletWrites=()=>wallet.prepare('SELECT total_changes()').pluck().get(), before=walletWrites()
let service=createFriendlyPvpService(config)
const hostApp=express()
const qaOrigin='https://friendly-isolation.invalid'
const installer=installStudentCutover(hostApp,loginDb,{approved:true,origin:qaOrigin,fixtureTransport:req=>req.socket.localAddress==='127.0.0.1'})
const setups=installer.prepare(['9001','9002'],{preview:false}).issued
assert.equal(setups.length,2)
let capabilityCalls=0
const capability=({context})=>{
 capabilityCalls++
 const actor=config.lookupSubject(context)
 if(!actor)return {status:401,value:null}
 if(!eligible.has(actor))return {status:403,value:null}
 return {status:200,value:{friendly:true}}
}
const api={get hasPairPolicy(){return service.hasPairPolicy},handle:request=>service.handle(request)}
hostApp.use('/closed',createFriendlyRouter({service:api,capability}))
hostApp.use('/no-pair-policy',createFriendlyRouter({pilotApproved:true,service:{handle:api.handle},capability}))
hostApp.use('/friendly',createFriendlyRouter({pilotApproved:true,service:api,capability}))
const host=hostApp.listen(0,'127.0.0.1')
await once(host,'listening')
const origin='http://127.0.0.1:'+host.address().port
const auth=async(path,body,token)=>fetch(origin+'/api/auth/student/'+path,{method:'POST',headers:{Origin:qaOrigin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
for(const [i,setup] of setups.entries()){
 const received=await auth('sign-in',{studentNo:setup.studentNo,proof:setup.code})
 assert.equal(received.status,200)
 const ticket=await received.json()
 assert.equal(ticket.code,'PASSWORD_CHANGE_REQUIRED')
 const activated=await auth('activate',{activation:ticket.activation,password:'Mock-forest-stone-1209',nickname:'PlayerFixture'+i})
 assert.equal(activated.status,200)
 const signed=await activated.json()
 assert.equal(signed.code,'SIGNED_IN')
 assert.match(signed.session,/^mjs1_/)
 tokens.set('Browser '+['A','B'][i],signed.session)
}
assert.notEqual(tokens.get('Browser A'),tokens.get('Browser B'))
console.log('PASS two actual candidate student activations and distinct revocable sessions on Windows loopback')
const call=async(actor,path,body)=>{
 const headers={Origin:qaOrigin,...(body?{'Content-Type':'application/json'}:{}),...(actor?{Authorization:'Bearer '+tokens.get(actor)}:{})}
 const response=await fetch(origin+'/friendly'+path,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 return {status:response.status,value:await response.json()}
}
try{
 assert.equal((await auth('logout',{},tokens.get('Browser B'))).status,204)
 assert.equal((await call('Browser B','/availability')).status,401)
 const resumed=await auth('sign-in',{studentNo:'9002',proof:'Mock-forest-stone-1209'})
 assert.equal(resumed.status,200)
 tokens.set('Browser B',(await resumed.json()).session)
 capabilityCalls=0
 const closed=await fetch(origin+'/closed/availability',{headers:{Authorization:'Browser A'}})
 assert.equal(closed.status,404)
 assert.equal(closed.headers.get('cache-control'),'private, no-store')
 assert.equal((await fetch(origin+'/no-pair-policy/availability')).status,404)
 assert.equal(capabilityCalls,0)
 assert.equal((await call(null,'/availability')).status,401)
 assert.deepEqual(await call('Browser A','/availability'),{status:200,value:{friendly:true}})
 assert.equal((await call(null,'/inbox')).status,401)
 assert.equal((await call('Browser A','/ranked')).status,404)
 const invitation=await call('Browser A','/invite',{recipientCode:'QA-FRIEND-XYZ'})

 assert.equal(invitation.status,201)
 assert(!JSON.stringify(invitation.value).includes('-private-pet-'))
 const inviteDb=new Sqlite(join(directory,'invites.sqlite'),{readonly:true,fileMustExist:true})
 try{
  const frozen=inviteDb.prepare('SELECT state FROM friendly_sender_rosters').pluck().get()
  assert(!frozen.includes('-private-pet-'))
  assert.deepEqual(JSON.parse(frozen).map(x=>x.max),[40,40,40])
 }finally{inviteDb.close()}
 chosen.set(accounts[0],5)
 service.close()
 service=createFriendlyPvpService(config)
 const retry=await call('Browser A','/invite',{recipientCode:'QA-FRIEND-XYZ'})
 assert.deepEqual(retry,{status:200,value:invitation.value})
 chosen.set(accounts[1],9)
 const inbox=await call('Browser B','/inbox')
 assert.equal(inbox.value.invites[0].inviteId,invitation.value.inviteId)
 pairAllowed=false
 const removed=await call('Browser B','/accept',{inviteId:invitation.value.inviteId})
 assert.deepEqual(removed,{status:404,value:{code:'INVITE_UNAVAILABLE'}})
 assert.deepEqual((await call('Browser B','/inbox')).value.latestBattleId,null)
 assert.equal((await call('Browser B','/snapshot')).status,404)
 pairAllowed=true
 const accepted=await call('Browser B','/accept',{inviteId:invitation.value.inviteId})
 assert.equal(accepted.status,200)
 assert.deepEqual([accepted.value.mode,accepted.value.ranked,accepted.value.rewardEnabled],['friendly',false,false])
 const who=['Browser A','Browser B']
 const initial=await Promise.all(who.map(actor=>call(actor,'/snapshot')))
 assert.equal(initial[0].value.battleId,initial[1].value.battleId)
 assert.deepEqual(initial.map(r=>r.value.side),['player','enemy'])

 assert.deepEqual(initial[0].value.state.pets.map(p=>p.id),['player-1','player-2','player-3','enemy-1','enemy-2','enemy-3'])
 assert.deepEqual(initial[0].value.state.pets.map(p=>p.max),[40,40,40,49,49,49])
 assert(!JSON.stringify(initial).includes('-private-pet-'))
 chosen.set(accounts[0],10)
 chosen.set(accounts[1],11)
 assert.deepEqual((await call('Browser B','/snapshot')).value.state.pets.map(p=>p.max),[40,40,40,49,49,49])
 eligible.delete(accounts[0])
 assert.equal((await call(who[0],'/snapshot')).status,403)
 assert.equal((await call(who[1],'/snapshot')).status,200)
 eligible.add(accounts[0])
 for(const [i,r] of initial.entries()){
  const s=r.value, actions=s.state.pets.filter(p=>p.side===s.side).map(p=>({
   actor:p.id,move:'hit',target:s.state.pets.find(p=>p.side!==s.side).id,
  }))
  const draft=await call(who[i],'/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions})
  assert.equal(draft.status,200,JSON.stringify(draft.value))
  const confirm=await call(who[i],'/confirm',{battleId:s.battleId,turn:s.turn,revision:draft.value.revision,requestId:'round-1-'+i})
  assert.equal(confirm.status,200)
  if(i===0){
   const waiting=await call(who[1],'/snapshot')
   assert.equal(waiting.status,200)
   assert.equal(waiting.value.last,null)
   assert.equal(waiting.value.own.locked,false)
  }
 }
 const result=await Promise.all(who.map(actor=>call(actor,'/snapshot')))
 assert.equal(result[0].value.last.seq,1)
 assert.deepEqual(result[0].value.last,result[1].value.last)
 const db=new Sqlite(join(directory,'room-'+accepted.value.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(db.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),1)}finally{db.close()}
 assert.deepEqual(readWallet(),startWallet)
 assert.equal(walletWrites(),before)
 console.log('PASS persisted sender roster survives restart and retry; recipient uses acceptance roster; both freeze in room; private instance IDs absent')
 console.log('PASS loopback: approved synthetic students, owned roster, invite/accept, one shared durable round, live denial and three balances unchanged')
}finally{
 await new Promise(done=>host.close(done))
 service.close();wallet.close();loginDb.close()
 for(const file of await readdir(directory)){
  assert.match(file,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
  await unlink(join(directory,file))
 }
 await rmdir(directory)
}
