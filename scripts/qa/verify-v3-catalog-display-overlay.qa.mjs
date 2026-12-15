import assert from 'node:assert/strict'
import { mkdtempSync,readFileSync,readdirSync,realpathSync,rmdirSync,unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname,join } from 'node:path'
import Database from 'better-sqlite3'

// Exploratory QA only: this overlay is not mounted, imported by the app, or an auth model.
assert.deepEqual(process.argv.slice(2),['--run-qa'])
assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production','QA cannot run in production mode')
const parent=realpathSync(tmpdir()),root=mkdtempSync(join(parent,'mojing-catalog-overlay-'))
assert.equal(dirname(realpathSync(root)).toLowerCase(),parent.toLowerCase())
const file=join(root,'fixture.sqlite')
process.env.PET_GARDEN_DB=file
let db,cold
try{
 const mod=await import('../../server/db.js')
 db=mod.db
 assert.equal(db.prepare('PRAGMA database_list').all().find(x=>x.name==='main').file.toLowerCase(),file.toLowerCase())
 mod.initDb()
 const {migrateV2}=await import('../../server/game/migrate-v2.js')
 const {migrateV3}=await import('../../server/game/migrate-v3.js')
 const {importSeeds}=await import('../../server/game/import-seeds.js')
 migrateV2()
 migrateV3()
 importSeeds()
 db.exec("INSERT INTO users(id,username,role,is_guest,grade,password_hash,game_points) VALUES ('qa-owner','qa-owner','student',0,7,'',13),('qa-other','qa-other','student',0,7,'',15)")
 const pet=db.prepare('SELECT id,name FROM pets_template ORDER BY id LIMIT 1').get()
 const skin=db.prepare('SELECT id,name FROM character_skins ORDER BY id LIMIT 1').get()
 const archiveId='qa-synthetic-archive', archiveImage='qa-only-cosmetic.webp'
 assert.ok(pet&&skin)
 assert.equal(db.prepare('SELECT COUNT(*) FROM character_skins WHERE id=?').pluck().get(archiveId),0)
 db.prepare("INSERT INTO character_skins(id,name,theme,gender,price,image,is_active) VALUES (?,'Old Fictional Cosmetic','fixture','male',3,?,0)").run(archiveId,archiveImage)
 db.prepare("INSERT INTO player_character_skins(id,user_id,skin_id,obtained_at) VALUES ('qa-owned-skin','qa-owner',?,1)").run(archiveId)
 db.prepare("INSERT INTO characters(id,user_id,gender,current_skin_id,created_at,updated_at) VALUES ('qa-char','qa-owner','male',?,1,1)").run(archiveId)
 db.prepare("INSERT INTO player_pets(id,user_id,template_id) VALUES ('qa-owned-pet','qa-owner',?)").run(pet.id)
 db.exec("CREATE TABLE qa_catalog_display_overrides (kind TEXT NOT NULL CHECK(kind IN ('pet','skin')), item_id TEXT NOT NULL, name TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), PRIMARY KEY(kind,item_id))")
 const approved=new Map([
  ['pet-display',{kind:'pet',id:pet.id,name:'Fictional Pet Label'}],
  ['skin-display',{kind:'skin',id:skin.id,name:'Fictional Skin Label'}],
 ])
 const actor='qa-approved-fixture-writer'
 const current=db.prepare('SELECT revision FROM qa_catalog_display_overrides WHERE kind=? AND item_id=?').pluck()
 const add=db.prepare('INSERT INTO qa_catalog_display_overrides VALUES(?,?,?,?) ON CONFLICT(kind,item_id) DO UPDATE SET name=excluded.name,revision=excluded.revision')
 const apply=db.transaction((subject,proposal,expectedRevision)=>{
  const entry=approved.get(proposal)
  if(subject!==actor||!entry)return 'UNAPPROVED'
  const backing=entry.kind==='pet'?'pets_template':'character_skins'
  if(!db.prepare('SELECT 1 FROM '+backing+' WHERE id=?').get(entry.id))return 'MISSING'
  if((current.get(entry.kind,entry.id)??0)!==expectedRevision)return 'STALE'
  add.run(entry.kind,entry.id,entry.name,expectedRevision+1)
  return 'OK'
 })
 const writes=()=>db.prepare('SELECT total_changes()').pluck().get()
 assert.equal(apply.immediate(actor,'pet-display',0),'OK')
 assert.equal(apply.immediate(actor,'skin-display',0),'OK')
 const before=writes()
 assert.equal(apply.immediate(actor,'pet-display',0),'STALE')
 assert.equal(apply.immediate('qa-unapproved-writer','skin-display',1),'UNAPPROVED')
 assert.equal(apply.immediate(actor,'arbitrary-unapproved-proposal',1),'UNAPPROVED')
 assert.equal(writes(),before)
 const verify=(connection,petSeedName=pet.name)=>{
  const merged=(table,kind,id)=>connection.prepare('SELECT b.id,b.name AS seedName,COALESCE(o.name,b.name) AS displayName,o.revision FROM '+table+' b LEFT JOIN qa_catalog_display_overrides o ON o.kind=? AND o.item_id=b.id WHERE b.id=?').get(kind,id)
  assert.deepEqual(merged('pets_template','pet',pet.id),{id:pet.id,seedName:petSeedName,displayName:'Fictional Pet Label',revision:1})
  assert.deepEqual(merged('character_skins','skin',skin.id),{id:skin.id,seedName:skin.name,displayName:'Fictional Skin Label',revision:1})
  assert.equal(connection.prepare('SELECT template_id FROM player_pets WHERE id=?').pluck().get('qa-owned-pet'),pet.id)
  // Matches the existing V3 character shop's actual archived-owner filter.
  const archived=connection.prepare('SELECT s.id,s.name,s.theme,s.image,s.gender FROM character_skins s WHERE s.is_active=0 AND EXISTS (SELECT 1 FROM player_character_skins own WHERE own.user_id=? AND own.skin_id=s.id) ORDER BY s.sort_order,s.id')
  assert.deepEqual(archived.all('qa-owner'),[{id:archiveId,name:'Old Fictional Cosmetic',theme:'fixture',image:archiveImage,gender:'male'}])
  assert.deepEqual(archived.all('qa-other'),[])
  assert.equal(connection.prepare('SELECT current_skin_id FROM characters WHERE user_id=?').pluck().get('qa-owner'),archiveId)
  assert.equal(connection.prepare('SELECT 1 FROM character_skins WHERE id=? AND is_active=1').get(archiveId),undefined)
  assert.deepEqual(connection.prepare('SELECT game_points FROM users ORDER BY id').pluck().all(),[15,13])
  assert.equal(connection.prepare('PRAGMA integrity_check').pluck().get(),'ok')
  assert.equal(connection.prepare('SELECT COUNT(*) FROM qa_catalog_display_overrides').pluck().get(),2)
 }
 verify(db)
 const future=JSON.parse(readFileSync(new URL('../../docs/seeds/pets.json',import.meta.url),'utf8'))
 const futurePet=future.pets.find(row=>row.id===pet.id)
 assert.ok(futurePet);futurePet.name='Synthetic Future Seed Label'
 importSeeds({petsData:future})
 verify(db,futurePet.name)
 importSeeds()
 verify(db)
 db.close();db=null
 cold=new Database(file,{readonly:true,fileMustExist:true})
 verify(cold)
 console.log('PASS actual public schema + initial seed + two actual refreshes + cold read: vetted pet/skin display-name overlays survive, canonical IDs/fields and owned rows remain unchanged')
 console.log('PASS stale revision and unapproved subject/proposal cause zero writes; synthetic archived skin remains readable/equipped for owner only, hidden from active rows; balances unchanged')
}finally{
 if(cold?.open)cold.close()
 if(db?.open)db.close()
 for(const entry of readdirSync(root)){
  assert.match(entry,/^fixture\.sqlite(?:-wal|-shm|-journal)?$/)
  unlinkSync(join(root,entry))
 }
 rmdirSync(root)
}
