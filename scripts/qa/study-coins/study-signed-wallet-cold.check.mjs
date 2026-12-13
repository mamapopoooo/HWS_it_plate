import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {lstatSync,mkdtempSync,readFileSync,realpathSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'

const leaf='synthetic-wallet-checkpoint.json'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const marker='SYNTHETIC_SIGNED_WALLET_QA_V1'
function workspace(raw){
 const dir=realpathSync(raw)
 assert.equal(process.platform,'win32')
 assert.equal(dir.toLowerCase(),resolve(raw).toLowerCase())
 assert(/^mojing-study-wallet-cold-/.test(basename(dir))&&dirname(dir).toLowerCase()===realpathSync(tmpdir()).toLowerCase())
 assert(!lstatSync(raw).isSymbolicLink())
 return join(dir,leaf)
}
export function checkpoint(args){
 if(!args.length)return null
 const [phase,dir,digest]=args
 assert(['--cold-wallet-source','--cold-wallet-restore'].includes(phase))
 const file=workspace(dir)
 if(phase==='--cold-wallet-source'){
  assert.equal(args.length,2)
  return {phase:'source',save:evidence=>writeFileSync(file,JSON.stringify({marker,sourcePid:process.pid,...evidence}),{flag:'wx'})}
 }
 assert.equal(args.length,3);assert.match(digest,/^[a-f0-9]{64}$/)
 const stat=lstatSync(file)
 assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size>0&&stat.size<150000)
 const bytes=readFileSync(file);assert.equal(sha(bytes),digest)
 const data=JSON.parse(bytes)
 assert.equal(data.marker,marker);assert.notEqual(data.sourcePid,process.pid)
 assert.equal(data.account,'qa-signed-coin-cold-account')
 assert.deepEqual(data.wallet.map(x=>[x.currency,x.balance]),[['classroom',0],['coin',5]])
 assert.deepEqual(data.ledger.map(x=>[x.kind,x.currency,x.delta]),[['daily','coin',10],['purchase','coin',-20]])
 assert(data.ledger.every(x=>x.period==='2026-12-13'&&typeof x.receipt==='string'))
 assert.deepEqual(data.owns.map(x=>x.sku),['demo-ribbon'])
 assert.deepEqual(data.attempts.map(x=>[x.account,x.day,x.ordinal]),[1,2,3].map(i=>[data.account,'2026-12-13',i]))
 for(const row of data.attempts){
  assert(row.result);const scored=JSON.parse(row.result)
  assert(scored.snapshotVerified===true&&scored.attemptId===row.id&&scored.account===data.account&&scored.total===5)
 }
 return {phase:'restore',data}
}
const entry=fileURLToPath(import.meta.url)
if(process.argv[1]&&resolve(process.argv[1])===entry){
 assert.equal(process.platform,'win32')
 const root=mkdtempSync(join(tmpdir(),'mojing-study-wallet-cold-')), file=workspace(root)
 const edge=fileURLToPath(new URL('./study-signed-wallet.edge.mjs',import.meta.url))
 const run=(phase,...extra)=>{
  const task=spawnSync(process.execPath,[edge,phase,root,...extra],{encoding:'utf8',timeout:45000,windowsHide:true,
   env:{SYSTEMROOT:process.env.SYSTEMROOT,TEMP:process.env.TEMP,TMP:process.env.TMP,LOCALAPPDATA:process.env.LOCALAPPDATA,
     USERPROFILE:process.env.USERPROFILE,PATH:process.env.PATH,MOJING_PLAYWRIGHT_ROOT:process.env.MOJING_PLAYWRIGHT_ROOT}})
  if(task.status!==0)throw Error(task.stderr||task.error?.message||'Windows wallet subprocess failed')
  if(phase==='--cold-wallet-restore')assert(task.stdout.includes('PASS restored signed wallet'))
 }
 try {
  run('--cold-wallet-source')
  assert.throws(()=>checkpoint(['--cold-wallet-restore',tmpdir(),'0'.repeat(64)]));
  assert.throws(()=>checkpoint(['--cold-wallet-restore',root,'0'.repeat(64)]));
  run('--cold-wallet-restore',sha(readFileSync(file)))
  console.log('PASS two Windows processes: sealed synthetic snapshots, re-authenticated signed cohort, +10/-20 original receipts, 5/owned, no extra claim')
 }finally{
  try{unlinkSync(file)}catch(error){if(error.code!=='ENOENT')throw error}
  rmdirSync(root)
 }
}
