import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,realpath,rm,open,writeFile} from 'node:fs/promises'
import {dirname,basename,join} from 'node:path'
import {tmpdir} from 'node:os'
import Database from 'better-sqlite3'
import {readRankReleaseSchema} from './rank-release-schema-preflight.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:'})
const {db,initDb}=await import('../../server/db.js')
const {migrateGameTables}=await import('../../server/game/db-migrate.js')
const scratch=await mkdtemp(join(tmpdir(),'mojing-seasons-copy-'))
const path=name=>join(scratch,name)
const sha=async p=>createHash('sha256').update(await readFile(p)).digest('hex')
const cols=(d,t)=>d.prepare('PRAGMA table_info('+t+')').all().map(x=>x.name)
const threshold=Date.UTC(2000,0,1)
const upper=Date.UTC(2100,0,1)
const ms=value=>Number.isSafeInteger(value)&&value>=threshold&&value<upper
const historical=d=>({
 battle:d.prepare('SELECT * FROM battle_records ORDER BY id').all(),
 rankings:d.prepare('SELECT * FROM rankings ORDER BY id').all(),
})
const integrity=d=>assert.equal(d.pragma('integrity_check',{simple:true}),'ok')
async function migrateSeasonCopy(source,destination){
 const directory=await realpath(scratch)
 assert.equal(dirname(await realpath(source)),directory)
 assert.equal(dirname(destination),directory)
 const original=new Database(source,{readonly:true,fileMustExist:true})
 try{
  integrity(original)
  // Target only the in-repo legacy layouts. Unknown historical shapes are not inferred.
  assert.deepEqual(cols(original,'seasons'),['id','name','start_at','end_at','is_active'])
  assert.deepEqual(cols(original,'battle_records'),['id','player_a_id','player_b_id','player_a_pet','player_b_pet','player_a_level','player_b_level','winner','battle_log','battle_type','created_at'])
  assert.deepEqual(cols(original,'rankings'),['id','user_id','mmr','wins','losses','tier','title','season','updated_at'])
  assert.equal(original.pragma('user_version',{simple:true}),0)
  const raw=original.prepare('SELECT * FROM seasons ORDER BY id').all()
  if(!raw.length||raw.filter(r=>r.is_active===1).length>1||raw.some(r=>
   typeof r.id!=='string'||!r.id||typeof r.name!=='string'||!r.name.trim()||
   !ms(r.start_at)||!ms(r.end_at)||r.end_at<=r.start_at||![0,1].includes(r.is_active)))
   throw new Error('LEGACY_SEASON_UNKNOWN')
  await (await open(destination,'wx')).close()
  await original.backup(destination)
  const copy=new Database(destination,{fileMustExist:true})
  try{
   copy.transaction(()=>{
    copy.exec(`ALTER TABLE seasons RENAME TO legacy_seasons_archive;
     CREATE TABLE seasons(id TEXT PRIMARY KEY,name TEXT NOT NULL,start_date INTEGER NOT NULL,end_date INTEGER NOT NULL,
      is_active INTEGER DEFAULT 0,reward_json TEXT DEFAULT '{}');`)
    copy.exec("INSERT INTO seasons SELECT id,name,start_at,end_at,0,'{}' FROM legacy_seasons_archive")
   }).immediate()
   integrity(copy)
  }finally{copy.close()}
 }finally{original.close()}
}
try{
 assert(db.prepare('PRAGMA database_list').all().every(r=>!r.file))
 initDb();migrateGameTables()
 db.prepare("INSERT INTO users(id,username,password_hash) VALUES('synthetic-id','synthetic','')").run()
 db.prepare("INSERT INTO seasons VALUES('legacy-season','Synthetic legacy',?,?,1)").run(Date.UTC(2025,0,1),Date.UTC(2025,11,31))
 db.prepare("INSERT INTO rankings(id,user_id,mmr,season) VALUES('sample-rank','synthetic-id',1234,'legacy-season')").run()
 db.prepare("INSERT INTO battle_records(id,player_a_id,player_a_pet,player_b_pet,winner,battle_log) VALUES('sample-battle','synthetic-id','pet-a','pet-b','synthetic-id','[]')").run()
 const before=historical(db), prior=db.prepare('SELECT * FROM seasons ORDER BY id').all()
 const source=path('legacy.sqlite'), target=path('inactive-migrated.sqlite')
 await db.backup(source);const sourceHash=await sha(source)
 await migrateSeasonCopy(source,target)
 const migrated=new Database(target,{readonly:true,fileMustExist:true})
 try{
  integrity(migrated)
  assert.deepEqual(migrated.prepare('SELECT * FROM legacy_seasons_archive ORDER BY id').all(),prior)
  assert.deepEqual(migrated.prepare('SELECT start_date,end_date,is_active,reward_json FROM seasons').get(),
   {start_date:prior[0].start_at,end_date:prior[0].end_at,is_active:0,reward_json:'{}'})
  assert.deepEqual(historical(migrated),before)
  const report=readRankReleaseSchema(migrated)
  assert.equal(report.status,'blocked_schema');assert(report.tables.battle_records.missing.includes('winner_id'))
  assert.equal(report.legacyRankTable,true)
 }finally{migrated.close()}
 const targetHash=await sha(target)
 await assert.rejects(migrateSeasonCopy(source,target),{code:'EEXIST'})
 assert.equal(await sha(target),targetHash)
 // No target is created for unknown/null/second-based dates or a schema with an unrecognized column.
 const cases=[
  ["UPDATE seasons SET start_at=NULL",/LEGACY_SEASON_UNKNOWN/],
  ["UPDATE seasons SET start_at=1735689600",/LEGACY_SEASON_UNKNOWN/],
  ["UPDATE seasons SET end_at=start_at",/LEGACY_SEASON_UNKNOWN/],
  ["ALTER TABLE seasons ADD COLUMN unknown_variation TEXT",/deep-equal/],
 ]
 for(let i=0;i<cases.length;i++){
  const [sql,error]=cases[i]
  const bad=path('bad-'+i+'.sqlite'), denied=path('denied-'+i+'.sqlite')
  await db.backup(bad)
  const editor=new Database(bad);try{editor.exec(sql)}finally{editor.close()}
  const badHash=await sha(bad)
  await assert.rejects(migrateSeasonCopy(bad,denied),error)
  await assert.rejects(readFile(denied),{code:'ENOENT'});assert.equal(await sha(bad),badHash)
 }
 assert.equal(await sha(source),sourceHash)
 const rollback=new Database(source,{readonly:true,fileMustExist:true})
 try{integrity(rollback);assert.deepEqual(rollback.prepare('SELECT * FROM seasons ORDER BY id').all(),prior);assert.deepEqual(historical(rollback),before)}
 finally{rollback.close()}
 console.log('PASS Windows inactive legacy season copy: exact milliseconds mapping; historical battle/MMR untouched; source and existing target unchanged; rollback source reopen; ambiguous/unknown inputs rejected before destination creation; Rank stays blocked')
}finally{
 db.close()
 const resolved=await realpath(scratch)
 assert.equal(dirname(resolved),await realpath(tmpdir()));assert.match(basename(resolved),/^mojing-seasons-copy-/)
 await rm(resolved,{recursive:true,force:true})
}
