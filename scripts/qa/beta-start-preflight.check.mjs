import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {basename,dirname,isAbsolute,join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,mkdtempSync,renameSync,readFileSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {startRestoredClassBeta} from '../../candidates/beta/beta-start-preflight.mjs'

if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1'||process.platform!=='win32')throw Error('Windows QA only')
const root=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../../',import.meta.url)
const {openBetaAccounts}=await import(new URL('candidates/beta/beta-accounts.mjs',root))
const {archiveBetaCold,restoreBetaCold,verifyBetaRestore}=await import(new URL('candidates/beta/beta-cold-snapshot.mjs',root))
const tempRoot=realpathSync(tmpdir())
const temp=mkdtempSync(join(tempRoot,'mojing-beta-start-qa-'))
try{
const source=join(temp,'source','mojing-beta-data'),directory=join(temp,'target','mojing-beta-data')
mkdirSync(source,{recursive:true});mkdirSync(join(temp,'target'))
const opts={enabled:true,campusId:'qa-campus',termId:'qa-term',classId:'qa-class',bind:'127.0.0.1',directory}
let calls=[],proof={approved:true,campusId:opts.campusId,termId:opts.termId,classId:opts.classId,bind:opts.bind,transport:'local-qa-loopback'}
const adapters={readTrustedScope:()=>{calls.push('scope');return proof},verifyRestore:dir=>{calls.push('restore');return verifyBetaRestore(dir)},start:()=>{calls.push('start');return 'QA_SENTINEL_NOT_A_LISTENER'}}
function check(code,order,config=opts,ad=adapters){calls=[];const r=startRestoredClassBeta(config,ad);assert.equal(r.code,code);assert.deepEqual(calls,order);return r}
check('BETA_DISABLED',[],{...opts,enabled:false})
check('BETA_SCOPE_REQUIRED',[],{...opts,classId:undefined})
check('BETA_TRANSPORT_REQUIRED',[],{...opts,bind:'0.0.0.0'})
check('BETA_PROVIDER_REQUIRED',[],opts,{...adapters,readTrustedScope:undefined})
for(const change of [{classId:'other'},{termId:'other'},{transport:'plain-http'},{approved:false}]){
 const before=proof;proof={...proof,...change};check('BETA_SCOPE_DENIED',['scope']);proof=before
}
const a=openBetaAccounts({enabled:true,file:join(source,'mojing-beta.sqlite')})
a.join('Synthetic');a.close()
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const archive=join(temp,'qa.enc')
archiveBetaCold({source,archive,publicKey,stopped:true})
restoreBetaCold({archive,target:directory,privateKey})
const marker=join(directory,'.restore-complete'),park=marker+'.park'
const dbFile=join(directory,'mojing-beta.sqlite'),before=readFileSync(dbFile)
renameSync(marker,park)
check('BETA_RESTORE_REQUIRED',['scope','restore'])
assert.deepEqual(readFileSync(dbFile),before)
renameSync(park,marker)
assert.equal(check(undefined,['scope','restore','start']).host,'QA_SENTINEL_NOT_A_LISTENER')
assert.deepEqual(readFileSync(dbFile),before)
console.log('PASS single-class startup preflight: untrusted inputs no calls, wrong class/term/transport no restore, missing marker no start, restored ready after read-only verify; no listener created')
} finally {
 const candidate=realpathSync(temp)
 if(!isAbsolute(candidate)||candidate!==temp||dirname(candidate)!==tempRoot||
    !/^mojing-beta-start-qa-[A-Za-z0-9]{6}$/.test(basename(candidate)))throw Error('Refusing cleanup outside this QA temporary directory')
 rmSync(candidate,{recursive:true})
 console.log('PASS dedicated synthetic temporary directory removed')
}
