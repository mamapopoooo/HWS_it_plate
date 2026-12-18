import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename, dirname } from 'node:path'

import { makeConfirmedSingleClassGamePilot } from '../../candidates/beta/confirmed-class-game-pilot.mjs'

if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1')throw Error('Local synthetic QA only')
const require=createRequire(import.meta.url)
const express=require('express'),DB=require('better-sqlite3')
const tempRoot=realpathSync(tmpdir()), dir=mkdtempSync(join(tempRoot,'mojing-single-class-'))
const file=join(dir,'fixture.sqlite3')
const db=new DB(file), blank=new DB(':memory:'), unowned=new DB(':memory:')
unowned.exec('CREATE TABLE classes(id TEXT PRIMARY KEY)')
db.exec(`
 CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,is_guest INTEGER,username TEXT,grade TEXT,class_id_ref TEXT);
 CREATE TABLE classes(id TEXT PRIMARY KEY,user_id TEXT);
 CREATE TABLE students(student_no TEXT,grade TEXT,class_id TEXT);
 CREATE TABLE school_confirmed_classes(class_id TEXT PRIMARY KEY,confirmed_at INTEGER,withdrawn_at INTEGER);
 CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER);
 CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);
 CREATE TABLE school_mojing_game_controls(teacher_id TEXT,campus_id TEXT,term_id TEXT,class_id TEXT,revoked_at INTEGER,PRIMARY KEY(teacher_id,campus_id,term_id,class_id));
 INSERT INTO users VALUES
 ('teacher-a','teacher',0,'teacher-a',NULL,NULL),
 ('teacher-b','teacher',0,'teacher-b',NULL,NULL),
 ('teacher-guest','teacher',1,'teacher-guest',NULL,NULL),
 ('admin','admin',0,'admin',NULL,NULL),
 ('pupil','student',0,'fixture-pupil','G7','A');
 INSERT INTO classes VALUES ('A','teacher-a'),('B','teacher-a');
 INSERT INTO students VALUES ('fixture-pupil','G7','A');
 INSERT INTO school_confirmed_classes VALUES ('A',1100,NULL),('B',1100,NULL);
 INSERT INTO school_friendly_release_terms VALUES ('campus','term',1000,2000,1);
 INSERT INTO school_friendly_release_classes VALUES ('campus','term','A',1),('campus','term','B',1);
 INSERT INTO school_mojing_game_controls VALUES ('teacher-a','campus','term','A',NULL),('teacher-a','campus','term','B',NULL),
 ('teacher-b','campus','term','A',NULL),('teacher-guest','campus','term','A',NULL),('admin','campus','term','A',NULL);
 CREATE TABLE accepted(marker TEXT PRIMARY KEY);
 CREATE TABLE qa_release(approved INTEGER,releaseGeneration INTEGER,revokedThroughGeneration INTEGER);
 INSERT INTO qa_release VALUES (1,1,0);
`)

const app=express()
app.use(express.json({limit:'1kb'}))
const sessions=new Map(['teacher-a','teacher-b','teacher-guest','admin','pupil'].map(id=>['fixture-'+id,id]))
function auth(req,res,next){
 const id=sessions.get(req.get('authorization'))
 if(!id)return res.sendStatus(401)
 req.userId=id
 next()
}

let origin,now=1200,operations=0,reopened
const releaseRow=db.prepare('UPDATE qa_release SET approved=?,releaseGeneration=?,revokedThroughGeneration=?')
const release=(approved,generation,revokedThrough)=>releaseRow.run(Number(approved),generation,revokedThrough)
const proofOn=connection=>{
 const {approved,...generation}=connection.prepare('SELECT * FROM qa_release').get()
 return {approved:approved===1,...generation,campusId:'campus',termId:'term',classId:'A'}
}
const proof=()=>proofOn(db)
const cfg={db,Router:express.Router,auth,allowOrigin:req=>req.get('origin')===origin,
 campusId:'campus',termId:'term',classId:'A',clock:()=>now,enabled:true,readDeploymentApproval:proof}
const good=makeConfirmedSingleClassGamePilot(cfg)
app.use('/pilot',good.control)
app.use('/missing',makeConfirmedSingleClassGamePilot({...cfg,db:blank,readDeploymentApproval:undefined}).control)
app.use('/disabled',makeConfirmedSingleClassGamePilot({...cfg,db:blank,enabled:false,readDeploymentApproval:proof}).control)
app.use('/wrong-campus',makeConfirmedSingleClassGamePilot({...cfg,db:blank,readDeploymentApproval:()=>({...proof(),campusId:'other'})}).control)
app.use('/wrong-term',makeConfirmedSingleClassGamePilot({...cfg,db:blank,readDeploymentApproval:()=>({...proof(),termId:'other'})}).control)
app.use('/wrong-class',makeConfirmedSingleClassGamePilot({...cfg,db:blank,readDeploymentApproval:()=>({...proof(),classId:'B'})}).control)
app.use('/unprovisioned',makeConfirmedSingleClassGamePilot({...cfg,db:blank,readDeploymentApproval:proof}).control)
assert.equal(blank.prepare('SELECT count(*) FROM sqlite_schema').pluck().get(),0)
assert.equal(unowned.prepare("SELECT count(*) FROM sqlite_schema WHERE type='table'").pluck().get(),1)
app.use('/unowned',makeConfirmedSingleClassGamePilot({...cfg,db:unowned,readDeploymentApproval:proof}).control)
app.post('/play',auth,(req,res)=>{
 const result=good.runStudent(req,()=>({status:200,body:{wrote:db.prepare("INSERT INTO accepted VALUES (?)").run('fixture-'+(++operations)).changes}}))
 res.status(result.status).json(result.body)
})

