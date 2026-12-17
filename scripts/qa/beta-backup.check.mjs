import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,rmdirSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import Database from 'better-sqlite3'
import {openBetaAccounts} from '../../candidates/beta/beta-accounts.mjs'
import {backupBetaAccounts,restoreBetaAccounts} from '../../candidates/beta/beta-backup.mjs'
const dir=mkdtempSync(join(tmpdir(),'mojing-beta-vault-'))
const restoreDir=join(dir,'restore')
mkdirSync(restoreDir)
const source=join(dir,'mojing-beta.sqlite'),target=join(restoreDir,'mojing-beta.sqlite')
const archive=join(dir,'beta.mjenc'),bad=join(dir,'bad.mjenc')
const key=generateKeyPairSync('rsa',{modulusLength:3072}),other=generateKeyPairSync('rsa',{modulusLength:3072})
let a,b,rows
try{
  a=openBetaAccounts({enabled:true,file:source})
  const item=a.join('FixtureCrane')
  assert.ok(item.token)
  backupBetaAccounts({source,archive,publicKey:key.publicKey})
  assert.throws(()=>backupBetaAccounts({source,archive,publicKey:key.publicKey}),{code:'EEXIST'})
  const raw=readFileSync(archive,'utf8')
  assert.ok(!raw.includes('FixtureCrane')&&!raw.includes(item.token))
  assert.throws(()=>restoreBetaAccounts({archive,target,privateKey:other.privateKey}))
  const corrupt=JSON.parse(raw)
  const data=Buffer.from(corrupt.data,'base64');data[0]^=1;corrupt.data=data.toString('base64')
  writeFileSync(bad,JSON.stringify(corrupt))
  assert.throws(()=>restoreBetaAccounts({archive:bad,target,privateKey:key.privateKey}))
  assert.ok(!existsSync(target))
  restoreBetaAccounts({archive,target,privateKey:key.privateKey})
  assert.throws(()=>restoreBetaAccounts({archive,target,privateKey:key.privateKey}),{code:'EEXIST'})
  b=openBetaAccounts({enabled:true,file:target})
  assert.equal(b.read(item.token),null)
  assert.deepEqual(a.read(item.token),item.account)
  rows=new Database(target,{readonly:true})
  assert.deepEqual(rows.prepare('SELECT id,nickname FROM beta_account').all(),[item.account])
  console.log('PASS encrypted isolated account backup, restore, tamper/wrong key, no overwrite, session expiry')
}finally{
  rows?.close();b?.close();a?.close()
  for(const file of [bad,archive,target,source])rmSync(file,{force:true})
  rmdirSync(restoreDir);rmdirSync(dir)
}
