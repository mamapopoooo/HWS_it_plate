import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'

assert.equal(process.platform,'win32')
process.env.PET_GARDEN_DB=':memory:'
const { db,initDb }=await import('../server/db.js')
assert.ok(db.prepare('PRAGMA database_list').all().every(x=>!x.file))
initDb()
for(const [file,fn] of [['migrate-v2.js','migrateV2'],['migrate-v3.js','migrateV3'],['migrate-roster.js','migrateRoster'],['import-seeds.js','importSeeds']]){
  (await import('../server/game/'+file))[fn]()
}
;(await import('../server/utils/userSchema.js')).ensureUserColumns()
const { generateToken }=await import('../server/utils/token.js')
if (!db.prepare('PRAGMA table_info(users)').all().some(x=>x.name==='is_active')) db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER DEFAULT 1')
const classId='qa-roster-class'
db.prepare('INSERT INTO classes (id,name) VALUES (?,?)').run(classId,'Fictional QA')
function user(id,username,role,isGuest,active,hasRoster){
 db.prepare('INSERT INTO users (id,username,password_hash,role,grade,class_id_ref,is_guest,game_points,is_active) VALUES (?,?,?,?,7,?,?,?,?)')
   .run(id,username,'has-no-password',role,classId,isGuest,11,active)
 if(hasRoster)db.prepare('INSERT INTO students (id,student_no,name,grade,class_id) VALUES (?,?,?,7,?)').run('roster-'+id,username,'Fictional '+id,classId)
}
user('owned','qa-1','student',0,1,true)
user('other','qa-2','student',0,1,true)
user('admin','qa-3','admin',0,1,false)
user('disabled','qa-4','student',0,0,true)
user('not-rostered','qa-5','student',0,1,false)
user('guest-row','guest','student',1,1,false)
const active=db.prepare('SELECT id,name FROM pets_template WHERE is_active=1 ORDER BY id LIMIT 4').all()
assert.equal(active.length,4)
const insert=db.prepare('INSERT INTO player_pets(id,user_id,template_id,nickname,level) VALUES (?,?,?,?,?)')
for(let i=0;i<3;i++)insert.run('instance-'+i,'owned',active[i].id,'Fictional companion '+i,2+i)
insert.run('other-instance','other',active[0].id,'Other fictional,' ,1)
insert.run('retired-instance','owned',active[3].id,'Retired fictional',1)
db.prepare('UPDATE pets_template SET is_active=0 WHERE id=?').run(active[3].id)
const tables=['users','player_pets','pvp_rankings','battle_records','game_points_records']
const snapshot=()=>({changes:db.prepare('SELECT total_changes() total').get().total,rows:tables.map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all())})
const before=snapshot()
const path='/battle/practice/roster/check'
async function loadRouter(nodeEnv,flag,id) {
 process.env.NODE_ENV=nodeEnv;process.env.PET_GARDEN_RANKED_PRACTICE=flag
 return (await import('../server/routes/game-v2.js?qa-roster-'+id)).default
}
const prod=await loadRouter('production','1','prod')
const off=await loadRouter('development','0','off')
const other=await loadRouter('test','1','test')
const dev=await loadRouter('development','1','dev')
const has=(r,p)=>r.stack.some(x=>x.route?.path===p)
for(const router of [prod,off,other])assert.equal(has(router,path),false)
assert.equal(has(dev,path),true)
assert.equal(has(dev,'/battle/practice/match'),true)
assert.equal(has(prod,'/battle/pve/start'),true)
assert.equal(has(prod,'/battle/pve/result'),true)

const app=express()
app.use(express.json())
app.get('/',(_req,res)=>res.send('isolated fixture'))
app.use('/api/v2',dev)
app.use('/prod',prod)
app.use('/off',off)
app.use('/not-dev',other)
const http=app.listen(0,'127.0.0.1')
await once(http,'listening')
const origin='http://127.0.0.1:'+http.address().port
const submit=async(prefix,body,token)=>{
 const res=await fetch(origin+prefix+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
 return [res.status,res.headers.get('cache-control'),await res.text()]
}
try {
 const token=generateToken('owned')
 const ids=['instance-2','instance-0','instance-1']
 const body={teamPetIds:ids}
 assert.deepEqual(await submit('/api/v2',body,token),[200,'private, no-store','{"eligible":true}'])
 assert.deepEqual(await submit('/api/v2',body,token),[200,'private, no-store','{"eligible":true}'])
 for(const prefix of ['/prod','/off','/not-dev'])assert.equal((await submit(prefix,body,token))[0],404)
 assert.deepEqual((await submit('/api/v2',body)).slice(0,2),[401,'private, no-store'])
 for(const credential of [generateToken('admin'),generateToken('disabled'),generateToken('not-rostered'),'guest']){
   const [status,_,data]=await submit('/api/v2',body,credential)
   assert.equal(status,403);assert.deepEqual(JSON.parse(data),{code:'STUDENT_REQUIRED'})
 }
 for(const v of [{}, {teamPetIds:[]},{teamPetIds:ids.slice(0,2)},{teamPetIds:[...ids,'over']},{teamPetIds:[ids[0],ids[0],ids[1]]},{teamPetIds:[1,...ids.slice(0,2)]},{teamPetIds:[{id:ids[0],level:999},...ids.slice(1)]},{teamPetIds:ids,level:999},{teamPetIds:ids,userId:'other'}]){
   const [status,_,data]=await submit('/api/v2',v,token)
   assert.equal(status,400); if(v!==null)assert.deepEqual(JSON.parse(data),{code:'INVALID_PRACTICE_ROSTER'})
 }
 for(const bad of ['missing','other-instance','retired-instance',active[0].id,active[0].name,'Fictional companion 0']){
   assert.deepEqual(await submit('/api/v2',{teamPetIds:[bad,...ids.slice(1)]},token),
    [404,'private, no-store','{"code":"PRACTICE_PET_UNAVAILABLE"}'])
 }
 if(process.env.MOJING_PLAYWRIGHT_ROOT){
   const {createRequire}=await import('node:module')
   const {join}=await import('node:path')
   const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
   const browser=await chromium.launch({channel:'msedge'})
   try{
     const context=await browser.newContext({serviceWorkers:'block'})
     await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
     const page=await context.newPage()
     await page.goto(origin)
     const result=await page.evaluate(async({token,body,path})=>{
       const r=await fetch('/api/v2'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
       return [r.status,await r.json()]
     },{token,body,path})
     assert.deepEqual(result,[200,{eligible:true}])
     console.log('Windows Edge confirmed loopback response')
   }finally{await browser.close()}
 }
 assert.deepEqual(snapshot(),before)
 console.log('DEV roster preflight: signed auth, exactly three active owned instances, strict production/flag absence, zero database writes')
} finally {
 await new Promise(resolve=>http.close(resolve))
 db.close()
}
