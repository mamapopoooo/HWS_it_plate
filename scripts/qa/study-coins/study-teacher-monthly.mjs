import express from 'express'
import {createHash} from 'node:crypto'
import {db} from '../../../server/db.js'
import {previewPath} from './study-signed-preview.mjs'

export const monthlyPath=previewPath+'/teacher-monthly'
export const monthlyPage='/qa/teacher-monthly'
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>年级上月匿名榜 · 合成 QA</title><style>body{font:1rem system-ui;margin:1rem}main{max-width:40rem;margin:auto}button{font:inherit;margin:.25rem}</style>
<main><h1>本年级上月匿名学习榜</h1><p>合成 QA，仅拟发，未发放任何积分。</p>
<p id="summary" role="status">正在读取…</p><p id="review-warning"></p><ol id="ranks"></ol>
<button id="refresh" type="button">重新读取</button><button id="review" type="button" hidden>记录 QA 复核</button>
<p id="review-result" role="status"></p></main>
<script>
const get=id=>document.getElementById(id), status=get('summary'), rows=get('ranks'), button=get('review');
let serial=0, ref=null;
const headers=()=>{
 const token=sessionStorage.getItem('qa-monthly-pilot');
 return token?{Authorization:'StudyPilot '+token}:{};
};
async function read(){
 const request=++serial;
 ref=null;button.hidden=true;button.disabled=false;
 rows.replaceChildren();get('review-warning').textContent='';get('review-result').textContent='';status.textContent='正在读取…';
 try{
  const r=await fetch('${monthlyPath}',{cache:'no-store',headers:headers()});
  if(!r.ok)throw Error();
  const plan=await r.json();if(request!==serial)return;
  status.textContent='北京时间 '+plan.month+' · '+plan.grade+' · 拟发总计 '+plan.budget+'，未发放。';
  if(plan.warnings?.length){
   const text=plan.warnings.map(x=>x==='cutoff_tie'?'第 10 名并列':'拟发超预算').join('、');
   get('review-warning').textContent=text+'：需复核，未发放。';
  }
  ref=plan.reviewRef??null;button.hidden=!ref;
  for(const x of plan.rows){const li=document.createElement('li');li.textContent=x.rank+' · '+x.label+' · 拟发 '+x.amount;rows.append(li);}
 }catch{if(request===serial){rows.replaceChildren();status.textContent='暂无可查看的冻结榜，或年级授权已失效。';}}
}
get('refresh').addEventListener('click',read);
button.addEventListener('click',async()=>{
 if(!ref||button.disabled)return;
 const active=serial;button.disabled=true;
 try{
  const response=await fetch('${monthlyPath}/review',{method:'POST',cache:'no-store',
   headers:{...headers(),'Content-Type':'application/json'},body:JSON.stringify({reference:ref})});
  if(active!==serial)return;
  if(!response.ok){await read();return;}
  const record=await response.json();if(active!==serial)return;
  get('review-result').textContent='已记录 QA 复核，未发放。收据：'+record.receipt;
 }catch{if(active===serial)get('review-result').textContent='无法记录复核，未发放。';}
 finally{if(active===serial)button.disabled=false;}
});
read();
</script></html>`;

export function mountStudyTeacherMonthly(app,{env,pilot,viewPrevious,practiceEnabled,qaReview=null}={}){
 if(process.platform!=='win32'||env?.NODE_ENV!=='development'||env.MOJING_STUDY_SESSION_QA!=='1'||
    env.MOJING_STUDY_TEACHER_QA!=='1'||env.MOJING_STUDY_MONTHLY_QA!=='1'||env.PET_GARDEN_DB!==':memory:'||
    !practiceEnabled||pilot?.scope!=='study.grade-monthly.read'||typeof viewPrevious!=='function'||
    db.prepare('PRAGMA database_list').all().some(x=>x.file)) return null;
 const review=env.MOJING_STUDY_MONTHLY_REVIEW_QA==='1'&&typeof qaReview?.record==='function'?qaReview:null;
 db.exec(`CREATE TABLE IF NOT EXISTS qa_monthly_grade_grants (
  teacher_id TEXT NOT NULL, class_id TEXT NOT NULL, grade TEXT NOT NULL CHECK(grade IN ('G6','G7')),
  generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 9007199254740991),
  active INTEGER NOT NULL CHECK(active IN (0,1)), reviewer INTEGER NOT NULL CHECK(reviewer IN (0,1)),
  PRIMARY KEY(teacher_id,class_id)
 ) STRICT;`);
 const current=db.prepare(`SELECT g.grade,p.generation AS practiceGeneration,m.generation AS monthlyGeneration,m.reviewer
   FROM qa_study_teacher_grants g JOIN users u ON u.id=g.teacher_id JOIN classes c ON c.id=g.class_id
   JOIN qa_study_pilot_generations p ON p.teacher_id=g.teacher_id AND p.class_id=g.class_id
   LEFT JOIN qa_monthly_grade_grants m ON m.teacher_id=g.teacher_id AND m.class_id=g.class_id AND m.grade=g.grade AND m.active=1
   WHERE g.teacher_id=? AND g.class_id=? AND g.revoked_at IS NULL AND u.class_id_ref=g.class_id
     AND u.role='teacher' AND COALESCE(u.is_guest,0)=0 AND p.active=1`);
 const change=db.prepare(`INSERT INTO qa_monthly_grade_grants VALUES (?,?,?,1,?,?)
    ON CONFLICT(teacher_id,class_id) DO UPDATE SET grade=excluded.grade,generation=generation+1,active=excluded.active,reviewer=excluded.reviewer
    RETURNING generation`);
 const setMonthly=db.transaction((teacher,classId,grade,active,reviewer=false)=>{
   const live=current.get(teacher,classId);
   if(!live||live.grade!==grade)throw Error('Current practice assignment required');
   const {generation}=change.get(teacher,classId,grade,active?1:0,active&&reviewer===true?1:0);
   return active?pilot.issue(teacher,classId,live.practiceGeneration,generation):undefined;
 });
 app.get(monthlyPage,(_req,res)=>{
   res.set('Cache-Control','private, no-store');
   res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
   res.type('html').send(html);
 });
 const deny=(res,code)=>res.status(code).json({ok:false});
 function check(req,res,next){
   res.set('Cache-Control','private, no-store');
   if(Object.keys(req.query).length)return deny(res,400);
   const claim=pilot.parse(req.get('authorization'));
   if(!claim)return deny(res,401);
   const live=current.get(claim.sub,claim.grant);
   if(!live||live.practiceGeneration!==claim.generation||live.monthlyGeneration!==claim.scopeGeneration)return deny(res,403);
   req.monthlyLive=live;req.monthlyActor=claim.sub;next();
 }
 function scoped(live){
   let prior;
   try{prior=viewPrevious();}catch{return null;}
   if(!prior||prior.fixtureOnly!==true||prior.canGrant!==false||!/^\d{4}-(0[1-9]|1[0-2])$/.test(prior.month)||
      !/^[a-f0-9]{64}$/.test(prior.digest)||!Array.isArray(prior.grades))return null;
   const groups=prior.grades.filter(g=>g?.grade===live.grade);
   if(groups.length!==1||!Array.isArray(groups[0].rows)||groups[0].rows.some(x=>!x||typeof x!=='object'))return null;
   const group=groups[0],rows=group.rows.map(({label,rank,amount})=>({label,rank,amount}));
   if(rows.some(r=>!/^Demo-(0[1-9]|1[0-9]|20)$/.test(r.label)||!Number.isSafeInteger(r.rank)||r.rank<1||r.rank>10||
      !Number.isSafeInteger(r.amount)||r.amount<1||r.amount>3)||rows.reduce((n,r)=>n+r.amount,0)!==group.budget)return null;
   const cap=qaReview?.caps?.[live.grade], warnings=[];
   if(group.cutoffTieBudgetReview===true)warnings.push('cutoff_tie');
   if(Number.isSafeInteger(cap)&&cap>=0&&group.budget>cap)warnings.push('budget_over');
   const reviewRef=review&&live.reviewer===1&&warnings.length?
    createHash('sha256').update(JSON.stringify([prior.digest,live.grade,warnings])).digest('hex'):null;
   return {digest:prior.digest,data:{month:prior.month,grade:live.grade,budget:group.budget,rows,canGrant:false,
    ...(warnings.length?{warnings}:{}),...(reviewRef?{reviewRef}:{})},reviewRef};
 }
 app.get(monthlyPath,check,(req,res)=>{
   if(req.get('content-length')||req.get('transfer-encoding'))return deny(res,400);
   const data=scoped(req.monthlyLive);
   return data?res.json(data.data):deny(res,404);
 });
 if(review)app.post(monthlyPath+'/review',express.json({limit:'1kb'}),check,(req,res)=>{
   if(req.monthlyLive.reviewer!==1)return deny(res,403);
   if(!req.body||Object.keys(req.body).length!==1||typeof req.body.reference!=='string')return deny(res,400);
   const plan=scoped(req.monthlyLive);
   if(!plan?.reviewRef||req.body.reference!==plan.reviewRef)return deny(res,409);
   const receipt=review.record({actor:req.monthlyActor,grade:plan.data.grade,digest:plan.digest});
   return receipt?res.json({receipt:receipt.id,replayed:receipt.replayed,canGrant:false}):deny(res,409);
 });
 return {setMonthly:(...args)=>setMonthly.immediate(...args)};
}
