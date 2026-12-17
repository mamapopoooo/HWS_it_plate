import assert from 'node:assert/strict'
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {once} from 'node:events'
import {generateKeyPairSync,randomUUID} from 'node:crypto'
import {mkdtemp,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import DB from 'better-sqlite3'
import {openBetaAccounts} from '../../candidates/beta/beta-accounts.mjs'
import {archiveBetaCold,restoreBetaCold,verifyBetaRestore} from '../../candidates/beta/beta-cold-snapshot.mjs'

if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1')throw Error('QA only')
const NOW=1728000000000
const scope={campusId:'qa-campus-id-0000001',termId:'qa-term-id-00000001',classId:'qa-class-id-0000001'}
const subjectId='qa-subject-id-0000001', teacherId='qa-teacher-id-0000001'
const accountOpts=file=>({enabled:true,file,now:()=>NOW})
const factory=(file,generation,proof)=>{
 const trusted={}
 return {store:openBetaAccounts({...accountOpts(file),reentry:{enabled:true,scope,generation,verify:ctx=>ctx===trusted?proof:null}}),trusted}
}
if(!isMainThread){
 const {file,generation,proof,start}=workerData
 let r;try{
 const gate=new Int32Array(start); r=factory(file,generation,proof)
 parentPort.postMessage('ready');Atomics.wait(gate,0,0);parentPort.postMessage(r.store.redeemReentry(r.trusted)) }catch(e){parentPort.postMessage({workerError:String(e),stack:e.stack})}
 finally{r?.store.close()}
}else{
 const root=fileURLToPath(new URL('../../',import.meta.url))
 const {openBetaCollectibles}=await import(pathToFileURL(join(root,'candidates/beta/beta-collectibles.mjs')).href)
 const tmp=await mkdtemp(join(tmpdir(),'mojing-reentry-fixture-')),source=join(tmp,'mojing-beta-data')
 const second=join(tmp,'restored'),target=join(second,'mojing-beta-data')
 const backup=join(tmp,'cold.enc'),again=join(tmp,'cold-again.enc')
 await mkdir(source);await mkdir(second)
 const aFile=join(source,'mojing-beta.sqlite'),file=join(target,'mojing-beta.sqlite')
 const alpha=openBetaAccounts(accountOpts(aFile))
 const A=alpha.join('OwnerAlpha'),B=alpha.join('OwnerBravo')
 assert.equal(typeof alpha.redeemReentry,'undefined')
 const initial=new DB(aFile,{readonly:true,fileMustExist:true})
 try{assert.equal(initial.prepare("SELECT name FROM sqlite_schema WHERE name='beta_reentry_receipt'").get(),undefined)}
 finally{initial.close()}
 alpha.close()
 const catalog={pet:new Set(['qa-pet']),skin:new Set(['qa-skin'])}
 const art=openBetaCollectibles({file:aFile,enabled:true,catalog})
 art.grant({owner:A.account.id,grantKey:'fixture-pet',kind:'pet',item:'qa-pet'})
 art.grant({owner:A.account.id,grantKey:'fixture-skin',kind:'skin',item:'qa-skin'})
 art.close()
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072})
 archiveBetaCold({source,archive:backup,publicKey,stopped:true})
 restoreBetaCold({archive:backup,target,privateKey})
 assert.equal(verifyBetaRestore(target),1)

 const k=randomUUID(),oldGen=randomUUID(),grantId=randomUUID()
 const current={generation:k,student:{subjectId,active:true,...scope},enrollment:{subjectId,betaId:A.account.id,...scope},approval:{teacherId,grantId,studentSubjectId:subjectId,betaId:A.account.id,active:true,generation:k,expiresAt:NOW+60000,...scope}}
 const r0=factory(file,k,current)
 assert.equal(r0.store.read(A.token),null);assert.equal(r0.store.read(B.token),null)
 assert.deepEqual(r0.store.join('OwnerAlpha'),{code:'NICKNAME_UNAVAILABLE'})
 assert.deepEqual(r0.store.redeemReentry({nickname:'OwnerAlpha',...current}),{code:'BETA_REENTRY_UNAVAILABLE'})
 r0.store.close()
 for(const altered of [
  {...current,generation:oldGen},
  {...current,approval:{...current.approval,generation:oldGen}},
  {...current,student:{...current.student,active:false}},
  {...current,approval:{...current.approval,active:false}},
  {...current,approval:{...current.approval,expiresAt:NOW}},
  {...current,approval:{...current.approval,expiresAt:NOW+300001}},
  {...current,approval:{...current.approval,classId:'qa-other-class-00001'}},
  {...current,student:{...current.student,subjectId:'qa-other-subject-001'}},
  {...current,enrollment:{...current.enrollment,betaId:B.account.id}},
 ]){
  const r=factory(file,k,altered)
  try{assert.deepEqual(r.store.redeemReentry(r.trusted),{code:'BETA_REENTRY_UNAVAILABLE'})}finally{r.store.close()}
 }
 const rowCount=()=>{
  const db=new DB(file,{readonly:true,fileMustExist:true})
  try{return db.prepare('SELECT count(*) FROM beta_reentry_receipt').pluck().get()}finally{db.close()}
 }
 assert.equal(rowCount(),0)
 const start=new SharedArrayBuffer(4),signal=new Int32Array(start)
 const workers=[]
 let accepted
 try{
  for(let i=0;i<2;i++){
   const w=new Worker(new URL(import.meta.url),{workerData:{file,generation:k,proof:current,start}})
   workers.push(w)
   assert.deepEqual(await once(w,'message'),['ready'])
  }
  const exits=workers.map(w=>once(w,'exit'))
  const outcomes=workers.map(w=>once(w,'message'))
  Atomics.store(signal,0,1);Atomics.notify(signal,0,2)
  const results=(await Promise.all(outcomes)).map(([x])=>x)
  assert.deepEqual(await Promise.all(exits),[[0],[0]])
  assert.equal(results.filter(x=>x.token).length,1)
  assert.equal(results.filter(x=>x.code==='BETA_REENTRY_UNAVAILABLE').length,1)
  accepted=results.find(x=>x.token)
 }finally{await Promise.all(workers.map(w=>w.terminate()))}
 assert.equal(rowCount(),1)
 const recovered=factory(file,k,current)
 try{
  assert.deepEqual(recovered.store.read(accepted.token),A.account)
  assert.equal(recovered.store.read(A.token),null)
  assert.deepEqual(recovered.store.redeemReentry(recovered.trusted),{code:'BETA_REENTRY_UNAVAILABLE'})
 }finally{recovered.store.close()}
 const stored=openBetaCollectibles({file,enabled:true,catalog})
 try{assert.deepEqual(stored.read(A.account.id),[{kind:'pet',item:'qa-pet'},{kind:'skin',item:'qa-skin'}]);assert.deepEqual(stored.read(B.account.id),[])}finally{stored.close()}
 archiveBetaCold({source:target,archive:again,publicKey,stopped:true})
 console.log('PASS post-restore trusted re-entry: wrong owner/term-generation/class, expired/revoked/untrusted cases no writes; two concurrent SQLite workers produce one digest and new session; old session denied, same ID + pet/skin retained; re-archive allowed')
}
