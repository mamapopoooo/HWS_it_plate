// QA readiness only. Incomplete/unknown schemas do not authorize starting ranked play.
const required={
 seasons:['id','name','start_date','end_date','is_active','reward_json'],
 pvp_rankings:['user_id','season_id','points','tier','wins','losses','win_streak','last_battle_at'],
 battle_records:['id','battle_type','player_a_id','player_b_id','winner_id','turn_count','log_json','created_at'],
}
const expectedPK={seasons:['id'],pvp_rankings:['user_id','season_id'],battle_records:['id']}
export function readRankReleaseSchema(db){
 const tables={}
 for(const name of Object.keys(required)){
  const table=db.prepare('SELECT type FROM sqlite_schema WHERE name=?').get(name)
  const rows=table?.type==='table'?db.prepare('PRAGMA table_info('+name+')').all():[]
  const columns=new Set(rows.map(r=>r.name))
  const primaryKey=rows.filter(r=>r.pk).sort((a,b)=>a.pk-b.pk).map(r=>r.name)
  const missing=required[name].filter(col=>!columns.has(col))
  tables[name]={missing,primaryKey,expectedPrimaryKey:expectedPK[name],
   primaryKeyMatches:JSON.stringify(primaryKey)===JSON.stringify(expectedPK[name])}
 }
 const legacyRankTable=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='rankings'").get()!==undefined
 const compatible=Object.values(tables).every(t=>!t.missing.length&&t.primaryKeyMatches)
 const activeSeasons=compatible?db.prepare('SELECT count(*) FROM seasons WHERE is_active=1').pluck().get():null
 return {status:!compatible||legacyRankTable?'blocked_schema':activeSeasons!==1?'blocked_season':'schema_ready',
  legacyRankTable,activeSeasons,tables}
}
export function requireRankReleaseSchema(db){
 const report=readRankReleaseSchema(db)
 if(report.status!=='schema_ready'){
  const error=new Error('RANK_RELEASE_SCHEMA_BLOCKED')
  error.report=report
  throw error
 }
 return report
}
