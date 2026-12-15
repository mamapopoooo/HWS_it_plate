// HUMAN_PVP_QA_ONLY: isolated review and optional synthetic Rank ledger; no production mount or rewards.
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,realpathSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import Database from 'better-sqlite3'
import {resolveSixRound} from '../../shared/six/round.mjs'

const id=x=>typeof x==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)
const outcomes=new Set(['player','enemy','draw'])
const effect=new Set(['damage','heal','shield'])
const known=new Set([...effect,'cancelled','target_down'])
const text=x=>typeof x==='string'&&x.length>0
const hash=s=>createHash('sha256').update(s).digest('hex')
const result=(status,extra={})=>({status,rankWritten:false,rewardEnabled:false,...extra})
const malformed=()=>result('invalid_authority')
const json=x=>{try{return JSON.parse(x)}catch{return null}}

const validRank=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000
// Provisional QA rule shared by human and AI: symmetric rating update, K=32.
const rankChange=(own,opponent,result)=>Math.round(32*(result-1/(1+10**((opponent-own)/400))))

export function openRankedSettlementReview({enabled=false,directory,activeSeason,qaRank=false}={}){
 if(!enabled||process.platform!=='win32'||process.env.NODE_ENV!=='development'||typeof directory!=='string'||!text(activeSeason))
  throw Error('Ranked dry-run QA disabled')
 const root=realpathSync(directory)
 if(!/^six-human-ranked-review-/.test(basename(root))||dirname(root).toLowerCase()!==realpathSync(tmpdir()).toLowerCase()||
    lstatSync(directory).isSymbolicLink())throw Error('Dedicated synthetic review directory required')
 const safe=name=>{
  const file=join(root,name), stat=lstatSync(file)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||realpathSync(file).toLowerCase()!==file.toLowerCase())
   throw Error('Not a local fixture file')
  return file
 }
 const read=(name,fn)=>{
  if(!existsSync(join(root,name)))return undefined
  const db=new Database(safe(name),{readonly:true,fileMustExist:true})
  try{return db.transaction(()=>fn(db)).deferred()}finally{db.close()}
 }
 const auditName=qaRank?'scored-review.sqlite':'review.sqlite'
 const audit=new Database(existsSync(join(root,auditName))?safe(auditName):join(root,auditName))
 audit.exec(`CREATE TABLE IF NOT EXISTS qa_ranked_reviews (
  battle TEXT PRIMARY KEY, digest TEXT NOT NULL, payload TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS qa_ranked_reviews_no_edit BEFORE UPDATE ON qa_ranked_reviews
 BEGIN SELECT RAISE(ABORT,'review is immutable'); END;
 CREATE TRIGGER IF NOT EXISTS qa_ranked_reviews_no_delete BEFORE DELETE ON qa_ranked_reviews
 BEGIN SELECT RAISE(ABORT,'review is immutable'); END;`)
 if(qaRank)audit.exec(`CREATE TABLE IF NOT EXISTS qa_rank_receipts (
  battle TEXT NOT NULL, season TEXT NOT NULL, account TEXT NOT NULL, after_rank INTEGER NOT NULL,
  PRIMARY KEY(battle,account));`)
 if(qaRank)audit.exec(`CREATE TABLE IF NOT EXISTS qa_ranked_voids(
  battle TEXT PRIMARY KEY,digest TEXT NOT NULL,payload TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS qa_ranked_voids_no_edit BEFORE UPDATE ON qa_ranked_voids
  BEGIN SELECT RAISE(ABORT,'void is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS qa_ranked_voids_no_delete BEFORE DELETE ON qa_ranked_voids
  BEGIN SELECT RAISE(ABORT,'void is immutable'); END;`)
 const findVoid=qaRank&&audit.prepare('SELECT digest,payload FROM qa_ranked_voids WHERE battle=?')
 const saveVoid=qaRank&&audit.prepare('INSERT INTO qa_ranked_voids VALUES(?,?,?)')
 const lastRank=qaRank&&audit.prepare('SELECT after_rank FROM qa_rank_receipts WHERE season=? AND account=? ORDER BY rowid DESC LIMIT 1')
 const addRank=qaRank&&audit.prepare('INSERT INTO qa_rank_receipts VALUES (?,?,?,?)')
 const find=audit.prepare('SELECT digest,payload FROM qa_ranked_reviews WHERE battle=?')
 const insert=audit.prepare('INSERT INTO qa_ranked_reviews VALUES (?,?,?)')
 const record=audit.transaction((battle,digest,report,admission,isAi)=>{
  if(qaRank&&findVoid.get(battle))return result('review_conflict')
  const previous=find.get(battle)
  if(previous){
   if(previous.digest!==digest)return result('review_conflict')
   return result(qaRank?'ranked':'reviewable',{digest,report:json(previous.payload),replayed:true,rankWritten:qaRank})
  }
  if(qaRank){
   const sides=isAi?['player']:['player','enemy']
   const delta=rankChange(admission.player.rank,admission.enemy.rank,report.outcome==='draw'?0.5:report.outcome==='player'?1:0)
   report={...report,opponentKind:isAi?'ranked-ai':'human',rank:sides.map(side=>{
    const {account,rank}=admission[side],before=lastRank.get(report.season,account)?.after_rank??rank
    const after=Math.max(0,before+(side==='player'?delta:-delta))
    addRank.run(battle,report.season,account,after)
    return {side,before,delta:after-before,after}
   })}
  }
  insert.run(battle,digest,JSON.stringify(report))
  return result(qaRank?'ranked':'reviewable',{digest,report,replayed:false,rankWritten:qaRank})
 })
 const recordVoid=audit.transaction((battle,digest,report)=>{
  if(find.get(battle))return result('review_conflict')
  const previous=findVoid.get(battle)
  if(previous){
   if(previous.digest!==digest)return result('review_conflict')
   return result('not_enough_participation',{decision:'void',digest,report:json(previous.payload),replayed:true})
  }
  saveVoid.run(battle,digest,JSON.stringify(report))
  return result('not_enough_participation',{decision:'void',digest,report,replayed:false})
 })
 function inspect(battle,...unexpected){
  if(!id(battle)||unexpected.length)return result('invalid_request')
  const friend=read('invites.sqlite',db=>db.prepare('SELECT 1 FROM friendly_admissions WHERE battle=?').get(battle))
  if(friend)return result('friendly_no_rank')
  const row=read('queue.sqlite',db=>db.prepare('SELECT room FROM six_human_admission WHERE battle=?').get(battle))
  if(!row)return result('not_admitted')
  const admission=json(row.room)
  if(!object(admission)||admission.battleId!==battle||!text(admission.season)||!text(admission.ruleVersion))return malformed()
  const isAi=admission.opponentKind==='ranked-ai'
  if(isAi&&!qaRank)return result('policy_pending')
  if(admission.season!==activeSeason)return result('season_ineligible')
  if(admission.player?.role!=='human'||!text(admission.player.account)||
     (isAi?(admission.enemy?.role!=='ranked-ai'||!text(admission.enemy.profileId)||Object.hasOwn(admission.enemy,'account')):
       (Object.hasOwn(admission,'opponentKind')||admission.enemy?.role!=='human'||!text(admission.enemy.account)||admission.player.account===admission.enemy.account))||
     (qaRank&&![admission.player.rank,admission.enemy.rank].every(validRank)))return malformed()
  const state=read(battle+'.sqlite',db=>({
   room:json(db.prepare('SELECT payload FROM room WHERE slot=1').pluck().get()),
   rounds:db.prepare('SELECT battle,turn,payload FROM round_commits ORDER BY turn LIMIT 13').all()
  }))
  if(!state)return result('pending')
  const {room,rounds}=state
  const accounts=isAi?[admission.player.account]:[admission.player.account,admission.enemy.account]
  if(!object(room)||room.id!==battle||JSON.stringify(room.accounts)!==JSON.stringify(accounts)||
     (isAi?(room.opponentKind!=='ranked-ai'||!text(room.opponentKey)):room.opponentKind!=null))return malformed()
  if(room.outcome===null)return result('pending')
  if(!outcomes.has(room.outcome)||room.deadline!==null||!rounds.length||rounds.length>12||room.seq!==rounds.length||
     room.turn!==rounds.length||!Array.isArray(room.state?.pets)||room.state.pets.length!==6)return malformed()
  if(qaRank){
   const initial={energy:{player:45,enemy:45},pets:['player','enemy'].flatMap(side=>
    (Array.isArray(admission[side].pets)?admission[side].pets:[]).map((p,i)=>({
     id:side+i,side,hp:p.hp,max:p.hp,shield:0,speed:p.speed,skills:p.skills})))}
   if(initial.pets.length!==6||!initial.pets.every((p,i)=>{
    const actual=room.state.pets[i]
    return actual?.id===p.id&&actual.side===p.side&&actual.max===p.max&&actual.hp<=p.max&&
      actual.speed===p.speed&&JSON.stringify(actual.skills)===JSON.stringify(p.skills)
   })||(isAi&&room.opponentKey!==hash(JSON.stringify([admission.season,admission.ruleVersion,admission.enemy.profileId,initial]))))return malformed()
  }
  const slots=new Map(), counts={player:0,enemy:0}, hp={player:0,enemy:0}
  for(const p of room.state.pets){
   if(!p||!Object.hasOwn(counts,p.side)||!Number.isSafeInteger(p.hp)||p.hp<0||slots.has(p.id)||!text(p.id))return malformed()
   slots.set(p.id,p.side);counts[p.side]++;hp[p.side]+=p.hp
  }
  if(counts.player!==3||counts.enemy!==3||(room.turn<12&&hp.player>0&&hp.enemy>0)||
     room.outcome!==(hp.player===hp.enemy?'draw':hp.player>hp.enemy?'player':'enemy'))return malformed()
  const participation=new Set()
  for(let i=0;i<rounds.length;i++){
   const raw=rounds[i], r=json(raw.payload), n=i+1, last=n===rounds.length
   if(!object(r)||raw.battle!==battle||raw.turn!==n||r.turn!==n||r.seq!==n||
      !['timeout','confirmed'].includes(r.reason)||!Array.isArray(r.events)||!Array.isArray(r.skipped)||
      new Set(r.skipped).size!==r.skipped.length||r.skipped.some(x=>!slots.has(x))||
      (r.reason==='confirmed'&&r.skipped.length)||
      (last?r.outcome!==room.outcome||raw.payload!==JSON.stringify(room.last):Object.hasOwn(r,'outcome')))return malformed()
   for(const e of r.events){
    if(!object(e)||!known.has(e.kind)||!slots.has(e.actor)||r.skipped.includes(e.actor))return malformed()
    if(!effect.has(e.kind))continue
    if(!slots.has(e.target)||!text(e.move)||(slots.get(e.actor)===slots.get(e.target))!==(e.kind!=='damage'))return malformed()
    const rule=resolveSixRound.moveRule(e.move)
    if(!rule||(e.kind==='heal'?e.move!=='heal':e.kind==='shield'?e.move!=='ward':rule.mode==='ally'))return malformed()
    const amounts=e.kind==='damage'?[e.loss,e.absorbed]:[e.amount]
    if(!amounts.every(n=>Number.isSafeInteger(n)&&n>=0))return malformed()
    if(amounts.some(n=>n>0))participation.add(slots.get(e.actor))
   }
  }
  if(participation.size!==2){
   if(!qaRank||isAi)return result('not_enough_participation')
   const report={battleId:battle,season:admission.season,ruleVersion:admission.ruleVersion,
    outcome:room.outcome,terminalSeq:room.seq,decision:'void',reason:'insufficient_effective_participation',
    participation:participation.size,baseline:[admission.player.rank,admission.enemy.rank]}
   return recordVoid.immediate(battle,hash(JSON.stringify([row.room,rounds.map(x=>x.payload),JSON.stringify(report)])),report)
  }
  const report={battleId:battle,season:admission.season,ruleVersion:admission.ruleVersion,
   outcome:room.outcome,terminalSeq:room.seq,participation:'both'}
  return record.immediate(battle,hash(JSON.stringify([row.room,rounds.map(x=>x.payload),JSON.stringify(report)])),report,admission,isAi)
 }
 return {inspect,rankFor:(season,account)=>qaRank&&season===activeSeason&&text(account)?lastRank.get(season,account)?.after_rank??null:null,close:()=>audit.close()}
}
