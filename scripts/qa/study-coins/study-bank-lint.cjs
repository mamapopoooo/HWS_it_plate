"use strict";

const fixturePolicy = Object.freeze([
  ...["demo-history", "demo-global-only"].map(unit => Object.freeze({grade:"G7",unit,title:unit,unitVersions:Object.freeze(["v1"]),questionVersions:Object.freeze(["v1"])})),
  Object.freeze({ grade:"G7",unit:"demo-multiply",title:"虚构七年级 · 乘法 QA",unitVersions:Object.freeze(["v1","v2"]),questionVersions:Object.freeze(["v1","v2"]) }),
  Object.freeze({ grade:"G6",unit:"demo-subtract",title:"虚构六年级 · 减法 QA",unitVersions:Object.freeze(["v1"]),questionVersions:Object.freeze(["v1","v2"]) })
]);
const strictObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const only=(o,keys)=>Object.keys(o).every(k=>keys.includes(k));
const allowed=new Map(fixturePolicy.map(x=>[x.grade+":"+x.unit,x]));
const policyFor=g=>typeof g.grade==="string"&&typeof g.unit==="string"?allowed.get(g.grade+":"+g.unit):undefined;
const safePart=/^[a-z][a-z0-9-]{0,39}$/;
const answerKey=s=>typeof s==="string"?s.normalize("NFKC").replace(/\u2212/gu,"-").replace(/\s+/gu," ").trim().toLowerCase():"";
const stemKey=s=>answerKey(s).replace(/\s*([+\-×÷*\/=^<>?!:])\s*/gu,"$1")
 .replace(/(?<=\d)\*(?=-?\d)/gu,"×").replace(/(?<=\d)\/(?=-?\d)/gu,"÷");
