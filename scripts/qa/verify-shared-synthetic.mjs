import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

assert.equal(process.platform,'win32','Windows isolated SQLite rehearsal only')
assert.equal(process.argv.length,4,'Usage: node scripts/qa/verify-shared-synthetic.mjs <old temporary release slot> <new temporary release slot>')
const baseTmp=await realpath(tmpdir())
const tmp=await mkdtemp(path.join(baseTmp,'mojing-shared-synthetic-db-'))
assert.equal(path.dirname(await realpath(tmp)).toLowerCase(),baseTmp.toLowerCase())
const [A,B]=process.argv.slice(2).map(s=>path.resolve(s))
for (const slot of [A,B]) {
 assert.equal(path.basename(slot),'release')
 assert.match(path.basename(path.dirname(slot)),/^mojing-actual-winrc-slot-[a-z0-9]+$/i)
 assert.equal(path.dirname(path.dirname(slot)).toLowerCase(),baseTmp.toLowerCase())
 assert.equal((await realpath(slot)).toLowerCase(),slot.toLowerCase())
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest=async f=>hash(await readFile(f))
const manifests=await Promise.all([A,B].map(async d=>JSON.parse(await readFile(path.join(d,'release-manifest.json'),'utf8'))))
const matches=o=>/^(?:server\/|docs\/seeds\/|node_modules\/better-sqlite3\/)/.test(o.path)
const [manifestA,manifestB]=manifests.map(m=>new Map(m.files.filter(matches).map(e=>[e.path,e.sha256])))
assert.equal(manifestA.size,85);assert.equal(manifestB.size,85)
const diff=[...manifestA.keys()].filter(f=>manifestA.get(f)!==manifestB.get(f)).sort()
assert.deepEqual(diff,['server/routes/game-v2.js','server/utils/rankedAiMatch.js','server/utils/studentLogin.js'])
assert.equal(manifests[0].modules,manifests[1].modules);assert.equal(manifests[0].npmRootLockSha256,manifests[1].npmRootLockSha256)
const requireA=createRequire(path.join(A,'qa-loopback-launch.mjs'))
const Sqlite=requireA('better-sqlite3')
const inputDb=path.join(tmp,'a-original-generated.sqlite')
const snapshot=path.join(tmp,'frozen-a-backup.sqlite')
const shared=path.join(tmp,'migrated-shared-generated.sqlite')
const negative=path.join(tmp,'blocked-incompatible-generated.sqlite')
const negativeObserve=path.join(tmp,'observed-negative-disposable.sqlite')
const ptr=path.join(tmp,'active-fixture.txt')
const adminName='synthetic-only-teacher', adminPass=randomBytes(18).toString('hex'), signing=randomBytes(32).toString('hex')
const pupil={studentNo:'990013579',name:'演练学生',nameEn:'Synthetic Learner'}
const oldSkin='skin_school_m',newSkin='skin_hanfu_m'
let running=null
let studentId, userId, schoolValue, petId, petTemplateId, petTemplateName, petSkinId, petOwnershipId
const phases=[]
function insideDb(file) {
 assert.equal(path.dirname(file).toLowerCase(),tmp.toLowerCase())
 assert(/\.sqlite$/.test(file))
}
async function start(id,slot,db) {
 assert.equal(running,null,'refuse simultaneous child processes')
 insideDb(db)
 const launch=path.join(slot,'qa-loopback-launch.mjs')
 const loader=path.join(tmp,'boot-'+id+'.mjs')
 await writeFile(loader,"await import("+JSON.stringify(pathToFileURL(launch).href)+");\n"+
  "process.on('message', x=>{if(x!=='stop-fixture')return;const h=process.listeners('SIGTERM');if(h.length!==1)throw Error('expected existing clean shutdown hook');h[0]();});\n",{flag:'wx'})
 const child=spawn(process.execPath,[loader],{cwd:slot,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],env:{
  SystemRoot:process.env.SystemRoot,windir:process.env.windir,PATH:process.env.PATH,NODE_ENV:'production',
  PET_GARDEN_DB:db,ADMIN_USERNAME:adminName,ADMIN_PASSWORD:adminPass,PET_GARDEN_TOKEN_SECRET:signing,
 }})
 running={child,id,db}
 let errs=''
 child.stderr.on('data',b=>errs=(errs+String(b)).slice(-1500))
 running.port=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('local package start timeout '+id)),9000)
  child.once('exit',code=>{clearTimeout(timer);reject(Error('local package exit '+id+' '+code+' '+errs))})
  child.once('error',e=>{clearTimeout(timer);reject(e)})
  createInterface({input:child.stdout}).on('line',line=>{
   const m=/^STAGED_RC_PORT (\d+) 127\.0\.0\.1$/.exec(line)
   if(m){clearTimeout(timer);resolve(Number(m[1]))}
  })
 })
 assert.equal((await api('/api/health')).status,'ok')
}
async function stop(){
 if(!running)return
 const c=running.child
 if(c.exitCode===null){
  const exit=once(c,'exit')
  c.send('stop-fixture')
  const [code,signal]=await Promise.race([exit,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('bounded clean Windows stop timed out')),4500);t.unref()})])
  assert.equal(code,0,'clean shutdown must close db');assert.equal(signal,null)
 }else assert.equal(c.exitCode,0)
 running=null
}
async function api(url,body,token,expected=200){
 assert(running?.port)
 const r=await fetch('http://127.0.0.1:'+running.port+url,{method:body===undefined?'GET':'POST',
  headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
  body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000),redirect:'error'})
 assert.equal(r.status,expected,'HTTP contract status '+url)
 if(expected>=400)return {status:r.status}
 assert.match(r.headers.get('content-type'),/^application\/json/i,url)
 return r.json()
}
async function snapshotState(db){
 assert.equal(running,null,'snapshot must be observed offline')
 insideDb(db)
 const conn=new Sqlite(db,{readonly:true,fileMustExist:true})
 try{
  conn.pragma('query_only = ON')
  const integrity=conn.pragma('integrity_check',{simple:true});assert.equal(integrity,'ok')
  assert.deepEqual(conn.pragma('foreign_key_check'),[])
  const user=conn.prepare('SELECT username,game_points FROM users WHERE id=?').get(userId)
  const earned=conn.prepare('SELECT total_points FROM students WHERE id=?').pluck().get(studentId)
  const ledger=conn.prepare('SELECT SUM(amount) FROM game_points_records WHERE user_id=?').pluck().get(userId)
  const own=conn.prepare('SELECT skin_id FROM player_character_skins WHERE user_id=? ORDER BY skin_id').pluck().all(userId)
  const equipped=conn.prepare('SELECT current_skin_id FROM characters WHERE user_id=?').pluck().get(userId)
  const pets=conn.prepare('SELECT id,template_id,equipped_skin_id FROM player_pets WHERE user_id=? ORDER BY id').all(userId)
  const petSkins=conn.prepare('SELECT id,skin_id,equipped_pet_id FROM player_skins WHERE user_id=? ORDER BY id').all(userId)
  const hasFixture=conn.prepare("SELECT 1 FROM sqlite_schema WHERE name='qa_migration_events'").pluck().get()
  const proof=hasFixture?conn.prepare('SELECT tag,user_ref FROM qa_migration_events ORDER BY tag').all():[]
  const tags=hasFixture?conn.prepare("SELECT skin_id,qa_fixture_v1 FROM player_character_skins WHERE user_id=? ORDER BY skin_id").all(userId):[]
  return {user,earned,ledger,own,equipped,pets,petSkins,proof,tags}
 }finally{conn.close()}
}
async function actOffline(db,fn) {
 assert.equal(running,null,'refuse another SQLite writer')
 insideDb(db)
 const conn=new Sqlite(db,{fileMustExist:true})
 try{return conn.transaction(()=>fn(conn)).immediate()}finally{conn.close()}
}
async function readonlyBackup(source,destination){
 assert.equal(running,null)
 insideDb(source);insideDb(destination)
 assert.equal(await lstat(destination).then(()=>true,e=>e.code==='ENOENT'?false:Promise.reject(e)),false)
 const conn=new Sqlite(source,{readonly:true,fileMustExist:true})
 try{conn.pragma('query_only = ON');await conn.backup(destination)}finally{conn.close()}
}
async function safeCopy(source,destination) {
 assert.equal(running,null);insideDb(source);insideDb(destination)
 await copyFile(source,destination,constants.COPYFILE_EXCL)
}
async function loginPupil(){
 const p=await api('/api/auth/student/login',{studentNo:pupil.studentNo,realName:pupil.nameEn})
 assert.equal(p.user.id,userId)
 return p.token
}
async function selectSkin(skinId,token){
 const shop=await api('/api/v3/character/shop',undefined,token)
 const quote=shop.skins.find(x=>x.id===skinId).price
 const purchase=await api('/api/v3/character/buy-skin',{skinId,expectedPrice:quote},token)
 assert.equal(purchase.cost,quote)
 const equip=await api('/api/v3/character/equip-skin',{skinId},token)
 assert.equal(equip.equippedSkinId,skinId)
 return {quote,balance:purchase.newPoints}
}

