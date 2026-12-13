"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {lintImport,previewApproval,makeFixture}=require("./study-bank-lint.cjs");
const rows=b=>b.groups[0].questions;
const codes=r=>new Set(r.issues.map(x=>x.code));
const ok=(f,m=5)=>lintImport(f,{minimumVariants:m});
test("first release 5 distinct questions supports one disjoint group; four cannot simulate approval",()=>{
 const f=makeFixture(),r=ok(f);
 assert.equal(r.draftReady,true);assert.equal(r.unitCounts[0].answerableDistinct,5);assert.equal(r.unitCounts[0].wholeDisjointGroups,1);
 rows(f).pop();const bad=previewApproval(f,{minimumVariants:5},true);
 assert.equal(bad.stage,"draft");assert(codes(bad).has("INSUFFICIENT_DISTINCT_VARIANTS"));assert(!bad.published&&!bad.grants);
});
test("capacity 50 is required for ten all-distinct 5-question groups and configurable lower bounds cannot go below 5",()=>{
 const fifty=makeFixture("fifty"),r=ok(fifty,50);
 assert.equal(r.draftReady,true);assert.equal(r.unitCounts[0].wholeDisjointGroups,10);
 rows(fifty).pop();const r49=ok(fifty,50);
 assert.equal(r49.draftReady,false);assert.equal(r49.unitCounts[0].wholeDisjointGroups,9);
 for(const m of [4,0,1.5,"50",501])assert(codes(ok(makeFixture(),m)).has("INVALID_MINIMUM_VARIANTS"));
});
test("NFKC, whitespace around math signs and changed version cannot hide duplicates",()=>{
 const bad=ok(makeFixture("invalid"));assert(!bad.draftReady);
 assert(codes(bad).has("DUPLICATE_UNIT_STEM"));assert(codes(bad).has("DUPLICATE_UNIT_CONTENT"));assert.equal(bad.unitCounts[0].answerableDistinct,3);
 const f=makeFixture();rows(f)[4].questionId=rows(f)[1].questionId;
 assert(codes(ok(f)).has("DUPLICATE_UNIT_QUESTION_ID"));
 const distinct=makeFixture();rows(distinct)[0].stem="DEMO 2 − 3 = ?";rows(distinct)[1].stem="Demo 2 + 3 = ?";
 assert.equal(ok(distinct).draftReady,true);
 const aliases=makeFixture();rows(aliases)[4].stem="合成题：计算 ５ * ４＝？";
 assert(codes(ok(aliases)).has("DUPLICATE_UNIT_STEM"),"Equivalent numeric multiplication marks cannot hide duplicate content");
});
test("duplicate stable question across two submitted versions within one unit is not approved",()=>{
 const f=makeFixture(),another=structuredClone(f.groups[0]);another.unitVersion="v2";another.questions[0].version="v2";
 f.groups.push(another);const r=ok(f);assert(!r.draftReady);assert(codes(r).has("DUPLICATE_UNIT_BATCH"));assert(codes(r).has("DUPLICATE_UNIT_QUESTION_ID"));
 const separate=makeFixture();const other=structuredClone(separate.groups[0]);other.grade="G6";other.unit="demo-subtract";separate.groups.push(other);
 assert.equal(ok(separate).draftReady,true);
});
test("unknown grades/units, coerced IDs, unknown unit version and unknown row version all block",()=>{
 const verdict=(changes, expected)=>{const f=makeFixture();Object.assign(f.groups[0],changes);assert(codes(ok(f)).has(expected));};
 verdict({grade:"G9"},"UNKNOWN_GRADE_OR_UNIT");verdict({unit:"real-unit"},"UNKNOWN_GRADE_OR_UNIT");
 verdict({grade:["G7"]},"UNKNOWN_GRADE_OR_UNIT");verdict({unitVersion:"v99"},"UNAPPROVED_UNIT_VERSION");
 const bad=makeFixture();rows(bad)[1].version="v99";assert(codes(ok(bad)).has("UNAPPROVED_QUESTION_VERSION"));
});
test("blank/numeric answer, Unicode duplicate choices, absent answer, type and unexpected fields deny",()=>{
 for(const [mut,issue] of [
  [q=>{q.answers=["  "];},"INVALID_ACCEPTED_ANSWERS"],
  [q=>{q.answers=[100];},"INVALID_ACCEPTED_ANSWERS"],
  [q=>{q.options=["20","２０","21"];},"INVALID_OPTIONS"],
  [q=>{q.answers=["not-existing"];},"ANSWER_NOT_UNIQUE_OPTION"],
  [q=>{q.answers=["20","21"];},"ANSWER_NOT_UNIQUE_OPTION"],
  [q=>{q.type="essay";},"UNKNOWN_QUESTION_TYPE"],
  [q=>{q.realStudentName="should-not-be-accepted";},"INVALID_QUESTION"],
 ]){
  const f=makeFixture();mut(rows(f)[0]);const r=ok(f);assert(!r.draftReady);assert(codes(r).has(issue));
 }
});
test("approval is explicitly bool true, simulated, never writes publish or grants, does not mutate fixture",()=>{
 const f=makeFixture(),snapshot=JSON.stringify(f);
 for(const b of [false,"true",1,{approved:true}])assert.equal(previewApproval(f,{},b).stage,"draft");
 const r=previewApproval(f,{},true);assert.equal(r.stage,"simulated-approved");assert.equal(r.published,false);assert.equal(r.grants,false);
 assert.equal(JSON.stringify(f),snapshot);assert.equal(previewApproval({...f,synthetic:false},{},true).stage,"draft");
});
