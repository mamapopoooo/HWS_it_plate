import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import Database from 'better-sqlite3'
import {openBetaAccounts} from '../../candidates/beta/beta-accounts.mjs'
const root=mkdtempSync(join(tmpdir(),'mojing-beta-accounts-'))
const file=join(root,'mojing-beta.sqlite')
let db
try{
  let t=1234
  const opts={enabled:true,file,now:()=>t}
  assert.equal(openBetaAccounts({file}),null)
  assert.throws(()=>openBetaAccounts({...opts,file:join(root,'formal.sqlite')}),/Dedicated/)
  const wrong=new Database(file)
  wrong.exec('CREATE TABLE formal_students(id TEXT)')
  wrong.close()
  assert.throws(()=>openBetaAccounts(opts),/Not a beta/)
  rmSync(file)
  db=openBetaAccounts(opts)
  assert.equal(db.join('X').code,'INVALID_NICKNAME')
  const alice=db.join(' Ａlice '), bob=db.join('Bob')
  assert.equal(db.join('alice').code,'NICKNAME_UNAVAILABLE')
  assert.notEqual(alice.account.id,bob.account.id)
  assert.deepEqual(db.read(alice.token),alice.account)
  assert.equal(db.read('Alice'),null)
  db.close();db=null
  const inspect=new Database(file,{readonly:true})
  try{assert.ok(!JSON.stringify(inspect.prepare('SELECT * FROM beta_account').all()).includes(alice.token))}
  finally{inspect.close()}
  db=openBetaAccounts(opts)
  assert.deepEqual(db.read(bob.token),bob.account)
  t=bob.expiresAt
  assert.equal(db.read(bob.token),null)
  console.log('PASS beta-only gates, normalized nickname, distinct account, hashed session, restart and expiry')
}finally{db?.close();rmSync(file,{force:true});rmdirSync(root)}
