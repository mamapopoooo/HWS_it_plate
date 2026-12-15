import {existsSync,lstatSync,realpathSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import Database from 'better-sqlite3'
import {requireRankReleaseSchema} from './rank-release-schema-preflight.mjs'

// Isolated QA only: use inside ranked lookup for BOTH normal joins and queued peers,
// never in the friendly branch. Authorization remains the upstream lookup's responsibility.
export function openRankAdmissionGate({enabled=false,db,directory,lookup}={}){
 if(!enabled||process.platform!=='win32'||process.env.NODE_ENV!=='development'||typeof lookup!=='function')
  throw Error('Rank admission gate QA disabled')
 const root=realpathSync(directory)
 if(dirname(root)!==realpathSync(tmpdir())||!/^six-human-ranked-review-formal-/.test(basename(root)))throw Error('Rank admission QA directory required')
 const main=db.prepare('PRAGMA database_list').all()
 if(main.length!==1||main[0].name!=='main'||realpathSync(main[0].file)!==join(root,'rank-target.sqlite')||
  lstatSync(main[0].file).nlink!==1||lstatSync(main[0].file).isSymbolicLink())throw Error('Rank admission QA target required')
 requireRankReleaseSchema(db)
 function openRead(filename){
  const file=join(root,filename), stat=lstatSync(file)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||realpathSync(file)!==file)throw Error('Unsafe QA authority file')
  return new Database(file,{readonly:true,fileMustExist:true})
 }
 const queue=openRead('queue.sqlite')
 const mine=queue.prepare(`SELECT battle,room FROM six_human_admission
   WHERE json_extract(room,'$.season')=? AND json_extract(room,'$.opponentKind') IS NULL
   AND json_extract(room,'$.player.role')='human' AND json_extract(room,'$.enemy.role')='human'
   AND (json_extract(room,'$.player.account')=? OR json_extract(room,'$.enemy.account')=?)`)
 const season=db.prepare('SELECT id FROM seasons WHERE is_active=1 LIMIT 2')
 const rank=db.prepare('SELECT points,tier FROM pvp_rankings WHERE season_id=? AND user_id=?')
 const receipts=()=>{
  const hit=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='qa_formal_rank_receipts'").get()
  return hit&&db.prepare('SELECT digest,payload FROM qa_formal_rank_receipts WHERE battle=?')
 }
 function readiness(account,ids){
  const profile=lookup(account,ids)
  if(!profile)return {code:'ADMISSION_UNAVAILABLE'}
  const seasons=season.all()
  if(seasons.length!==1||seasons[0].id!==profile.season)return {code:'ADMISSION_UNAVAILABLE'}
  const matches=mine.iterate(profile.season,account,account)
  const delivered=receipts()
  for(const {battle,room} of matches){
   const admission=JSON.parse(room)
   if(admission.season!==profile.season||admission.opponentKind)continue
   if(!/^[a-f0-9-]{36}$/.test(battle))return {code:'RANK_SETTLEMENT_PENDING'}
   const filename=battle+'.sqlite'
   if(!existsSync(join(root,filename)))continue
   const match=openRead(filename)
   try{
    const raw=match.prepare('SELECT payload FROM room WHERE slot=1').pluck().get()
    if(!raw)continue
    const state=JSON.parse(raw)
    if(state.id!==battle||!Array.isArray(state.accounts)||!state.accounts.includes(account)||
       state.outcome!==null&&!['draw','player','enemy'].includes(state.outcome))return {code:'RANK_SETTLEMENT_PENDING'}
    if(state.outcome!==null){
     const receipt=delivered?.get(battle)
     if(!receipt||!/^[a-f0-9]{64}$/.test(receipt.digest))return {code:'RANK_SETTLEMENT_PENDING'}
     let decision
     try{decision=JSON.parse(receipt.payload)}catch{return {code:'RANK_SETTLEMENT_PENDING'}}
     if(decision?.battleId!==battle||decision.season!==profile.season||decision.ruleVersion!==admission.ruleVersion||
        decision.terminalSeq!==state.seq||decision.outcome!==state.outcome||
        !(decision.decision==='void'?decision.reason==='insufficient_effective_participation'&&[0,1].includes(decision.participation):
          Array.isArray(decision.rank)&&decision.rank.some(r=>r.account===account)))return {code:'RANK_SETTLEMENT_PENDING'}
    }
   }finally{match.close()}
  }
  const score=rank.get(profile.season,account)
  if(!score||!Number.isSafeInteger(score.points)||score.points<0)return {code:'ADMISSION_UNAVAILABLE'}
  return {profile:{...profile,rank:score.points,band:String(score.tier).toUpperCase()}}
 }
 return {readiness,lookup:(account,ids)=>readiness(account,ids).profile??null,close:()=>queue.close()}
}
