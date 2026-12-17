import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'

import {makeConfirmedClassGamePilot} from '../../candidates/beta/confirmed-class-game-pilot.mjs'
import { schema } from '../../server/utils/class-status-grants.mjs'
const require=createRequire(new URL('../../package.json',import.meta.url))
const express=require('express'),DB=require('better-sqlite3'),db=new DB(':memory:')
db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,is_guest INTEGER,username TEXT,grade TEXT,class_id_ref TEXT);
CREATE TABLE students(student_no TEXT,grade TEXT,class_id TEXT);
CREATE TABLE school_mojing_game_controls(teacher_id TEXT,campus_id TEXT,term_id TEXT,class_id TEXT,revoked_at INTEGER,PRIMARY KEY(teacher_id,campus_id,term_id,class_id));
INSERT INTO users VALUES ('teacher','teacher',0,'teacher','G7',NULL),('readonly','teacher',0,'readonly','G7',NULL),('alice','student',0,'S001','G7','A'),('bob','student',0,'S002','G7','B'),('missing','student',0,'S003','G7','A');
INSERT INTO students VALUES ('S001','G7','A'),('S002','G7','B');
INSERT INTO school_mojing_game_controls VALUES ('teacher','campus','T','A',NULL);
`)
db.exec('CREATE TABLE classes(id TEXT PRIMARY KEY); CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER); CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);')
db.exec(schema)
db.exec("INSERT INTO school_class_status_grants VALUES ('readonly','A','study.class-status.read',1,NULL)")
db.exec("INSERT INTO classes VALUES ('A'),('B'); INSERT INTO school_confirmed_classes VALUES ('A','teacher',1100,NULL),('B','teacher',1100,NULL); INSERT INTO school_friendly_release_terms VALUES ('campus','T',1000,2000,1); INSERT INTO school_friendly_release_classes VALUES ('campus','T','A',1),('campus','T','B',1);")
let now=1200
const sessions=new Map(['teacher','readonly','alice','bob','missing'].map(n=>['fixture-'+n,n]))
const auth=(req,res,next)=>{const s=sessions.get(req.get('authorization'));if(!s)return res.sendStatus(401);req.userId=s;next()}
const app=express()
app.use(express.json({limit:'1kb'}))
let origin
const cfg={db,Router:express.Router,auth,campusId:'campus',termId:'T',clock:()=>now,allowOrigin:req=>req.get('origin')===origin}
const pilot=makeConfirmedClassGamePilot({...cfg,enabled:true})
app.use('/beta/control',pilot.control)
app.use('/disabled',makeConfirmedClassGamePilot(cfg).control)
db.exec('CREATE TABLE accepted(id TEXT PRIMARY KEY); CREATE TABLE awards(id TEXT PRIMARY KEY REFERENCES accepted(id));')
const accept=db.prepare('INSERT OR IGNORE INTO accepted VALUES (?)')
const award=db.prepare('INSERT OR IGNORE INTO awards SELECT id FROM accepted WHERE id=?')
const awardCount=()=>db.prepare('SELECT COUNT(*) FROM awards').pluck().get()
const settle=db.transaction(id=>award.run(id).changes)
app.post('/beta/new-game',auth,(req,res)=>{
 const r=pilot.runStudent(req,()=>({status:200,body:{accepted:accept.run('fixture-round-1').changes===1}}))
 res.status(r.status).json(r.body)
})
app.get('/courses/lesson',(_req,res)=>res.sendStatus(200))
const host=app.listen(0,'127.0.0.1')
await once(host,'listening')
origin='http://127.0.0.1:'+host.address().port
try{
 const c='/beta/control/classes/A/mojing'
 const req=(p,u,method='GET',body,from=origin)=>fetch(origin+p,{method,headers:{Origin:from,...(u?{Authorization:'fixture-'+u}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined})
 const set=(u,open,p=c)=>req(p,u,'PUT',{open})
 const play=(u)=>req('/beta/new-game',u,'POST',{classId:'A',userId:'alice'})
 assert.equal((await req('/disabled/classes/A/mojing','teacher')).status,404)
 assert.equal((await req(c)).status,401)
 assert.equal((await req(c,'alice')).status,403)
 assert.equal((await set('alice',true)).status,403)
 assert.equal((await set('readonly',true)).status,403)
 assert.equal((await set('teacher',true,'/beta/control/classes/B/mojing')).status,403)
 assert.equal((await req(c,'teacher','PUT',{open:true},'null')).status,403)
 assert.deepEqual(await (await req(c,'teacher')).json(),{open:false})
 assert.equal((await play('alice')).status,403)
 const on=await set('teacher',true);assert.equal(on.headers.get('cache-control'),'private, no-store')
 assert.deepEqual(await on.json(),{open:true})
 assert.equal((await play('alice')).status,200)
 assert.equal((await play('bob')).status,403)
 assert.equal((await play('missing')).status,403)
 assert.deepEqual(await (await set('teacher',false)).json(),{open:false})
 assert.deepEqual(await (await play('alice')).json(),{code:'MOJING_CLASS_CLOSED'})
 // Simulate the authoritative worker consuming work already accepted before the teacher closed.
 // It is intentionally not a public endpoint or a client flag, and is not the real PvP engine.
 assert.equal(awardCount(),0)
 assert.equal(settle.immediate('fixture-round-1'),1)
 assert.equal(settle.immediate('fixture-round-1'),0)
 assert.equal(settle.immediate('never-accepted'),0)
 assert.equal((await set('teacher',true)).status,200)
 assert.deepEqual(await (await play('alice')).json(),{accepted:false})
 assert.equal(settle.immediate('fixture-round-1'),0)
 assert.equal(awardCount(),1)
 assert.equal((await set('teacher',false)).status,200)
 assert.equal((await req('/courses/lesson')).status,200)
 assert.equal((await set('teacher',true)).status,200)
 now=2000
 assert.equal((await play('alice')).status,403)
 assert.equal((await req(c,'teacher')).status,403)
 now=1200
 db.exec("UPDATE school_confirmed_classes SET withdrawn_at=1200 WHERE class_id='A'")
 assert.equal((await play('alice')).status,403)
 assert.equal((await set('teacher',true)).status,403)
 db.exec("UPDATE school_confirmed_classes SET withdrawn_at=NULL WHERE class_id='A'")
 db.exec("UPDATE school_mojing_game_controls SET revoked_at=1")
 assert.equal((await req(c,'teacher')).status,403)
 assert.equal((await set('teacher',true)).status,403)
 console.log('PASS HTTP default off; teacher read/on/off; student blocked immediately; cross-class and unknown roster blocked; study-only control denied; origin, expired term, withdrawn class and revoked grant denied; course unaffected')
}finally{await new Promise(resolve=>host.close(resolve));db.close()}