function addPetOwnershipFixture(db){
 const tablesBefore=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").pluck().all()
 for(const table of ['pets_template','skins_template','player_pets','player_skins']) assert(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table),'existing table required: '+table)
 petTemplateId='qa-pet-template-'+randomBytes(6).toString('hex')
 petTemplateName='QA Synthetic Pet'
 petSkinId='qa-pet-skin-'+randomBytes(6).toString('hex')
 petId='qa-pet-'+randomBytes(8).toString('hex')
 petOwnershipId='qa-pet-ownership-'+randomBytes(8).toString('hex')
 assert.equal(db.prepare('INSERT INTO pets_template (id,name,element,role,description,skills_json,image_prefix,sort_order,is_active,rarity) VALUES (?,?,?,?,?,?,?,?,?,?)').run(petTemplateId,petTemplateName,'neutral','support','Synthetic QA pet template','[]','qa-synthetic-pet',0,1,1).changes,1,'pet fixture must add exactly one active template')
 assert.equal(db.prepare('INSERT INTO skins_template (id,name,pet_template_id,type,price,css_class,description,is_limited,is_active) VALUES (?,?,?,?,?,?,?,?,?)').run(petSkinId,'QA Synthetic Pet Skin',petTemplateId,'normal',0,'qa-synthetic-pet-skin','Synthetic QA pet skin',0,1).changes,1,'pet fixture must add exactly one active skin template')
 assert.equal(db.prepare('INSERT INTO player_pets (id,user_id,template_id,level,exp,equipped_skills,awakening_level,equipped_skin_id,obtained_at) VALUES (?,?,?,?,?,?,?,?,?)').run(petId,userId,petTemplateId,1,0,'[]',0,'',Date.now()).changes,1,'pet fixture must add exactly one pet row')
 assert.equal(db.prepare('INSERT INTO player_skins (id,user_id,skin_id,obtained_at) VALUES (?,?,?,?)').run(petOwnershipId,userId,petSkinId,Date.now()).changes,1,'pet fixture must add exactly one owned skin row')
 // Actual v2 writer: UPDATE player_pets SET equipped_skin_id = <player_skins.id>.
 // It never sets player_skins.equipped_pet_id; leave that column at its default empty string.
 assert.equal(db.prepare('UPDATE player_pets SET equipped_skin_id=? WHERE id=? AND user_id=?').run(petOwnershipId,petId,userId).changes,1,'pet fixture must equip exactly one pet')
 const tablesAfter=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").pluck().all()
 assert.deepEqual(tablesAfter,tablesBefore,'pet fixture must not create any table, including a wallet table')
}

