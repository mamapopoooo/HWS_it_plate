import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename,dirname,join } from 'node:path'
import { isMainThread,parentPort,Worker,workerData } from 'node:worker_threads'

const catalog=JSON.parse(readFileSync(new URL('../../docs/seeds/pets.json',import.meta.url),'utf8'))
const pack=Object.freeze(['pet_luwu','pet_zheng','pet_yingzhao'])
const PACK='qa-shape-only-starter-v1'

// Independent QA schema only. Never opens any application DB or mounts a route.
function fixture(){
 const root=mkdtempSync(join(tmpdir(),'mojing-starter-synthetic-'))
 const path=join(root,'qa.sqlite')
 const open=()=>new DatabaseSync(path)
 const db=open()
 db.exec(`
 CREATE TABLE students(id TEXT PRIMARY KEY,role TEXT,is_guest INTEGER,class_points INTEGER,game_points INTEGER,study_coins INTEGER);
 CREATE TABLE pets_template(id TEXT PRIMARY KEY,tier INTEGER,is_active INTEGER);
 CREATE TABLE player_pets(id TEXT PRIMARY KEY,user_id TEXT,template_id TEXT,level INTEGER,exp INTEGER,equipped_skills TEXT);
 CREATE TABLE qa_starter_receipt(user_id TEXT,pack TEXT,body TEXT NOT NULL,PRIMARY KEY(user_id,pack));
 INSERT INTO students VALUES ('qa-zero','student',0,0,0,0),('qa-existing','student',0,0,0,0),('qa-fault','student',0,0,0,0),
 ('qa-guest','student',1,0,0,0),('qa-admin','admin',0,0,0,0);
 `)
 for(const p of catalog.pets)db.prepare('INSERT INTO pets_template VALUES(?,?,1)').run(p.id,p.tier)
 return {db,open,path}
}

function claim(db,viewer,{failAfterFirst=false}={}){
 return transaction(db,()=>{
   const who=db.prepare('SELECT id FROM students WHERE id=? AND role=? AND is_guest=0').get(viewer,'student')
   if(!who)return null
   const receipt=db.prepare('SELECT body FROM qa_starter_receipt WHERE user_id=? AND pack=?').get(who.id,PACK)
   if(receipt)return JSON.parse(receipt.body)
   const active=db.prepare('SELECT id FROM pets_template WHERE tier=1 AND is_active=1 AND id IN (?,?,?)').all(...pack)
   if(active.length!==pack.length)return null
   const prior=db.prepare('SELECT id,template_id FROM player_pets WHERE user_id=? ORDER BY id').all(who.id)
   const missing=pack.filter(template=>!prior.some(p=>p.template_id===template))
   if(prior.length+missing.length>6)return null // preserve old inventory capacity in this seam
   const instances=[]
   for(const template of pack){
    const held=prior.find(p=>p.template_id===template)
    const id=held?.id??[PACK,who.id,template].join(':')
    if(!held){
      db.prepare("INSERT INTO player_pets VALUES (?,?,?,1,0,'[]')").run(id,who.id,template)
      if(failAfterFirst)throw Error('qa injection')
    }
    instances.push(id)
   }
   const document={kind:'qa-inventory-only',eligible:true,instances}
   db.prepare('INSERT INTO qa_starter_receipt VALUES(?,?,?)').run(who.id,PACK,JSON.stringify(document))
   return document
 })
}
function transaction(db,fn){
 db.exec('BEGIN IMMEDIATE')
 try{const result=fn();db.exec('COMMIT');return result}
 catch(e){db.exec('ROLLBACK');throw e}
}
const inventory=(db,viewer)=>db.prepare('SELECT * FROM player_pets WHERE user_id=? ORDER BY id').all(viewer)
const funds=db=>db.prepare('SELECT id,class_points,game_points,study_coins FROM students ORDER BY id').all()
const changes=db=>db.prepare('SELECT total_changes() AS n').get().n