const safeText=(value,max)=>typeof value==="string"&&value.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u.test(value)&&!!answerKey(value);
function lintImport(payload,{minimumVariants=5}={}){
 const issues=[], unitCounts=[];
 const add=(path,code)=>issues.push({path,code});
 const result=()=>({draftReady:issues.length===0,stage:"draft",published:false,grants:false,issues,unitCounts,minimumVariants});
 if(!Number.isSafeInteger(minimumVariants)||minimumVariants<5||minimumVariants>500){add("minimumVariants","INVALID_MINIMUM_VARIANTS");return result();}
 if(!strictObject(payload)||!only(payload,["synthetic","groups"])||payload.synthetic!==true||!Array.isArray(payload.groups)||payload.groups.length<1||payload.groups.length>8){
  add("payload","SYNTHETIC_BATCH_REQUIRED");return result();
 }
 const seenUnits=new Map(), frozenUnitGroups=new Set();
 for(const [gi,g] of payload.groups.entries()){
  const path="groups["+gi+"]";
  if(!strictObject(g)||!only(g,["grade","unit","unitVersion","questions"])){add(path,"INVALID_GROUP");continue;}
  const cfg=policyFor(g);
  if(!cfg){add(path+".unit","UNKNOWN_GRADE_OR_UNIT");continue;}
  if(!cfg.unitVersions.includes(g.unitVersion)){add(path+".unitVersion","UNAPPROVED_UNIT_VERSION");continue;}
  if(!Array.isArray(g.questions)||g.questions.length>500){add(path+".questions","INVALID_QUESTION_LIST");continue;}
  const unitKey=cfg.grade+":"+cfg.unit;
  const prior=seenUnits.get(unitKey);
  if(prior!==undefined){
   add(path+".unit","DUPLICATE_UNIT_BATCH");frozenUnitGroups.add(unitKey);
  } else seenUnits.set(unitKey,gi);
 }
 const allUnitQuestions = new Map();
 for(const [gi,g] of payload.groups.entries()){
  const path="groups["+gi+"]";
  if(!strictObject(g)||!only(g,["grade","unit","unitVersion","questions"]))continue;
  const cfg=policyFor(g);
  if(!cfg||!cfg.unitVersions.includes(g.unitVersion)||!Array.isArray(g.questions)||g.questions.length>500)continue;
  const unitKey=cfg.grade+":"+cfg.unit;
  if(!allUnitQuestions.has(unitKey))allUnitQuestions.set(unitKey,{group:cfg,rows:[],defs:new Map(),stemDefs:new Map(),contentDefs:new Map()});
  const unit=allUnitQuestions.get(unitKey);
  for(const [qi,q] of g.questions.entries()){
   const qp=path+".questions["+qi+"]", row={valid:true,path:qp};
   unit.rows.push(row);
   const fault=(field,code)=>{row.valid=false;add(qp+(field?"."+field:""),code);};
   if(!strictObject(q)||!only(q,["questionId","version","stem","type","answers","options"])){fault("","INVALID_QUESTION");continue;}
   const id=typeof q.questionId==="string"?q.questionId:"";
   if(!safePart.test(id))fault("questionId","INVALID_QUESTION_ID");
   if(!cfg.questionVersions.includes(q.version))fault("version","UNAPPROVED_QUESTION_VERSION");
   const stem=safeText(q.stem,500)?stemKey(q.stem):"";
   if(!stem)fault("stem","INVALID_STEM");
   if(q.type!=="short"&&q.type!=="choice")fault("type","UNKNOWN_QUESTION_TYPE");
   const okAnswers=Array.isArray(q.answers)&&q.answers.length>=1&&q.answers.length<=8&&q.answers.every(x=>safeText(x,150));
   const answers=okAnswers?q.answers.map(answerKey):[];
   if(!okAnswers||new Set(answers).size!==answers.length)fault("answers","INVALID_ACCEPTED_ANSWERS");
   let options=[];
   if(q.type==="choice"){
     const ok=Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=6&&q.options.every(x=>safeText(x,150));
     options=ok?q.options.map(answerKey):[];
     if(!ok||new Set(options).size!==options.length)fault("options","INVALID_OPTIONS");
     if(answers.length!==1||!options.includes(answers[0]))fault("answers","ANSWER_NOT_UNIQUE_OPTION");
   }else if(Object.hasOwn(q,"options"))fault("options","UNEXPECTED_OPTIONS");
   const duplicate=(dict,key,field,code)=>{
    if(!key)return;
    const prev=dict.get(key);
    if(prev){prev.valid=false;row.valid=false;add(qp+(field?"."+field:""),code);}
    else dict.set(key,row);
   };
   duplicate(unit.defs,safePart.test(id)?id:"","questionId","DUPLICATE_UNIT_QUESTION_ID");
   duplicate(unit.stemDefs,stem,"stem","DUPLICATE_UNIT_STEM");
   duplicate(unit.contentDefs,stem&&okAnswers?JSON.stringify([stem,q.type,answers.toSorted(),options.toSorted()]):"","","DUPLICATE_UNIT_CONTENT");
  }
 }
 for(const [key,u] of allUnitQuestions){
  const capacity=u.rows.filter(r=>r.valid).length;
  const firstGroup=seenUnits.get(key);
  if(capacity<minimumVariants)add("groups["+firstGroup+"].questions","INSUFFICIENT_DISTINCT_VARIANTS");
  unitCounts.push({grade:u.group.grade,unit:u.group.unit,rows:u.rows.length,answerableDistinct:capacity,wholeDisjointGroups:Math.floor(capacity/5),eligible:!frozenUnitGroups.has(key)&&capacity>=minimumVariants&&u.rows.every(x=>x.valid)});
 }
 return result();
}
function previewApproval(payload,options,checked){
 const lint=lintImport(payload,options);
 return {...lint,stage:lint.draftReady&&checked===true?"simulated-approved":"draft",published:false,grants:false};
}
function makeFixture(kind="five"){
 const count=kind==="fifty"?50:5;
 const questions=Array.from({length:count},(_,i)=>({
   questionId:"demo-q"+(i+1),version:"v1",stem:"合成题：计算 "+(i+5)+" × 4 = ?",type:i%2?"short":"choice",
   answers:[String((i+5)*4)],...(i%2?{}:{options:[String((i+5)*4),String((i+5)*4+1),String((i+5)*4-1)]})
 }));
 if(kind==="invalid")questions[4]={...questions[0],questionId:"demo-q999",version:"v2",stem:" 合成题：计算 ５×４＝？ "};
 return {synthetic:true,groups:[{grade:"G7",unit:"demo-multiply",unitVersion:"v1",questions}]};
}
module.exports={fixturePolicy,lintImport,previewApproval,makeFixture};
