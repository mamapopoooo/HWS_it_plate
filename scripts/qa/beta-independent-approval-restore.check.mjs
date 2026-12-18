import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeConfirmedSingleClassGamePilot } from '../../candidates/beta/confirmed-class-game-pilot.mjs'

if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1')throw Error('Synthetic local QA only')
const require=createRequire(import.meta.url)
const express=require('express'), DB=require('better-sqlite3')
const tempRoot=realpathSync(tmpdir())
const className='classroom.sqlite', authorityName='deployment-authority.sqlite'
const verifiedDir=value=>{
 const target=realpathSync(value)
 if(target!==value||dirname(target)!==tempRoot||!/^mojing-independent-approval-[a-z0-9]{6}$/i.test(basename(target)))throw Error('Expected own synthetic QA directory')
 return target
}
const readDb=(file,fn)=>{
 const db=new DB(file,{readonly:true,fileMustExist:true})
 try{return fn(db)}finally{db.close()}
}
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const scope=Object.freeze({campusId:'fixture-campus',termId:'fixture-term',classId:'fixture-class'})
const control='/classes/fixture-class/mojing'
const deadline=async(promise,label)=>{
 let timer
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out')),6000)})])}
 finally{clearTimeout(timer)}
}
function seedClass(db){
 db.exec(`
  CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,is_guest INTEGER,username TEXT,grade TEXT,class_id_ref TEXT);
  CREATE TABLE classes(id TEXT PRIMARY KEY,user_id TEXT);
  CREATE TABLE students(student_no TEXT,grade TEXT,class_id TEXT);
  CREATE TABLE school_confirmed_classes(class_id TEXT PRIMARY KEY,confirmed_at INTEGER,withdrawn_at INTEGER);
  CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER);
  CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);
  CREATE TABLE school_mojing_game_controls(teacher_id TEXT,campus_id TEXT,term_id TEXT,class_id TEXT,revoked_at INTEGER,PRIMARY KEY(teacher_id,campus_id,term_id,class_id));
  CREATE TABLE accepted(sequence INTEGER PRIMARY KEY);
  INSERT INTO users VALUES
   ('fixture-teacher','teacher',0,'fixture-teacher',NULL,NULL),
   ('fixture-student','student',0,'fixture-pupil','G7','fixture-class');
  INSERT INTO classes VALUES ('fixture-class','fixture-teacher');
  INSERT INTO students VALUES ('fixture-pupil','G7','fixture-class');
  INSERT INTO school_confirmed_classes VALUES ('fixture-class',1100,NULL);
  INSERT INTO school_friendly_release_terms VALUES ('fixture-campus','fixture-term',1000,2000,1);
  INSERT INTO school_friendly_release_classes VALUES ('fixture-campus','fixture-term','fixture-class',1);
  INSERT INTO school_mojing_game_controls VALUES ('fixture-teacher','fixture-campus','fixture-term','fixture-class',NULL);
 `)
}
function playFixtureHost(directory){
 if(!process.send||!process.connected)throw Error('Fixture host requires its local QA supervisor')
 const dir=verifiedDir(directory)
 const db=new DB(join(dir,className),{fileMustExist:true})
 const authority=new DB(join(dir,authorityName),{readonly:true,fileMustExist:true})
 const readProof=authority.prepare(`SELECT campusId,termId,classId,approved,releaseGeneration,revokedThroughGeneration
  FROM qa_deployment_approval WHERE campusId=? AND termId=? AND classId=?`)
 const app=express()
 app.use(express.json({limit:'1kb'}))
 const sessions=new Map([['fixture-synthetic-teacher','fixture-teacher'],['fixture-synthetic-student','fixture-student']])
 const auth=(req,res,next)=>{
  const actor=sessions.get(req.get('authorization'))
  if(!actor)return res.sendStatus(401)
  req.userId=actor
  next()
 }
 let origin
 const pilot=makeConfirmedSingleClassGamePilot({...scope,db,Router:express.Router,auth,
  allowOrigin:req=>req.get('origin')===origin,clock:()=>1200,enabled:true,
  readDeploymentApproval:expected=>{
   const row=readProof.get(expected.campusId,expected.termId,expected.classId)
   return row&&{...row,approved:row.approved===1}
  }
 })
 app.use('/pilot',pilot.control)
 app.post('/play',auth,(req,res)=>{
  const result=pilot.runStudent(req,()=>({status:200,body:{wrote:db.prepare('INSERT INTO accepted DEFAULT VALUES').run().changes}}))
  res.status(result.status).json(result.body)
 })
 const server=app.listen(0,'127.0.0.1',()=>{
  origin='http://127.0.0.1:'+server.address().port
  process.send({origin,pid:process.pid})
 })
 process.once('message',message=>{
  if(message!=='stop')return
  server.close(error=>{
   db.close()
   authority.close()
   process.exitCode=error?1:0
   if(process.connected)process.disconnect()
  })
 })
}
async function check(){
 const dir=verifiedDir(mkdtempSync(join(tempRoot,'mojing-independent-approval-')))
 const children=new Set()
 let authority
 try{
  const classroom=join(dir,className), authorityFile=join(dir,authorityName)
  const backup=join(dir,'classroom-point-in-time.sqlite')
  const seed=new DB(classroom)
  try{seedClass(seed)}finally{seed.close()}
  authority=new DB(authorityFile)
  authority.exec(`
   CREATE TABLE qa_deployment_approval(campusId TEXT NOT NULL,termId TEXT NOT NULL,classId TEXT NOT NULL,approved INTEGER NOT NULL,
   releaseGeneration INTEGER NOT NULL,revokedThroughGeneration INTEGER NOT NULL,PRIMARY KEY(campusId,termId,classId));
   INSERT INTO qa_deployment_approval VALUES ('fixture-campus','fixture-term','fixture-class',1,1,0);
  `)
  const publish=authority.prepare('UPDATE qa_deployment_approval SET approved=?,releaseGeneration=?,revokedThroughGeneration=?')
  const readApproval=()=>readDb(authorityFile,db=>db.prepare('SELECT approved,releaseGeneration,revokedThroughGeneration FROM qa_deployment_approval').get())
  const count=()=>readDb(classroom,db=>db.prepare('SELECT count(*) FROM accepted').pluck().get())
  const gates=()=>readDb(classroom,db=>db.prepare('SELECT release_generation,allow FROM mojing_class_release_gate ORDER BY release_generation').all())
  const pids=[]
  const start=async()=>{
   const child=fork(fileURLToPath(import.meta.url),['--host',dir],{execArgv:[],stdio:['ignore','inherit','inherit','ipc'],
    env:{SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'test',MOJING_BETA_LOOPBACK_QA:'1'}})
   children.add(child)
   const [message]=await deadline(Promise.race([once(child,'message'),once(child,'exit').then(([code])=>{throw Error('Fixture child exited '+code)})]),'Local fixture startup')
   assert.equal(message.pid,child.pid)
   assert.match(message.origin,/^http:\/\/127\.0\.0\.1:[0-9]+$/)
   pids.push(child.pid)
   return {child,origin:message.origin}
  }
  const stop=async({child})=>{
   if(child.exitCode!==null||child.signalCode!==null)throw Error('Fixture child not running')
   const exited=once(child,'exit')
   child.send('stop')
   assert.deepEqual(await deadline(exited,'Local fixture shutdown'),[0,null])
   children.delete(child)
  }
  const req=(host,path,actor,method='GET',body)=>fetch(host.origin+path,{method,
   headers:{Authorization:'fixture-synthetic-'+actor,Origin:host.origin,...(body?{'Content-Type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(4000)})
  const status=host=>req(host,'/pilot'+control,'teacher')
  const open=host=>req(host,'/pilot'+control,'teacher','PUT',{open:true})
  const play=host=>req(host,'/play','student','POST')
  const closed=async(host,expected)=>{
   assert.equal((await play(host)).status,403)
   assert.equal(count(),expected)
  }
  let host=await start()
  assert.deepEqual(await (await status(host)).json(),{open:false})
  assert.deepEqual(await (await open(host)).json(),{open:true})
  assert.deepEqual(await (await play(host)).json(),{wrote:1})
  assert.equal(count(),1)
  await stop(host)

  // Take a plain SQLite backup of exactly the synthetic classroom database, not the beta archive format.
  const stoppedClass=new DB(classroom,{readonly:true,fileMustExist:true})
  try{await stoppedClass.backup(backup)}finally{stoppedClass.close()}
  assert.equal(readDb(backup,db=>db.prepare("SELECT COUNT(*) FROM sqlite_schema WHERE name='qa_deployment_approval'").pluck().get()),0)
  assert.deepEqual(readDb(backup,db=>db.prepare('SELECT release_generation,allow FROM mojing_class_release_gate').get()),{release_generation:1,allow:1})

  host=await start()
  assert.deepEqual(await (await status(host)).json(),{open:true})
  assert.deepEqual(await (await play(host)).json(),{wrote:1})
  assert.equal(count(),2)
  publish.run(0,1,1)
  await closed(host,2) // Existing listening host reads the independently persisted revocation.
  publish.run(1,1,1)
  await closed(host,2) // Restoring the approval bit cannot reset the persisted revoked-through generation.
  await stop(host)

  const authorityHash=sha(authorityFile), oldClassHash=sha(backup)
  assert.notEqual(sha(classroom),oldClassHash)
  copyFileSync(backup,classroom)
  assert.equal(sha(classroom),oldClassHash)
  assert.equal(sha(authorityFile),authorityHash)
  assert.equal(count(),1)
  assert.deepEqual(gates(),[{release_generation:1,allow:1}])
  assert.deepEqual(readApproval(),{approved:1,releaseGeneration:1,revokedThroughGeneration:1})

  host=await start() // New process and SQLite handles after real classroom-byte restore.
  assert.equal((await status(host)).status,404)
  await closed(host,1)
  assert.equal(sha(authorityFile),authorityHash)
  await stop(host)

  publish.run(1,2,1)
  host=await start() // New trusted release, but restored generation 1 still physically open in the database.
  assert.deepEqual(await (await status(host)).json(),{open:false})
  await closed(host,1)
  assert.deepEqual(gates(),[{release_generation:1,allow:1}])
  assert.deepEqual(await (await open(host)).json(),{open:true})
  assert.deepEqual(await (await play(host)).json(),{wrote:1})
  assert.equal(count(),2)
  assert.deepEqual(gates(),[{release_generation:1,allow:1},{release_generation:2,allow:1}])
  await stop(host)
  assert.equal(new Set(pids).size,4)
  console.log('PASS independent on-disk authority: live host blocks after revocation, classroom alone restored to old open bytes, revoked generation stays closed after a real cold child start, renewed generation needs explicit teacher open; 4 clean child lifecycles')
 }finally{
  try{
   for(const child of children){
    if(child.exitCode!==null||child.signalCode!==null){children.delete(child);continue}
    try{
     const exited=once(child,'exit')
     child.kill()
     await deadline(exited,'QA-owned child cleanup')
     children.delete(child)
    }catch{}
   }
  }finally{
   try{authority?.close()}finally{
    if(children.size===0)rmSync(verifiedDir(dir),{recursive:true,force:true})
   }
  }
 }
}
if(process.argv[2]==='--host')playFixtureHost(process.argv[3])
else await check()
