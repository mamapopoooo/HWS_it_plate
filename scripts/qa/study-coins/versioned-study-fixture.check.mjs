import assert from 'node:assert/strict'
import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import walletChecks from './dual-wallet.check.cjs'
import wallet from './quiz-wallet-service.cjs'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'
const testUnit='demo-multiply',grade='G7',awardAccount='coin-only';
const profile=(account=awardAccount)=>({account,grade,allowedUnits:[testUnit]});
const policyDate='2026-12-13T14:00:00Z';
function payload(version,count=12){
 const factor=version==='v1'?4:5;
 return {synthetic:true,groups:[{grade,unit:testUnit,unitVersion:version,questions:Array.from({length:count},(_,i)=>({
   questionId:'demo-freeze-'+String(i+1),version,stem:'合成题：'+(i+7)+' × '+factor+' = ?',type:"short",answers:[String((i+7)*factor)]
 }))}]};
}
function scene(t,{minimumVariants=5,instant=policyDate}={}){
 let now=Date.parse(instant);
 const reg=createVersionedStudyFixture({clock:()=>now,minimumVariants});
 const db=new DatabaseSync(':memory:');walletChecks.setup(db);
 t.after(()=>{reg.close();db.close();});
 const getBalance=()=>db.prepare("SELECT balance FROM wallet WHERE account=? AND currency='coin'").get(awardAccount).balance;
 const getLedger=()=>db.prepare('SELECT event_id,kind,currency FROM ledger WHERE account=? ORDER BY event_id').all(awardAccount);
 const claim=(attemptId)=>wallet.claimQuiz(db,awardAccount,{attemptId},now,(account,id)=>{
   const r=reg.settlement(account,id);if(!r)return null;
   return {account:r.account,attemptId:r.attemptId,settlement:'verified',snapshotVerified:r.snapshotVerified,
    attemptStartDay:r.day,eligibleToday:r.eligibleToday,settledAt:r.settledAt,questionCount:r.total,correctCount:r.correct,attemptNumber:r.ordinal};
 });
 return {reg,db,claim,getBalance,getLedger,jump:s=>{now=Date.parse(s);}};
}
const approve=(reg,d,expectedCurrent,checked=true,digest=d.digest)=>reg.simulateApproval({
  grade:d.grade,unit:d.unit,version:d.version,expectedCurrent,checked,digest
});
const answer=(g,factorOverride)=>Object.fromEntries(g.questions.map(q=>{
 const expr=/(\d+)\s*×\s*(\d+)/u.exec(q.prompt);assert(expr);
 return [q.id,String(Number(expr[1])*Number(factorOverride??expr[2]))];
}));
const assertVersion=(g,version)=>{
 assert.equal(g.ok,true);assert.equal(g.questions.length,5);
 for(const q of g.questions){assert.equal(q.version,version);assert(!Object.hasOwn(q,'accepted'));assert(!Object.hasOwn(q,'explanation'));}
};
test('draft is not a generator and a fabricated draft reference cannot mint coins',t=>{
 const {reg,claim,getBalance,getLedger}=scene(t);
 const invalid=payload('v1',4);assert.equal(reg.stageDraft(invalid).code,'DRAFT_LINT_FAILED');
 const d=reg.stageDraft(payload('v1'));
 assert.equal(d.stage,'draft');assert.equal(d.published,false);assert.equal(d.grants,false);
 assert.equal(reg.start(profile(),testUnit).code,'NO_APPROVED_UNIT');assert.equal(claim(d.digest).ok,false);
 assert.equal(approve(reg,d,null,false).code,'EXPLICIT_APPROVAL_REQUIRED');
 assert.equal(reg.start(profile(),testUnit).code,'NO_APPROVED_UNIT');
 assert.equal(approve(reg,d,null,true,'0'.repeat(64)).code,'DRAFT_DIGEST_MISMATCH');
 assert.equal(getBalance(),0);assert.deepEqual(getLedger(),[]);
});
test('checkbox + digest + expected pointer, duplicate approvals no second row, blocks stale and backward moves',t=>{
 const {reg}=scene(t);
 const d1=reg.stageDraft(payload('v1'));const d2=reg.stageDraft(payload('v2'));
 assert.equal(approve(reg,d1,null).stage,'simulated-approved');
 assert.equal(approve(reg,d2,null).code,'STALE_ACTIVE_VERSION');
 assertVersion(reg.start(profile('other-demo'),testUnit),'v1');
 const v2=approve(reg,d2,'v1');assert.equal(v2.stage,'simulated-approved');assert.equal(v2.published,false);assert.equal(v2.grants,false);
 assert.equal(approve(reg,d2,'v1').replayed,true);
 assert.equal(approve(reg,d1,'v2').code,'VERSION_MUST_MOVE_FORWARD');
 assert.deepEqual(reg.diagnostics(),{revisions:2,approvals:2,active:1});
 assertVersion(reg.start(profile('new-demo'),testUnit),'v2');
 const loaded=reg.revision(grade,testUnit,'v1');assert(Object.isFrozen(loaded.group.questions[0].answers));
 assert.throws(()=>loaded.group.questions[0].answers.push('bad'),/extensible|read only/);
 const changed=payload('v1');changed.groups[0].questions[0].answers=['999'];
 assert.equal(reg.stageDraft(changed).code,'REVISION_IMMUTABLE');
 assert.equal(reg.revision(grade,testUnit,'v1').group.questions[0].answers[0],'28');
});
test('version switch freezes open v1 groups and later v2 groups; replay is immutable and coin remains one per day',t=>{
 const {reg,claim,getBalance,getLedger}=scene(t),p=profile();
 const d1=reg.stageDraft(payload('v1'));assert.equal(approve(reg,d1,null).ok,true);
 const old=reg.start(p,testUnit);assertVersion(old,'v1');
 const v2Draft=payload('v2'),d2=reg.stageDraft(v2Draft);assert.equal(d2.ok,true);
 v2Draft.groups[0].questions[0].answers[0]='untrusted-mutation';
 assertVersion(reg.start(profile('still-v1'),testUnit),'v1');
 assert.equal(approve(reg,d2,'v1').ok,true);
 assert.equal(reg.revision(grade,testUnit,'v2').group.questions[0].answers[0],'35');
 const resumed=reg.start(p,testUnit);assert.equal(resumed.id,old.id);assertVersion(resumed,'v1');
 const oldAnswers=answer(old);const graded=reg.submit(p,old.id,oldAnswers);
 assert.equal(graded.correct,5);assert.equal(graded.eligibleToday,true);assert(graded.results.every(x=>x.version==='v1'));
 assert.deepEqual(reg.settlement(p.account,old.id),graded);
 const receipt=claim(old.id);assert.equal(receipt.ok,true);assert.equal(getBalance(),10);
 assert.deepEqual(reg.submit(p,old.id,oldAnswers),{...graded,replayed:true});
 assert.equal(reg.submit(p,old.id,answer(old,5)).code,'ATTEMPT_CLOSED');
 assert.deepEqual(claim(old.id),{...receipt,replayed:true});
 const fresh=reg.start(p,testUnit);assertVersion(fresh,'v2');assert.notEqual(fresh.id,old.id);
 assert(fresh.questions.every(q=>!old.questions.some(p=>p.id===q.id)),'stable same-day distinct IDs');
 const newGrade=reg.submit(p,fresh.id,answer(fresh));assert.equal(newGrade.correct,5);assert(newGrade.results.every(x=>x.version==='v2'));
 assert.deepEqual(claim(fresh.id),{...receipt,replayed:true});
 assert.equal(getBalance(),10);assert.equal(getLedger().length,1);
});
test('v1 crossing Shanghai midnight still grades v1 but never mints; fresh v2 can earn next day',t=>{
 const {reg,claim,getBalance,getLedger,jump}=scene(t,{instant:'2026-12-13T15:59:50Z'}),p=profile();
 assert.equal(approve(reg,reg.stageDraft(payload('v1')),null).ok,true);
 const old=reg.start(p,testUnit);
 assert.equal(approve(reg,reg.stageDraft(payload('v2')),'v1').ok,true);
 jump('2026-12-13T16:00:02Z');
 const oldGrade=reg.submit(p,old.id,answer(old));assert.equal(oldGrade.correct,5);assert.equal(oldGrade.eligibleToday,false);
 assert(oldGrade.results.every(x=>x.version==='v1'));
 assert.equal(claim(old.id).code,'QUIZ_NOT_ELIGIBLE');assert.equal(getBalance(),0);assert.equal(getLedger().length,0);
 const next=reg.start(p,testUnit);assertVersion(next,'v2');assert.equal(next.ordinal,1);
 assert.equal(reg.submit(p,next.id,answer(next)).correct,5);assert.equal(claim(next.id).ok,true);
 assert.equal(getBalance(),10);assert.equal(getLedger()[0].event_id,'2026-12-14');
});
test('configured minimum 50 binds to draft digest before any simulated approval',t=>{
 const {reg}=scene(t,{minimumVariants:50});
 assert.equal(reg.stageDraft(payload('v1',49)).code,'DRAFT_LINT_FAILED');
 const made=reg.stageDraft(payload('v1',50));assert.equal(made.ok,true);
 assert.equal(approve(reg,made,null).ok,true);assertVersion(reg.start(profile(),testUnit),'v1');
});
