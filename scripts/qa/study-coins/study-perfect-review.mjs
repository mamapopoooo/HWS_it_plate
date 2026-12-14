import wallet from './quiz-wallet-service.cjs'

export function createPerfectTotals({db,clock}){
 if(typeof clock!=='function'||db.prepare('PRAGMA database_list').all().some(x=>x.file))throw Error('In-memory perfect review only')
 const count=db.prepare('SELECT count(*) AS n FROM qa_perfect_review WHERE class_id=? AND week=?')
 return classId=>{
  const {week}=wallet.periodAt(clock()), pendingCount=count.get(classId,week).n
  return {week,pendingCount,proposedPoints:pendingCount,rewardsEnabled:false}
 }
}

// Trusted internal QA planning only: separate from both ledgers, no payout.
export function createPerfectReview({db,clock,allowed}){
 if(typeof clock!=='function'||typeof allowed!=='function'||
    db.prepare('PRAGMA database_list').all().some(x=>x.file))throw Error('In-memory perfect review only')
 db.exec(`CREATE TABLE IF NOT EXISTS qa_perfect_review(
  account TEXT,week TEXT,attempt TEXT UNIQUE,class_id TEXT NOT NULL,PRIMARY KEY(account,week)
 )`)
 const load=db.prepare('SELECT * FROM attempts WHERE account=? AND id=?')
 const existing=db.prepare('SELECT attempt,class_id FROM qa_perfect_review WHERE account=? AND week=?')
 const prior=db.prepare(`SELECT questions FROM attempts WHERE account=? AND result IS NOT NULL
  AND (day<? OR (day=? AND ordinal<?))`)
 const insert=db.prepare('INSERT INTO qa_perfect_review VALUES(?,?,?,?)')
 return function plan(account,attemptId,classId){
  if(![account,attemptId,classId].every(v=>typeof v==='string'&&v.length>0)||!allowed(account,classId))return null
  const now=clock(),{day,week}=wallet.periodAt(now)
  const row=load.get(account,attemptId),score=row?.result&&JSON.parse(row.result)
  if(!row||row.abandoned_at!==null||row.day!==day||row.ordinal<1||row.ordinal>10||
     !score||score.ok!==true||score.snapshotVerified!==true||score.eligibleToday!==true||
     score.day!==day||score.account!==account||score.attemptId!==attemptId||score.ordinal!==row.ordinal||
     !Number.isSafeInteger(score.settledAt)||score.settledAt>now||wallet.periodAt(score.settledAt).day!==day||
     score.total!==5||score.correct!==5)return null
  const questions=JSON.parse(row.questions), marks=score.results
  if(!Array.isArray(questions)||questions.length!==5||new Set(questions.map(q=>q.id)).size!==5||
     !Array.isArray(marks)||marks.length!==5||!questions.every((q,i)=>marks[i]?.id===q.id&&marks[i].version===q.version&&marks[i].correct===true))return null
  const before=existing.get(account,week)
  // A replay stays in the verified class at score time; transfer never creates a second weekly record.
  if(before&&(before.attempt!==attemptId||before.class_id!==classId))return null
  if(!before){
   const seen=new Set(prior.all(account,day,day,row.ordinal).flatMap(x=>JSON.parse(x.questions).map(q=>q.id)))
   if(questions.some(q=>seen.has(q.id)))return null
   insert.run(account,week,attemptId,classId)
  }
  return {status:'pending-review',source:'learning-perfect',week,proposedPoints:1,replayed:!!before}
 }
}
