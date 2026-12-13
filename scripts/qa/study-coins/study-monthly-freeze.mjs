import {createHash} from 'node:crypto'
import {lstatSync,realpathSync} from 'node:fs'
import {basename,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import teacher from './teacher-preview-model.cjs'

const shanghai=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
const hex=/^[a-f0-9]{64}$/
const parse=text=>{try{return JSON.parse(text)}catch{return null}}
const sha=text=>createHash('sha256').update(text).digest('hex')
function exactMonth(now){
 const day=shanghai.format(now)
 const month=day.slice(0,7)
 const t=new Date(month+'-01T00:00:00Z');t.setUTCMonth(t.getUTCMonth()-1)
 return {day,currentMonth:month,previousMonth:t.toISOString().slice(0,7)}
}

function checkSynthetic(db){
 const [entry,...others]=db.prepare('PRAGMA database_list').all()
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||
    process.env.MOJING_STUDY_MONTHLY_QA!=='1'||!entry?.file||others.length)
   throw Error('Dedicated Windows synthetic monthly preview only')
 const f=realpathSync(entry.file),dir=dirname(f),info=lstatSync(entry.file)
 if(f.toLowerCase()!==entry.file.toLowerCase() || basename(f)!=='synthetic-monthly.sqlite'||
    !/^mojing-synthetic-monthly-/.test(basename(dir))||
    dirname(dir).toLowerCase()!==realpathSync(tmpdir()).toLowerCase()||
    !info.isFile()||info.isSymbolicLink()||info.nlink!==1)
   throw Error('Refuse non-fixture monthly database')
}