if(!isMainThread){
 const path=workerData.path
 assert.equal(basename(path),'qa.sqlite')
 assert.equal(dirname(dirname(path)).toLowerCase(),tmpdir().toLowerCase())
 assert.match(basename(dirname(path)),/^mojing-starter-synthetic-/)
 const db=new DatabaseSync(path)
 try{db.exec('PRAGMA busy_timeout=5000');parentPort.postMessage(claim(db,'qa-zero'))}
 finally{db.close()}
}else{
test('three distinct common template assets and an explicit healing blocker',()=>{
 const roles=pack.map(id=>catalog.pets.find(p=>p.id===id))
 assert.deepEqual(roles.map(p=>[p.id,p.tier,p.role]),[
   ['pet_luwu',1,'守卫'],['pet_zheng',1,'输出'],['pet_yingzhao',1,'速攻']
 ])
 for(const p of roles){
  const expected='/pet-garden/pets/'+p.id.slice(4)+'/form1.webp'
  assert.equal(p.formImages['1'],expected)
  const blob=readFileSync(new URL('../../public'+expected.replace('/pet-garden',''),import.meta.url))
  assert.equal(blob.toString('ascii',0,4),'RIFF')
  assert.equal(blob.toString('ascii',8,12),'WEBP')
 }
 assert.equal(catalog.pets.find(p=>p.id==='pet_chiru').role,'治疗')
 assert.equal(roles.some(p=>p.role==='治疗'),false)
})
test('zero coins and points can prepare three owned instances, with no fake unlocked skills',()=>{
 const {db,open}=fixture()
 const before=funds(db), initial=claim(db,'qa-zero')
 assert.equal(initial.eligible,true)
 assert.equal(new Set(initial.instances).size,3)
 assert.deepEqual(inventory(db,'qa-zero').map(p=>p.template_id).sort(),[...pack].sort())
 assert.ok(inventory(db,'qa-zero').every(p=>p.level===1&&p.exp===0&&p.equipped_skills==='[]'))
 assert.deepEqual(funds(db),before)
 const writes=changes(db)
 assert.deepEqual(claim(db,'qa-zero'),initial)
 assert.equal(changes(db),writes)
 db.close()
 const next=open()
 try{
  assert.deepEqual(claim(next,'qa-zero'),initial)
  assert.equal(changes(next),0)
  assert.equal(inventory(next,'qa-zero').length,3)
  assert.deepEqual(funds(next),before)
 }finally{next.close()}
})
test('existing ownership is retained; missing templates roll back as a unit; reject admin and guest',()=>{
 const {db}=fixture()
 try{
  db.prepare("INSERT INTO player_pets VALUES('held','qa-existing','pet_luwu',5,99,'[]')").run()
  assert.ok(claim(db,'qa-existing').instances.includes('held'))
  assert.equal(inventory(db,'qa-existing').length,3)
  assert.equal(inventory(db,'qa-existing').find(p=>p.id==='held').exp,99)
  assert.throws(()=>claim(db,'qa-fault',{failAfterFirst:true}),/qa injection/)
  assert.deepEqual(inventory(db,'qa-fault'),[])
  assert.equal(db.prepare('SELECT count(*) AS n FROM qa_starter_receipt WHERE user_id=?').get('qa-fault').n,0)
  db.prepare("UPDATE pets_template SET is_active=0 WHERE id='pet_zheng'").run()
  assert.equal(claim(db,'qa-fault'),null)
  assert.deepEqual(inventory(db,'qa-fault'),[])
  const before=changes(db)
  for(const person of ['qa-admin','qa-guest','qa-missing'])assert.equal(claim(db,person),null)
  assert.equal(changes(db),before)
 }finally{db.close()}
})


test('four independent SQLite connections cannot duplicate a first claim',async()=>{
 const {db,path}=fixture()
 try{
  const worker=()=>new Promise((resolve,reject)=>{
   const w=new Worker(new URL(import.meta.url),{workerData:{path}})
   w.once('message',resolve);w.once('error',reject)
   w.once('exit',code=>{if(code!==0)reject(new Error('Worker exit '+code))})
  })
  const results=await Promise.all(Array.from({length:4},worker))
  assert.ok(results[0].eligible)
  for(const result of results)assert.deepEqual(result,results[0])
  assert.equal(inventory(db,'qa-zero').length,3)
  assert.equal(db.prepare("SELECT count(*) AS n FROM qa_starter_receipt WHERE user_id='qa-zero'").get().n,1)
 }finally{db.close()}
})
}
