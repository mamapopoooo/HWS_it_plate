import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdtemp, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

assert.equal(process.platform,'win32')
assert.equal(process.argv.length,7,'Usage: node scripts/qa/verify-windows-unified-gate.mjs <A> <A manifest> <B> <B manifest> <label>')
const [aRaw,aHash,bRaw,bHash,runLabel]=process.argv.slice(2)
assert.match(runLabel,/^[A-Za-z0-9-]+$/)
for(const h of [aHash,bHash])assert.match(h,/^[a-f0-9]{64}$/i)
const A=path.resolve(aRaw),B=path.resolve(bRaw),qa=fileURLToPath(new URL("./",import.meta.url))
const tmp=await realpath(tmpdir())
const low=p=>path.resolve(p).toLowerCase()
const sha=b=>createHash('sha256').update(b).digest('hex')
async function digest(f){return sha(await readFile(f))}
const dir=await mkdtemp(path.join(tmp,'mojing-gate-unified-'))
assert.equal(low(path.dirname(await realpath(dir))),low(tmp))
const ptr=path.join(dir,'qa-current.txt')
await writeFile(ptr,'A\n',{flag:'wx'})
const pointer=()=>readFile(ptr,'utf8')
async function flip(expected,next) {
 assert.deepEqual(await pointer(),expected+'\n')
 assert.equal(low(await realpath(ptr)),low(ptr))
 assert((await lstat(ptr)).isFile())
 const f=path.join(dir,'pointer-'+randomUUID()+'.next')
 await writeFile(f,next+'\n',{flag:'wx'})
 await rename(f,ptr)
}

function childEnv(extra={}) {
 return {SystemRoot:process.env.SystemRoot,windir:process.env.windir,PATH:process.env.PATH,TEMP:tmp,TMP:tmp,
  NODE_ENV:'production',...extra}
}
async function replay(script,args) {
 const f=path.join(qa,script)
 assert.equal(low(await realpath(f)),low(f));assert((await lstat(f)).isFile())
 const child=spawn(process.execPath,[f,...args],{cwd:dir,windowsHide:true,stdio:['ignore','pipe','pipe'],env:childEnv()})

 // Child stdout is in-memory; only a validated, selected field subset enters persisted receipt.
 let text=''
 child.stderr.resume();child.stdout.setEncoding('utf8'); child.stdout.on('data',s=>{text=(text+s).slice(-16000)})
 const [code]=await once(child,'close');assert.equal(code,0,script+' did not pass')
 const receipt=text.trim().split(/\r?\n/).at(-1)
 assert(receipt&&receipt.startsWith('{'))
 return JSON.parse(receipt)
}
for(const [s,h] of [[A,aHash],[B,bHash]]){
 assert.equal(path.basename(s),'release');assert.match(path.basename(path.dirname(s)),/^mojing-actual-winrc-slot-[a-z0-9]+$/i)
 assert.equal(low(path.dirname(path.dirname(s))),low(tmp));assert.equal(low(await realpath(s)),low(s))
 assert.equal(await digest(path.join(s,'release-manifest.json')),h.toLowerCase())
}
const fileProof=await replay('verify-standalone-windows-ab.mjs',[A,aHash,B,bHash])
assert(fileProof.realWindowsCopiedPackages&&fileProof.verifiedFullAAfterRestore&&fileProof.forcedPostSwitchB503)
assert.equal(fileProof.manifestA.toLowerCase(),aHash.toLowerCase()); assert.equal(fileProof.manifestB.toLowerCase(),bHash.toLowerCase())
assert(fileProof.filesA>1000&&fileProof.filesB>1000&&fileProof.publicA>300&&fileProof.publicB>300)
assert.equal(await pointer(),'A\n')
const qaData=await replay('verify-shared-synthetic.mjs',[A,B])
assert.equal(qaData.migration,'SYNTHETIC ADDITIVE FIXTURE ONLY')
assert(qaData.bothSkinsRetained&&qaData.bCanaryRetained&&qaData.noTwoWriters&&qaData.cleanStops&&qaData.negativeUnchanged)
assert.equal(qaData.negativePointer,'B')
assert.deepEqual(qaData.balances,{ABefore:264,BPost:192,ARecovered:192})
const inner=path.resolve(qaData.tmp)
assert.match(path.basename(inner),/^mojing-shared-synthetic-db-[a-z0-9]+$/i)
assert.equal(low(path.dirname(inner)),low(tmp));assert.equal(low(await realpath(inner)),low(inner))
const source=path.join(inner,'a-original-generated.sqlite'),backup=path.join(inner,'frozen-a-backup.sqlite'),specimen=path.join(inner,'migrated-shared-generated.sqlite')
const inputBefore={source:await digest(source),backup:await digest(backup),specimen:await digest(specimen)}
assert.equal(inputBefore.backup,qaData.snapshotHash)
const preserved=async()=>assert.deepEqual({source:await digest(source),backup:await digest(backup),specimen:await digest(specimen)},inputBefore)
let active=null
async function probe(id,slot,expected) {
 assert.equal(active,null,'No overlapping authentication/write process')
 const probeDb=path.join(dir,'qa-probe-'+id+'.sqlite')
 await copyFile(specimen,probeDb,constants.COPYFILE_EXCL)
 const entry=path.join(slot,'qa-loopback-launch.mjs')
 const launch=path.join(dir,'qa-'+id+'.mjs')
 await writeFile(launch,"await import("+JSON.stringify(pathToFileURL(entry).href)+");\n"+
  "process.on('message', x=>{if(x==='stop-fixture'){const f=process.listeners('SIGTERM');if(f.length!==1)throw Error('shutdown');f[0]();}});\n",{flag:'wx'})
 const child=spawn(process.execPath,[launch],{cwd:slot,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],env:childEnv({
  PET_GARDEN_DB:probeDb,ADMIN_USERNAME:'synthetic-only-teacher',ADMIN_PASSWORD:randomBytes(18).toString('hex'),PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex')
 })})
 child.stderr.resume()
 active=child
 try {
  const port=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('authenticated disposable slot start timeout')),9500)
   child.once('exit',code=>{clearTimeout(timer);reject(Error('authenticated disposable slot exited '+code))})
   child.once('error',e=>{clearTimeout(timer);reject(e)})
   createInterface({input:child.stdout}).on('line',line=>{
    const m=/^STAGED_RC_PORT (\d+) 127\.0\.0\.1$/.exec(line)
    if(m){clearTimeout(timer);resolve(Number(m[1]))}
   })
  })
  const json=async(url,body,bearer)=>{
   const x=await fetch('http://127.0.0.1:'+port+url,{method:body?'POST':'GET',
    headers:{'content-type':'application/json',...(bearer?{authorization:'Bearer '+bearer}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(4500),redirect:'error'})
   assert.equal(x.status,200,'Unexpected HTTP at local '+url);assert.match(x.headers.get('content-type'),/^application\/json/)
   return x.json()
  }
  const status=await json('/api/health');assert.equal(status.status,'ok')
  const cfg=await json('/api/v3/config');assert(cfg.tiers.length>0&&cfg.economy)
  const logged=await json('/api/auth/student/login',{studentNo:'990013579',realName:'Synthetic Learner'})
  assert(logged.success&&typeof logged.token==='string'&&logged.token.length>0,'Synthetic login failed')
  const wallet=await json('/api/v2/wallet',undefined,logged.token)
  const shop=await json('/api/v3/character/shop',undefined,logged.token)
  assert.equal(wallet.points,expected,'synthetic wallet mismatch')
  assert.equal(shop.balance,expected,'synthetic shop balance mismatch')
  assert.deepEqual([...shop.owned].sort(),['skin_hanfu_m','skin_school_m'])
  assert.equal(shop.equippedSkinId,'skin_hanfu_m')
  return {login:true,wallet:wallet.points,owned:[...shop.owned].sort(),equipped:shop.equippedSkinId}
 } finally {
  if(child.exitCode===null){
   const closed=once(child,'exit')
   child.send('stop-fixture')
   let result
   try{result=await Promise.race([closed,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('disposable probe failed to stop')),4800);t.unref()})])}
   catch(e){child.kill();await closed;throw e}
   finally{active=null}
   assert.equal(result[0],0)
  }else active=null
 }
}
const result={scope:'Windows local synthetic unified QA; not publisher/deployment',runLabel,
 file:{manifests:[aHash,bHash],publicFiles:[fileProof.publicA,fileProof.publicB],independentAB:true},
 fixtures:inputBefore, promotion:{},rollback:{}, negative:{}}
