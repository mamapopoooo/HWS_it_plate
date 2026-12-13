"use strict";

// Synthetic teacher QA. Calendar input is an already-normalized Asia/Shanghai day.
const ISO_DAY=/^\d{4}-\d{2}-\d{2}$/;
const MIDNIGHT=86400000;
const SOURCES={
  quiz:{label:"答题学币 · 可信评分",rankable:true},
  teacher:{label:"课堂积分 · 教师来源",rankable:false},
  legacy:{label:"历史混合账 · 不计",rankable:false},
  unknown:{label:"来源不明 · 不计",rankable:false}
};
function safeDay(day){
 if(typeof day!=="string"||!ISO_DAY.test(day))return false;
 const ms=Date.parse(day+"T00:00:00Z");
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===day;
}
const isoDate=ms=>new Date(ms).toISOString().slice(0,10);
function dayPlus(d,n){return isoDate(Date.parse(d+"T00:00:00Z")+n*MIDNIGHT);}
function weekBounds(day){
 if(!safeDay(day))throw Error("无效的上海日期");
 const dow=new Date(day+"T00:00:00Z").getUTCDay()||7;
 const start=dayPlus(day,1-dow);return {start,end:dayPlus(start,6)};
}
function monthBounds(month){
 const start=month+"-01"; if(typeof month!=="string"||!/^\d{4}-\d{2}$/.test(month)||!safeDay(start)||month.startsWith("9999"))throw Error("无效月份");
 const end=new Date(start+"T00:00:00Z");end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
 return {start,end:isoDate(end.getTime())};
}
const inRange=(day,{start,end})=>day>=start&&day<=end;
function classify(source){
 return source==="quiz_settlement"?"quiz":source==="teacher_award"?"teacher":source==="legacy_game_points"?"legacy":"unknown";
}
function validLabel(x){return typeof x==="string"&&/^Demo-(?:0[1-9]|1[0-9]|20)$/.test(x);}
function validEvent(event){
 return !!event&&typeof event.eventId==="string"&&/^[\w.-]{1,64}$/.test(event.eventId)&&safeDay(event.day);
}
function verifiedQuiz(e){
 return classify(e.source)==="quiz"&&e.snapshotVerified===true&&e.freshQuestionSet===true&&e.answersPreviouslyShown===false&&e.settledDay===e.day&&e.questions===5&&
 Number.isSafeInteger(e.ordinal)&&e.ordinal>=1&&e.ordinal<=10&&Number.isSafeInteger(e.correct)&&e.correct>=0&&e.correct<=5;
}
const qualifies=e=>verifiedQuiz(e)&&e.eligibleToday===true&&e.correct>=3;
const potentialFor=rank=>rank===1?3:rank<=3?2:1;
const validCohort=c=>typeof c==="string"&&/^Demo-G[67]$/.test(c);
function buildTeacherPreview(students,{month,weekDate,currentMonth}={}){
 if(!Array.isArray(students))throw Error("仅允许虚构夹具列表");
 const monthSpan=monthBounds(month),week=weekBounds(weekDate);
 monthBounds(currentMonth);const frozen=month<currentMonth;
 const labels=new Set();
 const sourceSummary=Object.fromEntries(Object.keys(SOURCES).map(k=>[k,{label:SOURCES[k].label,total:0,rankable:SOURCES[k].rankable}]));
 const rows=[];let duplicateEvents=0,invalidEvents=0,disqualifiedQuiz=0,conflictingDaySnapshots=0;
 for(const student of students){
  if(!validLabel(student?.label)||labels.has(student.label)||!Array.isArray(student.events)||!validCohort(student.cohort))throw Error("无效或重复的虚构标签");
  labels.add(student.label);
  const days=new Map(),events=new Map(),perfectDays=new Set();
  for(const event of student.events){
   if(!validEvent(event)){invalidEvents++;continue;}
   const key=event.eventId;
   const digest=JSON.stringify([event.day,event.source,event.snapshotVerified,event.eligibleToday,event.questions,event.correct,event.ordinal,event.settledDay,event.freshQuestionSet,event.answersPreviouslyShown]);
   const existing=events.get(key);
   if(existing){duplicateEvents++; if(existing.digest!==digest)existing.conflict=true;continue;}
   events.set(key,{event,digest,conflict:false});
  }
  for(const {event:e,conflict} of events.values()){
   if(conflict){invalidEvents++;continue;}
   const source=classify(e.source);
   if(inRange(e.day,monthSpan)){
    sourceSummary[source].total++;
    if(source==="quiz"&&!qualifies(e))disqualifiedQuiz++;
   }
   if((inRange(e.day,monthSpan)||inRange(e.day,week))&&verifiedQuiz(e)){
     const byDay=days.get(e.day)??{qualifies:false,perfect:false,byOrdinal:new Map(),conflict:false};
     const previous=byDay.byOrdinal.get(e.ordinal);
     if(previous!==undefined&&previous!==e.correct)byDay.conflict=true;
     byDay.byOrdinal.set(e.ordinal,e.correct);byDay.qualifies ||= qualifies(e);
     byDay.perfect ||= qualifies(e)&&e.correct===5;days.set(e.day,byDay);
   }
  }
  const qualifiedDays=[];
  for(const [day,x] of days){
   if(x.conflict){conflictingDaySnapshots++;continue;}
   if(inRange(day,monthSpan)&&x.qualifies)qualifiedDays.push(x);
   if(inRange(day,week)&&x.perfect)perfectDays.add(day);
  }
  const firstCorrectSum=qualifiedDays.reduce((n,x)=>n+x.byOrdinal.get(Math.min(...x.byOrdinal.keys())),0);
  rows.push({label:student.label,cohort:student.cohort,learningDays:qualifiedDays.length,firstCorrectSum,
    perfectDays:perfectDays.size,perfectPreview:perfectDays.size?1:0});
 }
 const eligible=rows.filter(r=>r.learningDays>=3);
 const groups=Object.groupBy(eligible,r=>r.cohort);
 const monthly=frozen?Object.entries(groups).sort(([a],[b])=>a.localeCompare(b,"en")).map(([cohort,members])=>{
   const ordered=members.sort((a,b)=>b.learningDays-a.learningDays||b.firstCorrectSum-a.firstCorrectSum||a.label.localeCompare(b.label,"en"));
   let rank=0;
   const rankList=[];
   for(const [i,r] of ordered.entries()){
    const before=ordered[i-1];
    if(!before||r.learningDays!==before.learningDays||r.firstCorrectSum!==before.firstCorrectSum)rank=i+1;
    if(rank>10)break;
    rankList.push({label:r.label,rank,learningDays:r.learningDays,meanPercent:r.firstCorrectSum/(r.learningDays*5)*100,amount:potentialFor(rank)});
   }
   return {cohort,eligible:ordered.length,rankList,budget:rankList.reduce((n,r)=>n+r.amount,0),cutoffTieBudgetReview:rankList.length>10};
 }):[];
 return {
  month:monthSpan,week,frozen,monthly,weekly:rows.map(({label,cohort,perfectDays,perfectPreview})=>({label,cohort,perfectDays,perfectPreview})),
  sources:Object.values(sourceSummary),
  accountingSources:[{label:"课堂授予",scope:"仅教师正式发放，不进入此预览奖励"},{label:"学习满分",scope:"后端核验，上海自然周每人最多 1 积分"},{label:"学习月榜",scope:"冻结上月、同年级，奖励预估待老师核准"}],
  totals:{students:rows.length,activeStudents:rows.filter(r=>r.learningDays>0).length,eligibleStudents:eligible.length,
    learningDays:rows.reduce((n,r)=>n+r.learningDays,0),weeklyPerfectPreview:rows.reduce((n,r)=>n+r.perfectPreview,0),
    monthlyDisplayed:monthly.reduce((n,g)=>n+g.rankList.length,0),monthlyBudget:monthly.reduce((n,g)=>n+g.budget,0),
    cutoffTieBudgetReview:monthly.some(g=>g.cutoffTieBudgetReview),duplicateEvents,invalidEvents,disqualifiedQuiz,conflictingDaySnapshots},
  paid:{enabled:false,reason:"默认禁用；本页没有付款、扣分、发放能力"},teacherAutoGrant:{enabled:false},canGrant:false,fixtureOnly:true
 };
}
function makePreviewFixture(){
 const lengths=[19,18,17,16,15,14,13,12,11,10,10,10,2];
 return lengths.map((length,i)=>{
  const label="Demo-"+String(i+1).padStart(2,"0");
  const events=Array.from({length},(_,n)=>({eventId:"q"+n,day:"2026-12-"+String(n+1).padStart(2,"0"),source:"quiz_settlement",
    snapshotVerified:true,freshQuestionSet:true,answersPreviouslyShown:false,eligibleToday:true,questions:5,correct:i<3&&n<3?5:i===11?3:n<10?4:3,ordinal:1,settledDay:"2026-12-"+String(n+1).padStart(2,"0")}));
  if(i===0)events.push({...events[0]},{...events[0],eventId:"distinct-attempt-same-day",ordinal:2},{eventId:"teacher1",day:"2026-12-22",source:"teacher_award"},
     {eventId:"legacy1",day:"2026-12-23",source:"legacy_game_points"},{eventId:"unknown1",day:"2026-12-24",source:"legacy_or_external"},
     {eventId:"failed1",day:"2026-12-25",source:"quiz_settlement",snapshotVerified:true,freshQuestionSet:true,answersPreviouslyShown:false,eligibleToday:false,questions:5,correct:2,ordinal:1,settledDay:"2026-12-25"});
  if(i===11) events.push({...events[0],eventId:"same-day-later-perfect",ordinal:2,correct:5});
  return {label,cohort:"Demo-G7",events};
 });
}
module.exports={buildTeacherPreview,makePreviewFixture};