const host=app.listen(0,'127.0.0.1')
await once(host,'listening')
origin='http://127.0.0.1:'+host.address().port
const path='/classes/A/mojing',bound='/pilot'+path
const req=(p,user,method='GET',body)=>fetch(origin+p,{method,headers:{Origin:origin,
 ...(user?{Authorization:'fixture-'+user}:{}),...(body?{'Content-Type':'application/json'}:{})},
 ...(body?{body:JSON.stringify(body)}:{})})
const set=(actor,open=true,p=bound)=>req(p,actor,'PUT',{open})
const changes=()=>db.prepare('SELECT total_changes()').pluck().get()
async function denied(check){
 const before=changes()
 assert.equal((await check()).status,403)
 assert.equal(changes(),before)
}
const updateOwner=value=>db.prepare("UPDATE classes SET user_id=? WHERE id='A'").run(value)
try{
 for(const mount of ['missing','disabled','wrong-campus','wrong-term','wrong-class','unprovisioned','unowned'])
  assert.equal((await set('teacher-a',true,'/'+mount+path)).status,404)
 assert.equal((await req(bound)).status,401)
 assert.equal((await req(bound+'?actor=teacher-a','pupil')).status,403)
 assert.equal((await req(bound,'teacher-b','PUT',{open:true,userId:'teacher-a',role:'teacher'})).status,400)
 await denied(()=>set('teacher-b')) // Independent grant cannot replace current ownership.
 await denied(()=>set('teacher-a',true,'/pilot/classes/B/mojing')) // Even when this actor owns B and has its grant.
 for(const actor of ['teacher-guest','admin']){
  updateOwner(actor)
  await denied(()=>set(actor))
 }
 updateOwner('teacher-a')
 assert.deepEqual(await (await req(bound,'teacher-a')).json(),{open:false})
 assert.deepEqual(await (await set('teacher-a')).json(),{open:true})
 assert.deepEqual(await (await req('/play','pupil','POST')).json(),{wrote:1})
 release(false,1,1) // Trusted publisher commits its revocation independently of requests.
 await denied(()=>set('teacher-a'))
 await denied(()=>req('/play','pupil','POST'))
 release(true,1,1)
 await denied(()=>req('/play','pupil','POST')) // An attempt to reuse generation 1 with its persisted watermark.
 assert.equal((await req(bound,'teacher-a')).status,403)
 release(true,2,1)
 assert.deepEqual(await (await req(bound,'teacher-a')).json(),{open:false})
 await denied(()=>req('/play','pupil','POST'))
 reopened=new DB(file)
 const reopenedHost=makeConfirmedSingleClassGamePilot({...cfg,db:reopened,readDeploymentApproval:()=>proofOn(reopened)})
 app.use('/reopened',reopenedHost.control)
 assert.deepEqual(await (await req('/reopened'+path,'teacher-a')).json(),{open:false})
 assert.deepEqual(await (await set('teacher-a')).json(),{open:true})
 assert.deepEqual(await (await req('/play','pupil','POST')).json(),{wrote:1})
 now=2000
 await denied(()=>set('teacher-a'))
 await denied(()=>req('/play','pupil','POST'))
 release(true,2,2)
 db.exec('UPDATE school_friendly_release_terms SET ends_at=3000')
 await denied(()=>req('/play','pupil','POST'))
 release(true,3,2)
 assert.deepEqual(await (await req(bound,'teacher-a')).json(),{open:false})
 await denied(()=>req('/play','pupil','POST'))
 assert.deepEqual(await (await set('teacher-a')).json(),{open:true})
 updateOwner('teacher-b')
 await denied(()=>set('teacher-a',false))
 assert.deepEqual(await (await req(bound,'teacher-b')).json(),{open:true})
 assert.deepEqual(await (await set('teacher-b',false)).json(),{open:false})
 await denied(()=>req('/play','pupil','POST'))
 updateOwner('teacher-a')
 db.exec("UPDATE school_mojing_game_controls SET revoked_at=2200 WHERE teacher_id='teacher-a' AND class_id='A'")
 await denied(()=>set('teacher-a'))
 db.exec("UPDATE school_mojing_game_controls SET revoked_at=NULL")
 db.exec("UPDATE school_confirmed_classes SET withdrawn_at=2200 WHERE class_id='A'")
 await denied(()=>set('teacher-a'))
 assert.equal(operations,2)
 assert.equal(db.prepare('SELECT count(*) FROM accepted').pluck().get(),2)
 assert.deepEqual(db.prepare('SELECT release_generation,allow FROM mojing_class_release_gate ORDER BY release_generation').all(),
  [{release_generation:1,allow:1},{release_generation:2,allow:1},{release_generation:3,allow:0}])
 assert.equal(blank.prepare('SELECT count(*) FROM sqlite_schema').pluck().get(),0)
 assert.equal(unowned.prepare("SELECT count(*) FROM sqlite_schema WHERE type='table'").pluck().get(),1)
 console.log('PASS single-class teacher scope: confirmed owner + independent grant + deployment approval; live transfer, guest/admin, cross-class, revoked grant, elapsed term, withdrawal and missing config fail closed; open-session revocation and expiry deny without writes, old generation cannot reopen, new generation closed on a fresh SQLite connection until explicit teacher action')
}finally{
 await new Promise(resolve=>host.close(resolve))
 db.close()
 blank.close()
 unowned.close()
 reopened?.close()
 const target=realpathSync(dir)
 if(target===dir&&dirname(target)===tempRoot&&/^mojing-single-class-[a-z0-9]{6}$/i.test(basename(target)))
  rmSync(target,{recursive:true,force:true})
}