async function guarded(direction,slot,hash,probeId,expected,currentId,candidateId){
 const before=await pointer()
 assert.equal(before,currentId+'\n')
 let checked
 try{
  assert.equal(await digest(path.join(slot,'release-manifest.json')),hash.toLowerCase(),'manifest hash mismatch')
  checked=await probe(probeId,slot,expected)
  await preserved()
  assert.equal(await pointer(),before)
  assert.equal(await digest(path.join(slot,'release-manifest.json')),hash.toLowerCase(),'manifest hash mismatch')
 }catch(err){
  await preserved()
  assert.equal(await pointer(),before)
  if(direction!=='deny-business'&&direction!=='deny-manifest')throw err
  const reason = err.message.includes('wallet mismatch') ? 'BUSINESS_STATE_MISMATCH'
    : err.message.includes('manifest hash mismatch') ? 'MANIFEST_HASH_MISMATCH' : null
  if(!reason)throw err
  return {denied:true,pointer:before.trim(),reason}
 }
 if(direction.startsWith('deny-'))throw Error('negative guard unexpectedly admitted')
 await flip(currentId,candidateId)
 return {passed:true,from:currentId,to:(await pointer()).trim(),...checked}
}
result.negative.beforePromotion=await guarded('deny-manifest',B,'0'.repeat(64),'no-boot',192,'A','B')
assert.deepEqual(result.negative.beforePromotion,{denied:true,pointer:'A',reason:'MANIFEST_HASH_MISMATCH'})
result.promotion=await guarded('promotion',B,bHash,'B-before-promote',192,'A','B')
result.negative.beforeRollback=await guarded('deny-business',A,aHash,'A-wrong-expectation',193,'B','A')
assert.deepEqual(result.negative.beforeRollback,{denied:true,pointer:'B',reason:'BUSINESS_STATE_MISMATCH'})
result.rollback=await guarded('rollback',A,aHash,'A-before-rollback',192,'B','A')
await preserved()
result.finalPointer=(await pointer()).trim()
result.sourceAndBackupUnchanged=true
result.sharedFixtureUnchanged=true
result.separateDisposableWriterProcesses=true
const out=path.join(dir,'unified-qa-receipt.json')
await writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify({path:out,report:result}))
