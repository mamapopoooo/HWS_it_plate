import {db} from '../../../server/db.js'
import {previewPath} from './study-signed-preview.mjs'

export const monthlyPath=previewPath+'/teacher-monthly'
export const monthlyPage='/qa/teacher-monthly'
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>年级上月匿名榜 · 合成 QA</title><style>body{font:1rem system-ui;margin:1rem}main{max-width:40rem;margin:auto}button{font:inherit}</style>
<main><h1>本年级上月匿名学习榜</h1><p>合成 QA，仅拟发，未发放任何积分。</p>
<p id="summary" role="status">正在读取…</p><ol id="ranks"></ol><button type="button">重新读取</button></main>
<script>
const status=document.getElementById('summary'), rows=document.getElementById('ranks');
let serial=0;
async function read(){
 const request=++serial;
 rows.replaceChildren();status.textContent='正在读取…';
 try{
  const token=sessionStorage.getItem('qa-monthly-pilot');
  const r=await fetch('${monthlyPath}',{cache:'no-store',headers:token?{Authorization:'StudyPilot '+token}:{}});
  if(!r.ok)throw Error();
  const plan=await r.json();if(request!==serial)return;
  status.textContent='北京时间 '+plan.month+' · '+plan.grade+' · 拟发总计 '+plan.budget+'，未发放。';
  for(const x of plan.rows){const li=document.createElement('li');li.textContent=x.rank+' · '+x.label+' · 拟发 '+x.amount;rows.append(li);}
 }catch{if(request===serial){rows.replaceChildren();status.textContent='暂无可查看的冻结榜，或年级授权已失效。';}}
}
document.querySelector('button').addEventListener('click',read);read();
</script></html>`;

export function mountStudyTeacherMonthly(app,{env,pilot,viewPrevious,practiceEnabled}={}){
 if(process.platform!=='win32'||env?.NODE_ENV!=='development'||env.MOJING_STUDY_SESSION_QA!=='1'||
    env.MOJING_STUDY_TEACHER_QA!=='1'||env.MOJING_STUDY_MONTHLY_QA!=='1'||env.PET_GARDEN_DB!==':memory:'||
    !practiceEnabled||pilot?.scope!=='study.grade-monthly.read'||typeof viewPrevious!=='function'||
    db.prepare('PRAGMA database_list').all().some(x=>x.file)) return null;
 db.exec(`CREATE TABLE IF NOT EXISTS qa_monthly_grade_grants (
  teacher_id TEXT NOT NULL, class_id TEXT NOT NULL, grade TEXT NOT NULL CHECK(grade IN ('G6','G7')),
  generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 9007199254740991),
  active INTEGER NOT NULL CHECK(active IN (0,1)), PRIMARY KEY(teacher_id,class_id)
 ) STRICT;`);
 const current=db.prepare(`SELECT g.grade,p.generation AS practiceGeneration,m.generation AS monthlyGeneration
   FROM qa_study_teacher_grants g JOIN users u ON u.id=g.teacher_id JOIN classes c ON c.id=g.class_id
   JOIN qa_study_pilot_generations p ON p.teacher_id=g.teacher_id AND p.class_id=g.class_id
   LEFT JOIN qa_monthly_grade_grants m ON m.teacher_id=g.teacher_id AND m.class_id=g.class_id AND m.grade=g.grade AND m.active=1
   WHERE g.teacher_id=? AND g.class_id=? AND g.revoked_at IS NULL AND u.class_id_ref=g.class_id
     AND u.role='teacher' AND COALESCE(u.is_guest,0)=0 AND p.active=1`);
 const change=db.prepare(`INSERT INTO qa_monthly_grade_grants VALUES (?,?,?,1,?)
    ON CONFLICT(teacher_id,class_id) DO UPDATE SET grade=excluded.grade,generation=generation+1,active=excluded.active
    RETURNING generation`);
 // Trusted synthetic test administration, not exposed as an HTTP route.
 const setMonthly=db.transaction((teacher,classId,grade,active)=>{
   const live=current.get(teacher,classId);
   if(!live||live.grade!==grade)throw Error('Current practice assignment required');
   const {generation}=change.get(teacher,classId,grade,active?1:0);
   return active?pilot.issue(teacher,classId,live.practiceGeneration,generation):undefined;
 });
 app.get(monthlyPage,(_req,res)=>{
   res.set('Cache-Control','private, no-store');
   res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
   res.type('html').send(html);
 });
 app.get(monthlyPath,(req,res)=>{
   res.set('Cache-Control','private, no-store');
   const deny=(code)=>res.status(code).json({ok:false});
   if(Object.keys(req.query).length||req.get('content-length')||req.get('transfer-encoding'))return deny(400);
   const claim=pilot.parse(req.get('authorization'));
   if(!claim)return deny(401);
   const live=current.get(claim.sub,claim.grant);
   if(!live||live.practiceGeneration!==claim.generation||live.monthlyGeneration!==claim.scopeGeneration)return deny(403);
   let prior;
   try{prior=viewPrevious();}catch{return deny(404);}
   if(!prior||prior.fixtureOnly!==true||prior.canGrant!==false||!/^\d{4}-(0[1-9]|1[0-2])$/.test(prior.month)||
      !Array.isArray(prior.grades))return deny(404);
   const group=prior.grades.filter(g=>g?.grade===live.grade);
   if(group.length!==1||!Array.isArray(group[0].rows)||group[0].rows.some(x=>!x||typeof x!=='object'))return deny(404);
   const rows=group[0].rows.map(({label,rank,amount})=>({label,rank,amount}));
   if(rows.some(r=>!/^Demo-(0[1-9]|1[0-9]|20)$/.test(r.label)||!Number.isSafeInteger(r.rank)||r.rank<1||r.rank>10||
      !Number.isSafeInteger(r.amount)||r.amount<1||r.amount>3)||rows.reduce((n,r)=>n+r.amount,0)!==group[0].budget)return deny(404);
   return res.json({month:prior.month,grade:live.grade,budget:group[0].budget,rows,canGrant:false});
 });
 return {setMonthly:(...args)=>setMonthly.immediate(...args)};
}
