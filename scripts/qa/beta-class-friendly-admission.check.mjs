import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {mkdtemp,readdir,unlink,rmdir,mkdir,readFile,writeFile} from 'node:fs/promises'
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
const base=await mkdtemp(join(tmpdir(),'mojing-beta-cold-fixture-'))
const dir=join(base,'mojing-beta-data')
await mkdir(dir)
let accounts=openBetaAccounts({file:join(dir,'mojing-beta.sqlite'),enabled:true})
const app=express()
let origin, host,service
const ids=new Map()
const {openClassGameSwitch}=await fromRoot('candidates/beta/class-game-switch.mjs')
const gateDb=new Sqlite(':memory:')
const section={allowed:true,campusId:'QA',termId:'QA',classId:'A'}
const gate=openClassGameSwitch(gateDb,{enabled:true,readTeacherControl:(id,c)=>id==='teacher'&&c==='A'?section:null,readStudentScope:id=>[...ids.values()].includes(id)?section:null})
const canAct=id=>gate.admit(id,()=>true)===true
const subject=req=>accounts.read(req.get('authorization')?.match(/^Bearer (.+)$/)?.[1])?.id
const ownOrigin=req=>req.get('origin')===origin
const roster=id=>[0,1,2].map(i=>({id:id+'-beta-pet-'+i,hp:40,max:40,shield:0,speed:60-i,skills:['hit']}))
try{
 service=createFriendlyPvpService({enabled:true,directory:dir,mapVersion:'beta-fixture',lookupSubject:subject,canPlay:id=>[...ids.values()].includes(id),lookupContact:(_,code)=>code==='BETA-FRIEND-SECOND'?ids.get('BetaSecond'):null,allowNewRoom:(a,b)=>a===ids.get('BetaFirst')&&b===ids.get('BetaSecond'),allowOrigin:ownOrigin,allowNewAction:canAct,readOwnRoster:roster})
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
 host=app.listen(0,'127.0.0.1')
 await once(host,'listening')
 origin='http://127.0.0.1:'+host.address().port
 const call=async(path,token,body)=>{
  const r=await fetch(origin+path,{headers:{Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  return [r.status,await r.json().catch(()=>null)]
 }
 const [a,b]=await Promise.all(['BetaFirst','BetaSecond'].map(nickname=>call('/beta/join',null,{nickname})))
 assert.deepEqual([a[0],b[0]],[201,201])
 assert.notEqual(a[1].token,b[1].token)
 const tokens=[a[1].token,b[1].token], match=(i,p,body)=>call('/beta/friendly'+p,tokens[i],body)
 assert.equal((await call('/api/auth/student/sign-in',null,{}))[0],404)
 assert.equal((await call('/beta/friendly/inbox'))[0],401)

 assert.equal((await match(0,'/invite',{recipientCode:'BETA-FRIEND-SECOND'}))[0],403)
 assert.equal(gate.set('teacher','A',true).status,200)
 const [invited,inv]=await match(0,'/invite',{recipientCode:'BETA-FRIEND-SECOND'})
 assert.equal(invited,201)
 const [accepted,room]=await match(1,'/accept',{inviteId:inv.inviteId})
 assert.equal(accepted,200)
 assert.deepEqual([room.ranked,room.rewardEnabled],[false,false])
 const confirmBodies=[]
 for(const [i,side] of ['player','enemy'].entries()){
  const [status,s]=await match(i,'/snapshot')
  assert.equal(status,200)
  assert.equal(s.side,side)
  assert.equal(s.last,null)
  const actions=s.state.pets.filter(p=>p.side===side).map(p=>({actor:p.id,move:'hit',target:s.state.pets.find(t=>t.side!==side).id}))
  const [draft,d]=await match(i,'/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions})
  assert.equal(draft,200)
  confirmBodies[i]={battleId:s.battleId,turn:s.turn,revision:d.revision,requestId:'beta-round-1-'+i}
  assert.equal((await match(i,'/confirm',confirmBodies[i]))[0],200)
  if(i===0)assert.equal((await match(0,'/snapshot'))[1].last,null)
 }
 const snapshots=await Promise.all([0,1].map(i=>match(i,'/snapshot')))
 assert.equal(snapshots[0][1].last.seq,1)
 assert.deepEqual(snapshots[0][1].last,snapshots[1][1].last)

 assert.equal((await match(0,'/snapshot'))[1].last.seq,1)
 gate.set('teacher','A',false)
 for(const i of [0,1]){
  assert.equal((await match(i,'/draft',{}))[0],403)
  assert.equal((await match(i,'/confirm',{}))[0],403)
  assert.deepEqual((await match(i,'/snapshot'))[1].last,snapshots[i][1].last)
 }
 gate.set('teacher','A',true)
 for(const i of [0,1])assert.equal((await match(i,'/confirm',confirmBodies[i]))[0],200)
 const stored=new Sqlite(join(dir,'room-'+room.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(stored.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),1)}finally{stored.close()}
 console.log('PASS localhost beta nickname sessions -> invite -> authoritative round committed once; closed rejects new commands; committed receipt survives; exact retry after re-open adds no commit; no rewards')


}finally{if(host)await new Promise(resolve=>host.close(resolve));service?.close();accounts.close();gateDb.close()}
