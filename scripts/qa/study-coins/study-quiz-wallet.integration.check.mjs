
import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import walletFixtures from './dual-wallet.check.cjs'
import wallet from './quiz-wallet-service.cjs'
import { createStudyQuizFixture } from './study-quiz-fixture.mjs'
const { setup } = walletFixtures
const { periodAt, transact, claimQuiz } = wallet

function fromScoringRecord(quiz, account, id) {
  // The stored result is read using the authenticated owner and is NOT a browser response.
  const r = quiz.settlement(account, id)
  if (!r || r.ok !== true || r.snapshotVerified !== true || r.account !== account || r.attemptId !== id) return null
  return {
    account:r.account, attemptId:r.attemptId, settlement:'verified', snapshotVerified:r.snapshotVerified,
    attemptStartDay:r.day, eligibleToday:r.eligibleToday, settledAt:r.settledAt, questionCount:r.total,
    correctCount:r.correct, attemptNumber:r.ordinal
  }
}

const make = unit => Array.from({length:52}, (_,i)=>({
  id:unit+'-fixture-'+i, version:'fixture-v1', prompt:'Fictional question '+i, accepted:['alpha'],
  explanation:'Synthetic explanation.'
}))
const profile={account:'coin-only',allowedUnits:['allowed','review']}
const build = (t,start='2026-12-13T15:50:00Z')=>{
  let now=Date.parse(start)
  const db=new DatabaseSync(':memory:');setup(db)
  const quiz=createStudyQuizFixture({bank:{allowed:make('allowed'),review:make('review')},clock:()=>now})
  t.after(()=>{quiz.close();db.close()})
  const jump=(s)=>{now=Date.parse(s)}
  const settleFor=(a,id)=>fromScoringRecord(quiz,a,id)
  const claim=(id)=>claimQuiz(db,profile.account,{attemptId:id},now,settleFor)
  const buy=(eventId)=>transact(db,{account:profile.account,kind:'purchase',eventId},now)
  const balance=(currency)=>db.prepare('SELECT balance FROM wallet WHERE account=? AND currency=?').get(profile.account,currency).balance
  const ledger=()=>db.prepare('SELECT kind,currency,delta,period,event_id FROM ledger WHERE account=? ORDER BY kind,event_id').all(profile.account)
  return {quiz,db,jump,claim,buy,balance,ledger,getNow:()=>now,settleFor}
}
const answer=(group,correct)=>Object.fromEntries(group.questions.map((q,i)=>[q.id,i<correct?' ＡＬＰＨＡ ':'incorrect']))
function answerGroup(quiz,correct,unit='allowed'){
  const group=quiz.start(profile,unit);assert.equal(group.ok,true);
  assert.equal(group.questions.length,5);assert(group.questions.every(x=>!Object.hasOwn(x,'accepted')));
  const result=quiz.submit(profile,group.id,answer(group,correct));assert.equal(result.correct,correct);
  return {group,result};
}
test('start -> actual answers -> stored 2/5 and 3/5 -> daily claims -> purchase with zero classroom', t=>{
  const {quiz,db,jump,claim,buy,balance,ledger}=build(t)
  const fail=answerGroup(quiz,2);assert.equal(fail.result.pass,false)
  assert.equal(claim(fail.group.id).code,'QUIZ_NOT_ELIGIBLE');assert.equal(balance('coin'),0);
  const pass=answerGroup(quiz,3);assert.equal(pass.result.pass,true)
  const fromDb=quiz.settlement(profile.account,pass.group.id);
  assert.equal(fromDb.snapshotVerified,true);assert.equal(typeof fromDb.settledAt,'number')
  assert.equal(quiz.settlement('not-a',pass.group.id),null);
  const credited=claim(pass.group.id);assert.equal(credited.ok,true);assert.equal(balance('coin'),10);
  assert.deepEqual(claim(pass.group.id),{...credited,replayed:true});
  assert.deepEqual(quiz.submit(profile,pass.group.id,answer(pass.group,3)),{...pass.result,replayed:true});
  const passAgain=answerGroup(quiz,5,'review');assert.deepEqual(claim(passAgain.group.id),{...credited,replayed:true});
  assert.equal(balance('coin'),10);assert.equal(ledger().length,1)
  assert.equal(buy('buy-a').ok,false);assert.equal(balance('classroom'),0)
  jump('2026-12-13T16:05:00Z')
  const next=answerGroup(quiz,4);assert.equal(next.group.ordinal,1)
  assert.equal(claim(next.group.id).ok,true);assert.equal(buy('buy-a').ok,true);
  assert.equal(balance('coin'),0);assert.equal(balance('classroom'),0)
  assert.equal(db.prepare('SELECT sku FROM owns WHERE account=?').get(profile.account).sku,'demo-ribbon')
  assert.equal(ledger().length,3);assert.equal(db.prepare('SELECT game_points FROM users WHERE id=?').get(profile.account).game_points,777);
})
test('tenth question group is eligible; cap prevents 11 across authorized units',t=>{
  const {quiz,claim,balance,ledger}=build(t)
  for(let i=1;i<=10;i++){
    const {group}=answerGroup(quiz,i===10?3:2,i%2?'allowed':'review')
    assert.equal(group.ordinal,i);assert.equal(claim(group.id).ok,i===10);
  }
  assert.equal(quiz.start(profile,'review').code,'DAILY_ATTEMPT_LIMIT')
  assert.equal(claim('missing-11').ok,false);assert.equal(balance('coin'),10);assert.equal(ledger().length,1)
})
test('open before Shanghai midnight grades after midnight yet cannot mint; fail closed even if eligibility flag is forged',t=>{
  const {quiz,db,jump,claim,balance,ledger,getNow,settleFor}=build(t)
  const old=quiz.start(profile,'allowed');assert.equal(old.day,'2026-12-13')
  jump('2026-12-13T16:00:05Z')
  const late=quiz.submit(profile,old.id,answer(old,3))
  assert.equal(late.correct,3);assert.equal(late.pass,true);assert.equal(late.eligibleToday,false);
  assert.equal(late.day,'2026-12-13');assert.equal(periodAt(late.settledAt).day,'2026-12-14');
  assert.equal(claim(old.id).code,'QUIZ_NOT_ELIGIBLE')
  const impossible=()=>({...settleFor(profile.account,old.id),eligibleToday:true});
  assert.equal(claimQuiz(db,profile.account,{attemptId:old.id},getNow(),impossible).code,'QUIZ_NOT_ELIGIBLE')
  assert.equal(balance('coin'),0);assert.equal(ledger().length,0)
  const fresh=answerGroup(quiz,3);assert.equal(fresh.group.day,'2026-12-14');assert.equal(fresh.group.ordinal,1);
  assert.equal(claim(fresh.group.id).ok,true);assert.equal(ledger().length,1);
})