function assertPetFixture(state,label){
 assert(petId&&petTemplateId&&petTemplateName&&petSkinId&&petOwnershipId,label+': fixture ids must be set')
 const pet=state.pets.find(p=>p.id===petId)
 assert(pet,label+': pet id must be retained')
 assert.equal(pet.template_id,petTemplateId,label+': pet template_id must be retained')
 assert.equal(pet.equipped_skin_id,petOwnershipId,label+': player_pets.equipped_skin_id must equal player_skins.id')
 const owned=state.petSkins.filter(s=>s.id===petOwnershipId)
 assert.equal(owned.length,1,label+': exactly one ownership row for the fixture id')
 assert.equal(owned[0].skin_id,petSkinId,label+': owned skin template must be retained')
 assert.equal(owned[0].equipped_pet_id,'',label+': player_skins.equipped_pet_id must stay empty')
 assert.equal(state.petSkins.filter(s=>s.skin_id===petSkinId).length,1,label+': owned skin must be unique')
 const linked=state.petSkins.find(s=>s.id===pet.equipped_skin_id)
 assert(linked,label+': equipped_skin_id must resolve to an ownership row')
 assert.equal(linked.skin_id,petSkinId,label+': equipped_skin_id must resolve to the owned skin')
}

try {
 await start('A-source',A,inputDb)
 const teacher=await api('/api/auth/admin/login',{username:adminName,password:adminPass})
 const cls=await api('/api/classes',{name:'Synthetic Grade 7'},teacher.token)
 const st=await api('/api/v3/roster/students',{...pupil,classId:cls.id,gender:'male',grade:7},teacher.token)
 assert(st.success);studentId=st.id;userId=st.userId
 const studentToken=await loginPupil()
 const earnEvent=await api('/api/v2/teacher/sync-points',{
  expectedTeacherId:teacher.user.id,records:[{version:2,eventId:'qa-synth-earned-1',studentId,userId,studentNo:pupil.studentNo,amount:300,reason:'Synthetic award'}]
 },teacher.token)
 assert.equal(earnEvent.results[0].status,'applied')
 const first=await selectSkin(oldSkin,studentToken);schoolValue=first.balance
 assert.equal(first.quote,36);assert.equal(schoolValue,264)
 await stop()
 await actOffline(inputDb,db=>{addPetOwnershipFixture(db)})
 const original=await snapshotState(inputDb)
 assertPetFixture(original,'A frozen copy before source hash and backup')
 assert.equal(original.user.game_points,264);assert.equal(original.earned,300);assert.equal(original.ledger,300)
 assert.deepEqual(original.own,[oldSkin]);assert.equal(original.equipped,oldSkin)
 const originalHash=await digest(inputDb)
 await readonlyBackup(inputDb,snapshot);const snapHash=await digest(snapshot)
 assert.deepEqual(await snapshotState(snapshot),original)
 await safeCopy(snapshot,shared)
 phases.push('A real auth/teacher award/shop then clean stop; read-only SQLite backup')
 // This is intentionally NOT a production migration. No A/B native migration differs.
 await actOffline(shared,db=>{
  db.exec("ALTER TABLE player_character_skins ADD COLUMN qa_fixture_v1 TEXT NOT NULL DEFAULT ''; CREATE TABLE qa_migration_events (tag TEXT PRIMARY KEY,user_ref TEXT NOT NULL REFERENCES users(id))")
  db.prepare('INSERT INTO qa_migration_events VALUES(?,?)').run('fixture-additive-v1',userId)
 })
 assert.notEqual(await digest(shared),snapHash)
 await start('B-target',B,shared)
 const bToken=await loginPupil()
 const bPets=await api('/api/v2/pets/my',undefined,bToken)
 const bPet=bPets.pets.find(p=>p.id===petId)
 assert(bPet,'B /api/v2/pets/my must return the fixture pet')
 assert.equal(bPet.user_id,userId,'B DTO must retain user_id')
 assert.equal(bPet.template_id,petTemplateId,'B DTO must retain template_id')
 assert.equal(bPet.template_name,petTemplateName,'B DTO must retain joined template_name')
 assert.equal(bPet.equipped_skin_id,petOwnershipId,'B DTO must retain equipped_skin_id=player_skins.id')
 const bBefore=await api('/api/v3/character/shop',undefined,bToken)
 assert.equal(bBefore.balance,264);assert.deepEqual(bBefore.owned,[oldSkin])
 const second=await selectSkin(newSkin,bToken)
 assert.equal(second.quote,72);assert.equal(second.balance,192)
 await stop()
 await actOffline(shared,db=>{
  db.prepare('UPDATE player_character_skins SET qa_fixture_v1=? WHERE user_id=? AND skin_id=?').run('B additive canary',userId,newSkin)
  db.prepare('INSERT INTO qa_migration_events VALUES(?,?)').run('B-recorded-write',userId)
 })
 const bState=await snapshotState(shared)
 assertPetFixture(bState,'B startup')
 assert.equal(bState.earned,300);assert.equal(bState.ledger,300);assert.equal(bState.user.game_points,192)
 assert.equal(bState.equipped,newSkin);assert(bState.own.includes(oldSkin)&&bState.own.includes(newSkin))
 assert(bState.tags.some(x=>x.skin_id===newSkin&&x.qa_fixture_v1==='B additive canary'))
 phases.push('B boots same migrated clone and purchases/equips second skin; clean stop')
 await start('A-retake',A,shared)
 // Use previously issued synthetic A token: GETs do not refresh login or post writes in this phase.
 const aPets=await api('/api/v2/pets/my',undefined,studentToken)
 const aPet=aPets.pets.find(p=>p.id===petId)
 assert(aPet,'A rollback /api/v2/pets/my must return the fixture pet')
 assert.equal(aPet.user_id,userId,'A rollback DTO must retain user_id')
 assert.equal(aPet.template_id,petTemplateId,'A rollback DTO must retain template_id')
 assert.equal(aPet.template_name,petTemplateName,'A rollback DTO must retain joined template_name')
 assert.equal(aPet.equipped_skin_id,petOwnershipId,'A rollback DTO must retain equipped_skin_id=player_skins.id')
 const aAfter=await api('/api/v3/character/shop',undefined,studentToken)
 const wallet=await api('/api/v2/wallet',undefined,studentToken)
 assert.equal(aAfter.balance,192);assert.equal(wallet.points,192);assert.equal(aAfter.equippedSkinId,newSkin)
 assert.deepEqual([...aAfter.owned].sort(),[oldSkin,newSkin].sort())
 await stop()
 const aState=await snapshotState(shared)
 assert.deepEqual(aState,bState)
 assertPetFixture(aState,'A rollback')
 assert.equal(await digest(inputDb),originalHash);assert.equal(await digest(snapshot),snapHash)
 phases.push('A actual startup and GETs retain both assets, earned-ledger and B canary on same migrated clone')
 // Separate deliberately incompatible synthetic clone (never use original, snapshot or positive migrated clone).
 await safeCopy(snapshot,negative)
 await actOffline(negative,db=>{
  db.exec('ALTER TABLE characters RENAME COLUMN current_skin_id TO qa_new_only_current_skin_id')
 })
 const negHash=await digest(negative)
 await writeFile(ptr,'B\n',{flag:'wx'})
 // This exact read is present in A's actual catalog handler. Validate the real route contract offline, read-only.
 const query='SELECT current_skin_id FROM characters WHERE user_id = ?'
 const routeText=await readFile(path.join(A,'server/routes/game-v3.js'),'utf8')
 assert(routeText.includes("'"+query+"'"))
 let gateRefused=false
 {
  const db=new Sqlite(negative,{readonly:true,fileMustExist:true})
  try{
   db.pragma('query_only = ON')
   assert.equal(db.pragma('integrity_check',{simple:true}),'ok')
   try{db.prepare(query).get(userId)}catch(e){
    if(e.code!=='SQLITE_ERROR'||!/no such column: current_skin_id/.test(String(e)))throw e
    gateRefused=true
   }
  }finally{db.close()}
 }
 assert(gateRefused)
 assert.equal(await readFile(ptr,'utf8'),'B\n')
 assert.equal(await digest(negative),negHash);assert.equal(await digest(snapshot),snapHash)
 // Observe the actual old HTTP failure on an additional disposable copy; no gate database was written.
 await safeCopy(negative,negativeObserve)
 await start('A-negative-disposable',A,negativeObserve)
 await api('/api/v3/character/shop',undefined,studentToken,500)
 await stop()
 assert.equal(await digest(negative),negHash);assert.equal(await digest(snapshot),snapHash)
 phases.push('Negative: read-only A requirement fails, pointer stays B, untouched candidate and snapshot hashes; disposable A actual shop 500 despite health')
 console.log(JSON.stringify({tmp,manifestCompared:85,manifestDiff:diff,nativeAndSchemaIdentical:true,migration:'SYNTHETIC ADDITIVE FIXTURE ONLY',earned:300,balances:{ABefore:264,BPost:192,ARecovered:192},bothSkinsRetained:true,bCanaryRetained:true,noTwoWriters:true,cleanStops:true,snapshotHash:snapHash,negativeCloneHash:negHash,negativeUnchanged:true,negativePointer:'B',phases}))
}finally{
 if(running){
  try{await stop()}catch{const c=running?.child;if(c?.exitCode===null){c.kill();await once(c,'exit').catch(()=>{})};running=null}
 }
}
