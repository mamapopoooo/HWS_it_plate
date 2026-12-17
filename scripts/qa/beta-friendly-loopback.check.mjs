import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {openBetaCollectibles} from '../../candidates/beta/beta-collectibles.mjs'
import {archiveBetaCold,restoreBetaCold,verifyBetaRestore} from '../../candidates/beta/beta-cold-snapshot.mjs'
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
const restoreParent=join(base,'recovery'),target=join(restoreParent,'mojing-beta-data')
const archive=join(base,'cold.mjenc'),bad=join(base,'bad.mjenc'),next=join(base,'next.mjenc')
let accounts=openBetaAccounts({file:join(dir,'mojing-beta.sqlite'),enabled:true})
const app=express()
let origin, host,service
const ids=new Map()
const subject=req=>accounts.read(req.get('authorization')?.match(/^Bearer (.+)$/)?.[1])?.id
const ownOrigin=req=>req.get('origin')===origin
const roster=id=>[0,1,2].map(i=>({id:id+'-beta-pet-'+i,hp:40,max:40,shield:0,speed:60-i,skills:['hit']}))
try{
 service=createFriendlyPvpService({enabled:true,directory:dir,mapVersion:'beta-fixture',lookupSubject:subject,canPlay:id=>[...ids.values()].includes(id),lookupContact:(_,code)=>code==='BETA-FRIEND-SECOND'?ids.get('BetaSecond'):null,allowNewRoom:(a,b)=>a===ids.get('BetaFirst')&&b===ids.get('BetaSecond'),allowOrigin:ownOrigin,readOwnRoster:roster})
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
 const [invited,inv]=await match(0,'/invite',{recipientCode:'BETA-FRIEND-SECOND'})
 assert.equal(invited,201)
 const [accepted,room]=await match(1,'/accept',{inviteId:inv.inviteId})
 assert.equal(accepted,200)
 assert.deepEqual([room.ranked,room.rewardEnabled],[false,false])
 for(const [i,side] of ['player','enemy'].entries()){
  const [status,s]=await match(i,'/snapshot')
  assert.equal(status,200)
  assert.equal(s.side,side)
  assert.equal(s.last,null)
  const actions=s.state.pets.filter(p=>p.side===side).map(p=>({actor:p.id,move:'hit',target:s.state.pets.find(t=>t.side!==side).id}))
  const [draft,d]=await match(i,'/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions})
  assert.equal(draft,200)
  assert.equal((await match(i,'/confirm',{battleId:s.battleId,turn:s.turn,revision:d.revision,requestId:'beta-round-1-'+i}))[0],200)
  if(i===0)assert.equal((await match(0,'/snapshot'))[1].last,null)
 }
 const snapshots=await Promise.all([0,1].map(i=>match(i,'/snapshot')))
 assert.equal(snapshots[0][1].last.seq,1)
 assert.deepEqual(snapshots[0][1].last,snapshots[1][1].last)
 const stored=new Sqlite(join(dir,'room-'+room.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(stored.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),1)}finally{stored.close()}
 console.log('PASS localhost beta nickname sessions -> invite -> authoritative round committed once; no formal router or rewards')

 const betaFile=join(dir,'mojing-beta.sqlite')
 const catalog={pet:new Set(['chiru']),skin:new Set(['ink'])}
 const collectibles=openBetaCollectibles({file:betaFile,catalog,enabled:true})
 try{
  const first=a[1].account.id,second=b[1].account.id
  const grant={owner:first,grantKey:'starter-1',kind:'pet',item:'chiru'}
  assert.deepEqual(collectibles.grant(grant),{status:'granted'})
  assert.deepEqual(collectibles.grant(grant),{status:'already-granted'})
  assert.throws(()=>collectibles.grant({...grant,kind:'skin',item:'ink'}),/Conflicting/)
  assert.throws(()=>collectibles.grant({...grant,item:'unknown'}),/Invalid/)
  assert.deepEqual(collectibles.read(second),[])
  assert.deepEqual(collectibles.grant({owner:second,grantKey:'fixture-skin-1',kind:'skin',item:'ink'}),{status:'granted'})
 }finally{collectibles.close()}
 await new Promise(resolve=>host.close(resolve));host=null
 service.close();service=null
 accounts.close();accounts=null
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072})
 await mkdir(restoreParent)
 assert.throws(()=>archiveBetaCold({source:dir,archive,publicKey}),/Stop/)
 archiveBetaCold({source:dir,archive,publicKey,stopped:true})
 assert.throws(()=>archiveBetaCold({source:dir,archive,publicKey,stopped:true}),{code:'EEXIST'})
 const raw=await readFile(archive,'utf8')
 assert.ok(!raw.includes('BetaFirst')&&!raw.includes(tokens[0]))
 const p=JSON.parse(raw), payload=Buffer.from(p.data,'base64')
 payload[0]^=1;p.data=payload.toString('base64')
 await writeFile(bad,JSON.stringify(p))
 assert.throws(()=>restoreBetaCold({archive:bad,target,privateKey}))
 assert.throws(()=>restoreBetaCold({archive,target,privateKey:publicKey}))
 restoreBetaCold({archive,target,privateKey})
 assert.throws(()=>restoreBetaCold({archive,target,privateKey}),{code:'EEXIST'})
 assert.match(await readFile(join(target,'.restore-complete'),'utf8'),/^mojing-beta-cold-v1$/)
 const marker=join(target,'.restore-complete')
 await unlink(marker)
 assert.throws(()=>verifyBetaRestore(target),/incomplete/)
 await writeFile(marker,'invalid',{flag:'wx'})
 assert.throws(()=>verifyBetaRestore(target),/incomplete/)
 await writeFile(marker,'mojing-beta-cold-v1')
 assert.equal(verifyBetaRestore(target),3)
 archiveBetaCold({source:target,archive:next,publicKey,stopped:true})
 const restored=openBetaAccounts({file:join(target,'mojing-beta.sqlite'),enabled:true})
 try{assert.equal(restored.read(tokens[0]),null)}finally{restored.close()}
 const store=(name,sql)=>{
  const db=new Sqlite(join(target,name),{readonly:true,fileMustExist:true})
  try{return db.prepare(sql).all()}finally{db.close()}
 }
 assert.deepEqual(store('mojing-beta.sqlite','SELECT nickname FROM beta_account ORDER BY nickname'),[{nickname:'BetaFirst'},{nickname:'BetaSecond'}])
 assert.equal(store('invites.sqlite','SELECT battle FROM friendly_admissions')[0].battle,room.battleId)
 assert.deepEqual(JSON.parse(store('room-'+room.battleId+'.sqlite','SELECT payload FROM round_commits')[0].payload),snapshots[0][1].last)
 const restoredAssets=openBetaCollectibles({file:join(target,'mojing-beta.sqlite'),catalog,enabled:true})
 try{
  assert.deepEqual(restoredAssets.read(a[1].account.id),[{kind:'pet',item:'chiru'}])
  assert.deepEqual(restoredAssets.read(b[1].account.id),[{kind:'skin',item:'ink'}])
  assert.deepEqual(restoredAssets.grant({owner:a[1].account.id,grantKey:'starter-1',kind:'pet',item:'chiru'}),{status:'already-granted'})
 }finally{restoredAssets.close()}
 console.log('PASS cold encrypted account, invitation, round and collectible grant/receipt restore')
}finally{
 if(host)await new Promise(resolve=>host.close(resolve))
 service?.close();accounts?.close()

 for(const path of [target,dir]){
  const entries=await readdir(path).catch(error=>{if(error.code==='ENOENT')return [];throw error})
  for(const f of entries){
   assert.match(f,/^(?:(mojing-beta|invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?|\.restore-complete)$/)
   await unlink(join(path,f))
  }
  await rmdir(path).catch(error=>{if(error.code!=='ENOENT')throw error})
 }
 for(const path of [archive,bad,next])await unlink(path).catch(error=>{if(error.code!=='ENOENT')throw error})
 for(const path of [restoreParent,base])await rmdir(path).catch(error=>{if(error.code!=='ENOENT')throw error})}
