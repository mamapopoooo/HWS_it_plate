import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readRankReleaseSchema,requireRankReleaseSchema} from './rank-release-schema-preflight.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
const profile=process.argv[2]
if(!profile){
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(?:systemroot|windir|comspec|path|TEMP|TMP)$/i.test(k)))
 Object.assign(env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:'})
 for(const shape of ['fresh','legacy','wrong-season','ambiguous-season','wrong-key']){
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),shape],{env,stdio:'inherit',windowsHide:true,timeout:20000})
  if(child.error)throw child.error
  assert.equal(child.status,0)
 }
 console.log('PASS Windows rank release schema: fresh, legacy migration collision, no active season, multiple active seasons, and wrong composite key; all probes zero write')
}else{
 assert(['fresh','legacy','wrong-season','ambiguous-season','wrong-key'].includes(profile))
 Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:'})
 const {db,initDb}=await import('../../server/db.js')
 try{
  assert(db.prepare('PRAGMA database_list').all().every(x=>!x.file))
  initDb()
  const {migrateV2}=await import('../../server/game/migrate-v2.js')
  if(profile==='legacy'){
   ;(await import('../../server/game/db-migrate.js')).migrateGameTables()
   assert.throws(migrateV2,/seasons has no column named start_date/)
  } else migrateV2()
  if(profile==='wrong-season')db.prepare('UPDATE seasons SET is_active=0').run()
  if(profile==='ambiguous-season')db.prepare("INSERT INTO seasons(id,name,start_date,end_date,is_active,reward_json) SELECT 'synthetic-overlap',name,start_date,end_date,is_active,reward_json FROM seasons WHERE is_active=1").run()
  if(profile==='wrong-key'){
   db.exec('ALTER TABLE pvp_rankings RENAME TO backup_ranks; CREATE TABLE pvp_rankings AS SELECT * FROM backup_ranks;')
  }
  db.pragma('query_only=ON')
  const fingerprint=()=>[
   db.prepare('SELECT total_changes()').pluck().get(),db.pragma('schema_version',{simple:true}),
   db.prepare('SELECT type,name,sql FROM sqlite_schema ORDER BY name').all(),
   db.prepare('SELECT * FROM seasons ORDER BY id').all(),db.prepare('SELECT * FROM pvp_rankings').all(),
  ]
  const before=fingerprint(), report=readRankReleaseSchema(db)
  if(profile==='fresh')assert.equal(requireRankReleaseSchema(db).status,'schema_ready')
  else assert.throws(()=>requireRankReleaseSchema(db),e=>e.message==='RANK_RELEASE_SCHEMA_BLOCKED'&&e.report.status===report.status)
  if(profile==='legacy'){
   assert.equal(report.legacyRankTable,true)
   assert(report.tables.seasons.missing.includes('start_date'))
   assert(report.tables.battle_records.missing.includes('winner_id'))
   assert(report.tables.battle_records.missing.includes('log_json'))
  }
  if(profile==='wrong-season')assert.equal(report.status,'blocked_season')
  if(profile==='ambiguous-season'){
   assert.equal(report.activeSeasons,2)
   assert.equal(report.status,'blocked_season')
  }
  if(profile==='wrong-key')assert.equal(report.tables.pvp_rankings.primaryKeyMatches,false)
  assert.deepEqual(fingerprint(),before)
  console.log(JSON.stringify({profile,...report,readOnly:true}))
 }finally{db.close()}
}
