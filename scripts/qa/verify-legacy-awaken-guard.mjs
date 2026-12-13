import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import DB from 'better-sqlite3'
import { createAwakenRoute } from '../../server/utils/awakenRoute.js'

function invoke(db, petId, body, userId='qa-owner'){
 const reply={status:200}
 createAwakenRoute(db)({userId,params:{petId},body},{
  status(n){reply.status=n;return this},
  json(result){reply.body=result;return this},
 })
 return reply
}
if(!isMainThread){
 const db=new DB(workerData.file)
 parentPort.postMessage('ready')
 parentPort.once('message',()=>{
  try{parentPort.postMessage(invoke(db,workerData.pet,workerData.body))}
  finally{db.close()}
 })
}else{
 assert.equal(process.platform,'win32')
 const temp=mkdtempSync(join(tmpdir(),'six-awaken-quote-check-'))
 const file=join(temp,'synthetic.sqlite')
 const db=new DB(file)
 try{
  db.pragma('journal_mode = WAL')
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,grade INTEGER,game_points INTEGER);
    CREATE TABLE pets_template(id TEXT PRIMARY KEY,tier INTEGER);
    CREATE TABLE tier_config(tier INTEGER PRIMARY KEY,awaken_cap INTEGER,form_count INTEGER);
    CREATE TABLE player_pets(id TEXT PRIMARY KEY,user_id TEXT,template_id TEXT,awakening_level INTEGER,form INTEGER,level INTEGER);
    CREATE TABLE player_fragments(user_id TEXT,tier INTEGER,count INTEGER,PRIMARY KEY(user_id,tier));
    CREATE TABLE economy_config(key TEXT PRIMARY KEY,value_json TEXT NOT NULL);
    INSERT INTO users VALUES('qa-owner',7,500),('qa-other',7,500);
    INSERT INTO pets_template VALUES('qa-pet',1);
    INSERT INTO tier_config VALUES(1,2,3);
    INSERT INTO player_pets VALUES('alpha','qa-owner','qa-pet',0,1,5),('beta','qa-owner','qa-pet',0,1,5),('legacy','qa-owner','qa-pet',0,1,5);
    INSERT INTO player_fragments VALUES('qa-owner',1,7),('qa-owner',2,200);
    INSERT INTO economy_config VALUES('awaken','{"tier1":100}'),('gradeCoef','{"7":0.6}'),('fragment','{"payRatio":0.5}');`)
  const snap=()=>['users','player_pets','player_fragments','economy_config'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all())
  const updatePrice=v=>db.prepare("UPDATE economy_config SET value_json=? WHERE key='awaken'").run(JSON.stringify({tier1:v}))
  const fragments=v=>db.prepare("UPDATE player_fragments SET count=? WHERE user_id='qa-owner' AND tier=1").run(v)
  const current=pet=>({pet:db.prepare('SELECT awakening_level,form,level FROM player_pets WHERE id=?').get(pet),
    balance:db.prepare("SELECT game_points FROM users WHERE id='qa-owner'").get().game_points,
    shards:db.prepare("SELECT count FROM player_fragments WHERE user_id='qa-owner' AND tier=1").get().count})
  const body={expectedQuote:{pointsCost:53,fragmentCost:7,fromAwakening:0,form:1}}
  function checkNoEffect(status, payload, code, user){
   const before=snap(), reply=invoke(db,'alpha',payload,user)
   assert.equal(reply.status,status); if(code)assert.equal(reply.body.code,code)
   assert.deepEqual(snap(),before)
  }
  for(const invalid of [null,[],{}, {...body.expectedQuote,unit:'study-coin'}, {...body.expectedQuote,pointsCost:'53'}, {...body.expectedQuote,pointsCost:-1}, {...body.expectedQuote,form:0}])
    checkNoEffect(400,{expectedQuote:invalid},'INVALID_AWAKEN_QUOTE')
  checkNoEffect(404,body,null,'qa-other')
  updatePrice(110)
  checkNoEffect(409,body,'AWAKEN_QUOTE_CHANGED')
  updatePrice(100);fragments(3)
  checkNoEffect(409,body,'AWAKEN_QUOTE_CHANGED')
  fragments(7)
  for(const fields of [{form:2},{fromAwakening:1},{pointsCost:0},{fragmentCost:0}]){
   checkNoEffect(409,{expectedQuote:{...body.expectedQuote,...fields}},'AWAKEN_QUOTE_CHANGED')
  }
  const direct=invoke(db,'alpha',body)
  assert.equal(direct.status,200)
  assert.equal(direct.body.cost,53);assert.equal(direct.body.fragmentCost,7)
  assert.deepEqual(current('alpha'),{pet:{awakening_level:1,form:2,level:5},balance:447,shards:0})
  checkNoEffect(409,body,'AWAKEN_QUOTE_CHANGED')

  fragments(7)
  const workers=[0,1].map(()=>new Worker(new URL(import.meta.url),{workerData:{file,pet:'beta',body}}))
  const stage=worker=>new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject)})
  assert.deepEqual(await Promise.all(workers.map(stage)),['ready','ready'])
  const replies=workers.map(stage)
  workers.forEach(worker=>worker.postMessage('go'))
  const outcomes=await Promise.all(replies)
  assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409])
  assert.equal(outcomes.find(x=>x.status===409).body.code,'AWAKEN_QUOTE_CHANGED')
  assert.deepEqual(current('beta'),{pet:{awakening_level:1,form:2,level:5},balance:394,shards:0})
  await Promise.all(workers.map(worker=>worker.terminate()))

  const legacy=invoke(db,'legacy',undefined)
  assert.equal(legacy.status,200)
  assert.deepEqual(legacy.body,{success:true,newLevel:1,awakeningLevel:1,form:2,formChanged:true,cost:60,totalCost:60,fragmentCost:0,newPoints:334})
  assert.deepEqual(current('legacy'),{pet:{awakening_level:1,form:2,level:5},balance:334,shards:0})
  assert.equal(db.prepare("SELECT count FROM player_fragments WHERE user_id='qa-owner' AND tier=2").get().count,200)
  console.log('PASS Windows SQLite guarded: malformed and other owner no write; price/fragment/form/stage changes and replay 409 unchanged; guarded 53+7; two concurrent independent connections 200+409 exactly one charge; old no-body shape unchanged.')
 }finally{db.close();for(const f of [file,file+'-wal',file+'-shm'])if(existsSync(f))unlinkSync(f);rmdirSync(temp)}
}
