"use strict";
const assert=require("node:assert/strict"),{test}=require("node:test");
const {buildTeacherPreview,makePreviewFixture}=require("./teacher-preview-model.cjs");
const fake=()=>({month:"2026-12",currentMonth:"2027-01",weekDate:"2026-12-03"});
const check=(a,o={})=>buildTeacherPreview(a,{...fake(),...o});
const quiz=(eventId,day,correct,ordinal=1,over={})=>({eventId,day,settledDay:day,source:"quiz_settlement",snapshotVerified:true,freshQuestionSet:true,
 answersPreviouslyShown:false,eligibleToday:correct>=3,questions:5,correct,ordinal,...over});
const student=(i,events,cohort="Demo-G7")=>({label:"Demo-"+String(i).padStart(2,"0"),cohort,events});
const total=(p,k)=>p.totals[k];
test("minimum-three, frozen month, same-cohort cutoff ties and explicit planned budget",()=>{
 const p=check(makePreviewFixture());
 assert.equal(p.monthly[0].cohort,"Demo-G7");assert.equal(total(p,"students"),13);assert.equal(total(p,"eligibleStudents"),12);
 assert.equal(total(p,"learningDays"),167);assert.equal(total(p,"monthlyDisplayed"),11);assert.equal(total(p,"monthlyBudget"),15);
 assert.equal(total(p,"cutoffTieBudgetReview"),true);
 assert.deepEqual(p.monthly[0].rankList.slice(-2).map(r=>[r.label,r.rank,r.amount]),[["Demo-10",10,1],["Demo-11",10,1]]);
 assert(!p.monthly[0].rankList.some(x=>x.label==="Demo-12"||x.label==="Demo-13"));
 assert.deepEqual(p.monthly[0].rankList.slice(0,3).map(r=>[r.rank,r.amount]),[[1,3],[2,2],[3,2]]);
 const same=check(makePreviewFixture(),{month:"2027-01"});assert(!same.frozen);assert.deepEqual(same.monthly,[]);assert.equal(total(same,"monthlyBudget"),0);
});
test("secondary criterion is each qualified day's first submission, not first pass or highest result",()=>{
 const days=["2026-12-01","2026-12-02","2026-12-03"];
 const earlierThenPerfect=days.flatMap((day,i)=>[quiz("miss"+i,day,2),quiz("later"+i,day,5,2)]);
 const threeCorrect=days.map((d,i)=>quiz("only"+i,d,3));
 const p=check([student(1,earlierThenPerfect),student(2,threeCorrect),student(3,threeCorrect),student(4,threeCorrect,"Demo-G6")]);
 const g=p.monthly.find(x=>x.cohort==="Demo-G7");
 assert.deepEqual(g.rankList.map(r=>[r.label,r.rank,r.meanPercent,r.amount]),[["Demo-02",1,60,3],["Demo-03",1,60,3],["Demo-01",3,40,2]]);
 assert.deepEqual(p.monthly.find(x=>x.cohort==="Demo-G6").rankList.map(r=>[r.rank,r.amount]),[[1,3]]);
});
test("only verified in-window fresh perfect qualifies; one per Shanghai week even when repeated",()=>{
 const bad=quiz("after-opened","2026-12-05",5,1,{answersPreviouslyShown:true});
 const old=quiz("overnight","2026-12-03",5,1,{settledDay:"2026-12-04"});
 const friday=quiz("fri","2026-12-04",5);
 const weekly=[student(1,[friday,friday,quiz("sat","2026-12-05",5),quiz("next","2026-12-07",5)]),student(2,[bad,old,quiz("over11","2026-12-01",5,11)])];
 const w=check(weekly);
 assert.deepEqual(w.week,{start:"2026-11-30",end:"2026-12-06"});
 assert.deepEqual(w.weekly.map(x=>[x.perfectDays,x.perfectPreview]),[[2,1],[0,0]]);
 assert.equal(total(w,"weeklyPerfectPreview"),1);assert.equal(total(w,"duplicateEvents"),1);
 const next=check(weekly,{weekDate:"2026-12-08"});assert.deepEqual(next.weekly.map(x=>x.perfectPreview),[1,0]);
});
test("teacher, historical and unknown transactions excluded; fields and switches cannot enable real operations",()=>{
 const p=check(makePreviewFixture(),{paid:true,teacherAutoGrant:true,canGrant:true});
 assert.equal(p.paid.enabled,false);assert.equal(p.teacherAutoGrant.enabled,false);assert.equal(p.canGrant,false);
 assert.deepEqual(p.accountingSources.map(x=>x.label),["课堂授予","学习满分","学习月榜"]);
 assert.deepEqual(p.sources.filter(x=>!x.rankable).map(x=>x.total),[1,1,1]);
 assert.equal(total(p,"disqualifiedQuiz"),1);
 assert.throws(()=>check([{label:"A real-name-shaped value",cohort:"Demo-G7",events:[]}]),/虚构标签/);
 assert.throws(()=>check([], {month:"2026-13"}),/月份/);
});
test("ambiguous first-attempt snapshots discarded entirely, including a fake full-score conflict",()=>{
 const e1=quiz("id1","2026-12-01",5),e2=quiz("id2","2026-12-01",2);
 const p=check([student(1,[e1,e2])]);
 assert.equal(total(p,"conflictingDaySnapshots"),1);assert.equal(total(p,"learningDays"),0);assert.equal(total(p,"weeklyPerfectPreview"),0);
});
