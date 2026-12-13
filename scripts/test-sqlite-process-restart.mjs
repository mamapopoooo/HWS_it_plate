import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fixture,worker,plan } from './qa/six-replay-fixture.mjs'

const self=fileURLToPath(import.meta.url)
const temp=realpathSync(tmpdir())
assert.equal(process.platform,'win32','Windows SQLite rehearsal only')
const submitRound=submit=>{
  for(const side of ['player','enemy'])submit(side,1,'fixture-1',plan(side))
}
if(process.argv[2]==='child'){
  const [mode,file]=process.argv.slice(3)
  assert(typeof process.send==='function'&&['first','recover'].includes(mode))
  assert(typeof file==='string'&&isAbsolute(file)&&basename(file)==='synthetic.sqlite')
  assert.match(basename(dirname(file)),/^mojing-replay-sqlite-[a-z0-9]+$/i)
  assert.equal(resolve(dirname(dirname(file))).toLowerCase(),temp.toLowerCase())
  assert.equal(realpathSync(dirname(file)).toLowerCase(),dirname(file).toLowerCase())
  assert.equal(existsSync(file),mode==='recover')
  if(mode==='recover')assert.equal(realpathSync(file).toLowerCase(),file.toLowerCase())
  const sql=new DatabaseSync(file)
  sql.exec('PRAGMA synchronous=FULL')
  if(mode==='first'){
    sql.exec('CREATE TABLE battle(id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
    sql.prepare('INSERT INTO battle VALUES(1,?)').run(JSON.stringify(fixture()))
  }
  const read=()=>JSON.parse(sql.prepare('SELECT body FROM battle WHERE id=1').get().body)
  const store={
    get row(){return read()},
    set row(next){
      sql.exec('BEGIN IMMEDIATE')
      sql.prepare('UPDATE battle SET body=? WHERE id=1').run(JSON.stringify(next))
      if(mode==='first' && next.events.length){
        // The lock writes committed earlier. This result write is deliberately still open.
        process.send({at:'uncommitted-result',pid:process.pid})
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)
      }
      sql.exec('COMMIT')
    }
  }
  const submit=worker(store)
  if(mode==='first')submitRound(submit)
  else {
    const before=read()
    assert.deepEqual(Object.keys(before.locks).sort(),['enemy','player'])
    assert.equal(before.turn,1)
    assert.equal(before.events.length,0)
    const args=['enemy',1,'fixture-1',plan('enemy')]
    const receipt=submit(...args), after=read()
    assert.deepEqual(submit(...args),receipt)
    assert.deepEqual(read(),after)
    const clean={row:fixture()}
    submitRound(worker(clean))
    assert.deepEqual(after,clean.row)
    assert.deepEqual(after.events.map(e=>e.seq),[1,2,3,4,5,6,7])
    assert.equal(after.turn,2)
    sql.close()
    console.log('Recovered turn=1 locks=2 seq=0; retried twice: turn=2 seq=7; full row equals uninterrupted control. pid='+process.pid)
  }
}else{
  const dir=mkdtempSync(join(temp,'mojing-replay-sqlite-'))
  const file=join(dir,'synthetic.sqlite')
  const spawn=mode=>fork(self,['child',mode,file],{windowsHide:true})
  const first=spawn('first'),stop=once(first,'exit')
  try {
    const ready=await Promise.race([once(first,'message'),stop.then(()=>{throw Error('premature exit')}),new Promise((_,reject)=>setTimeout(()=>reject(Error('checkpoint timeout')),10000).unref())])
    assert.deepEqual(ready[0],{at:'uncommitted-result',pid:first.pid})
    console.log('Terminating owned child at uncommitted result; pid='+first.pid)
    assert(first.kill('SIGKILL'))
    await stop
  }finally{if(first.exitCode===null && first.signalCode===null)first.kill('SIGKILL')}
  const second=spawn('recover')
  const [code]=await once(second,'exit')
  assert.equal(code,0)
  console.log('PASS fresh process, SQLite transaction rollback, retry deduplication; db='+file)
}