// No request data, official roster, award, or route mount. Only the internal job writes its preview.
export function createMonthlyStudyPreview({database:db,clock}){
 checkSynthetic(db)
 db.exec(`
   CREATE TABLE IF NOT EXISTS qa_monthly_cohorts (
     month TEXT NOT NULL, account TEXT NOT NULL, label TEXT NOT NULL, cohort TEXT NOT NULL,
     PRIMARY KEY(month,account), UNIQUE(month,label)) STRICT;
   CREATE TABLE IF NOT EXISTS qa_monthly_previews (
     month TEXT PRIMARY KEY, digest TEXT NOT NULL, public_plan TEXT NOT NULL) STRICT;
   CREATE TABLE IF NOT EXISTS qa_monthly_review_receipts (
     month TEXT NOT NULL, grade TEXT NOT NULL, digest TEXT NOT NULL, id TEXT NOT NULL UNIQUE, actor TEXT NOT NULL,
     PRIMARY KEY(month,grade,digest)) STRICT;
   CREATE TRIGGER IF NOT EXISTS qa_monthly_review_no_edit BEFORE UPDATE ON qa_monthly_review_receipts
     BEGIN SELECT RAISE(ABORT,'monthly review is immutable'); END;
   CREATE TRIGGER IF NOT EXISTS qa_monthly_review_no_delete BEFORE DELETE ON qa_monthly_review_receipts
     BEGIN SELECT RAISE(ABORT,'monthly review is immutable'); END;
   CREATE TRIGGER IF NOT EXISTS monthly_preview_no_edit BEFORE UPDATE ON qa_monthly_previews
     BEGIN SELECT RAISE(ABORT,'monthly preview is immutable'); END;
   CREATE TRIGGER IF NOT EXISTS monthly_preview_no_delete BEFORE DELETE ON qa_monthly_previews
     BEGIN SELECT RAISE(ABORT,'monthly preview is immutable'); END;
 `)
 const load=db.prepare('SELECT digest,public_plan FROM qa_monthly_previews WHERE month=?')
 const rows=db.prepare(`
   SELECT g.label,g.cohort,a.id,a.account,a.day,a.ordinal,a.questions,a.answer_digest,a.result,a.abandoned_at
     FROM qa_monthly_cohorts g JOIN attempts a ON a.account=g.account
    WHERE g.month=? AND a.day>=? AND a.day<?
    ORDER BY g.label,a.day,a.ordinal,a.id`)
 const read=month=>{
  const found=load.get(month);if(!found)return null
  if(sha(found.public_plan)!==found.digest)throw Error('Monthly preview digest mismatch')
  return {...JSON.parse(found.public_plan),digest:found.digest}
 }
 function build({day,currentMonth,previousMonth}){
  const students=new Map(),used=new Map()
  for(const row of rows.all(previousMonth,previousMonth+'-01',currentMonth+'-01')){
   if(!students.has(row.label))students.set(row.label,{label:row.label,cohort:row.cohort,events:[]})
   const questions=parse(row.questions),r=parse(row.result)
   const distinct=Array.isArray(questions)&&questions.length===5
     &&questions.every(q=>typeof q?.id==='string')&&new Set(questions.map(q=>q.id)).size===5
   if(!distinct)continue
   const key=row.account+'|'+row.day,prior=used.get(key)??new Set()
   const fresh=questions.every(q=>!prior.has(q.id))
   for(const q of questions)prior.add(q.id)
   used.set(key,prior)
   if(!fresh||row.abandoned_at!==null||!hex.test(row.answer_digest??'')||
      !r?.ok||r.snapshotVerified!==true||r.account!==row.account||r.attemptId!==row.id||
      r.day!==row.day||r.ordinal!==row.ordinal||r.total!==5||!Number.isSafeInteger(r.settledAt)||!Number.isFinite(new Date(r.settledAt).getTime())||
      !Array.isArray(r.results)||r.results.length!==5||
      !r.results.every((v,i)=>v?.id===questions[i].id&&v.version===questions[i].version&&typeof v.correct==='boolean')||
      r.correct!==r.results.filter(v=>v.correct).length)continue
   const settledDay=shanghai.format(r.settledAt)
   if(settledDay!==row.day)continue
   students.get(row.label).events.push({eventId:row.id,source:'quiz_settlement',day:row.day,settledDay,
    snapshotVerified:true,freshQuestionSet:true,answersPreviouslyShown:false,
    questions:r.total,correct:r.correct,ordinal:r.ordinal,eligibleToday:r.eligibleToday===true})
  }
  const computed=teacher.buildTeacherPreview([...students.values()],{month:previousMonth,currentMonth,weekDate:day})
  const grades=computed.monthly.map(g=>({grade:g.cohort.replace(/^Demo-/,''),budget:g.budget,
   cutoffTieBudgetReview:g.cutoffTieBudgetReview,rows:g.rankList.map(({label,rank,amount})=>({label,rank,amount}))}))
  return {month:previousMonth,grades,budget:grades.reduce((sum,g)=>sum+g.budget,0),canGrant:false,fixtureOnly:true}
 }
 function freezePrevious(...args){
  if(args.length)throw Error('Monthly freeze accepts no input')
  db.exec('BEGIN IMMEDIATE')
  try{
   const dates=exactMonth(clock())
   let plan=read(dates.previousMonth)
   if(!plan){
    const encoded=JSON.stringify(build(dates)), digest=sha(encoded)
    db.prepare('INSERT INTO qa_monthly_previews VALUES (?,?,?)').run(dates.previousMonth,digest,encoded)
    plan=read(dates.previousMonth)
   }
   db.exec('COMMIT')
   return plan
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 function viewPrevious(...args){
  if(args.length)throw Error('Monthly preview accepts no input')
  return read(exactMonth(clock()).previousMonth)
 }
 // Records only an acknowledgment of the immutable synthetic plan, never approval or payout.
 const findReview=db.prepare('SELECT id FROM qa_monthly_review_receipts WHERE month=? AND grade=? AND digest=?');
 const addReview=db.prepare('INSERT INTO qa_monthly_review_receipts VALUES (?,?,?,?,?)');
 function recordGradeReview({actor,grade,digest}={}){
  if(typeof actor!=='string'||!actor.length||!['G6','G7'].includes(grade)||!hex.test(digest??''))return null;
  db.exec('BEGIN IMMEDIATE');
  try{
   const plan=read(exactMonth(clock()).previousMonth);
   if(!plan||plan.digest!==digest||!plan.grades.some(g=>g.grade===grade)){db.exec('ROLLBACK');return null;}
   const previous=findReview.get(plan.month,grade,digest);
   const id=previous?.id??sha(JSON.stringify(['synthetic-monthly-review',plan.month,grade,digest]));
   if(!previous)addReview.run(plan.month,grade,digest,id,actor);
   db.exec('COMMIT');return {id,replayed:!!previous};
  }catch(error){db.exec('ROLLBACK');throw error;}
 }

 return {freezePrevious,viewPrevious,recordGradeReview}
}
