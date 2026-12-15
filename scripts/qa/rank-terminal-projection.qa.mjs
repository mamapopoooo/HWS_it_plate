import {existsSync,lstatSync,realpathSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import Database from 'better-sqlite3'
import {requireRankReleaseSchema} from './rank-release-schema-preflight.mjs'
import {openRankedSettlementReview} from './six-human-ranked-review.mjs'

// Isolated QA only. The immutable terminal survives in the authority files;
// this projector catches up after a process interruption, with no caller-supplied results.
export function openRankTerminalProjection({enabled=false,db,directory}={}){
 if(!enabled||process.platform!=='win32'||process.env.NODE_ENV!=='development')throw Error('rank projection QA disabled')
 const root=realpathSync(directory)
 if(dirname(root)!==realpathSync(tmpdir())||!/^six-human-ranked-review-formal-/.test(basename(root)))throw Error('QA isolated directory required')
 const [attached]=db.prepare('PRAGMA database_list').all()
 const target=join(root,'rank-target.sqlite')
 if(attached?.name!=='main'||realpathSync(attached.file)!==target||lstatSync(target).isSymbolicLink()||lstatSync(target).nlink!==1)
  throw Error('QA target DB not allowed')
 requireRankReleaseSchema(db)
 const season=db.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get()
 const queuePath=join(root,'queue.sqlite')
 if(!existsSync(queuePath)||realpathSync(queuePath)!==queuePath||lstatSync(queuePath).nlink!==1)throw Error('QA authority queue not allowed')
 const queue=new Database(queuePath,{readonly:true,fileMustExist:true})
 const review=openRankedSettlementReview({enabled:true,directory:root,activeSeason:season,qaRank:true})
 db.exec(`
 CREATE TABLE IF NOT EXISTS qa_formal_rank_work(
  battle TEXT PRIMARY KEY,digest TEXT NOT NULL,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS qa_formal_rank_receipts(
  battle TEXT PRIMARY KEY,digest TEXT NOT NULL,payload TEXT NOT NULL);
 `)
 const select=table=>db.prepare('SELECT digest,payload FROM '+table+' WHERE battle=?')
 const work=select('qa_formal_rank_work'), receipt=select('qa_formal_rank_receipts')
 const enqueue=db.prepare('INSERT INTO qa_formal_rank_work VALUES(?,?,?)')
 const addReceipt=db.prepare('INSERT INTO qa_formal_rank_receipts VALUES(?,?,?)')
 const rank=db.prepare('SELECT points FROM pvp_rankings WHERE user_id=? AND season_id=?').pluck()
 const update=db.prepare(`UPDATE pvp_rankings SET points=?,wins=wins+?,losses=losses+?,last_battle_at=?,
   win_streak=CASE WHEN ?=1 THEN win_streak+1 WHEN ?=1 THEN 0 ELSE win_streak END
   WHERE user_id=? AND season_id=? AND points=?`)
 const captureOne=db.transaction(({battle,digest,payload})=>{
  const known=work.get(battle)
  if(known){
   if(known.digest!==digest||known.payload!==payload)throw Error('AUTHORITY_CONFLICT')
   return false
  }
  enqueue.run(battle,digest,payload);return true
 })
 function capture(){
  if(db.prepare('SELECT count(*) FROM seasons WHERE id=? AND is_active=1').pluck().get(season)!==1)
   throw Error('RANK_SEASON_CHANGED')
  let added=0
  // bounded test scope: no stale or client-supplied result data, no production route.
  const list=queue.prepare('SELECT battle,room FROM six_human_admission ORDER BY started,rowid LIMIT 101').all()
  if(list.length>100)throw Error('QA authority scope exceeded')
  for(const {battle,room} of list){
   const admission=JSON.parse(room)
   if(admission.season!==season||admission.opponentKind||admission.player?.role!=='human'||admission.enemy?.role!=='human')continue
   const settled=review.inspect(battle)
   if(settled.status==='not_enough_participation'&&settled.decision==='void'){
    if(!/^[a-f0-9]{64}$/.test(settled.digest)||settled.report.decision!=='void'||
       ![0,1].includes(settled.report.participation))throw Error('Invalid authority void')
    const payload=JSON.stringify(settled.report)
    if(captureOne.immediate({battle,digest:settled.digest,payload}))added++
    continue
   }
   if(settled.status!=='ranked')continue
   const sides=settled.report.rank.map(r=>({...r,account:admission[r.side].account}))
   if(sides.length!==2||sides[0].account===sides[1].account)throw Error('Invalid authority participants')
   if(captureOne.immediate({battle,digest:settled.digest,payload:JSON.stringify({...settled.report,rank:sides})}))added++
  }
  return added
 }
 const apply=db.transaction((battle,digest,payload)=>{
  const existing=receipt.get(battle)
  if(existing){if(existing.digest!==digest||existing.payload!==payload)throw Error('AUTHORITY_CONFLICT');return false}
  const event=JSON.parse(payload)
  if(event.season!==season||db.prepare('SELECT count(*) FROM seasons WHERE id=? AND is_active=1').pluck().get(season)!==1)
   throw Error('RANK_SEASON_CHANGED')
  if(event.decision==='void'){
   if(event.reason!=='insufficient_effective_participation'||![0,1].includes(event.participation))throw Error('Invalid queued void')
   addReceipt.run(battle,digest,payload);return true
  }
  for(const r of event.rank){
   const matched=rank.get(r.account,season)
   if(matched!==r.before)throw Error('STALE_AUTHORITY_BASELINE')
   const win=Number(event.outcome===r.side),loss=Number(event.outcome!=='draw'&&!win)
   if(update.run(r.after,win,loss,Date.now(),win,loss,r.account,season,r.before).changes!==1)throw Error('STALE_AUTHORITY_BASELINE')
  }
  addReceipt.run(battle,digest,payload)
  return true
 })
 function drain(){
  let applied=0
  for(const row of db.prepare('SELECT * FROM qa_formal_rank_work ORDER BY rowid').all())
   if(apply.immediate(row.battle,row.digest,row.payload))applied++
  return applied
 }
 return {capture,drain,close(){review.close();queue.close()}}
}
