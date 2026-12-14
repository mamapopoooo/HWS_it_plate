import assert from 'node:assert/strict'
import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {createPerfectReview} from './study-perfect-review.mjs'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'

test('trusted scorer creates weekly review only; retries, exposures, cross-day and no award',()=>{
 const db=new DatabaseSync(':memory:')
 let time=Date.parse('2027-01-03T15:45:00Z'),enabled=false
 const clock=()=>time,quiz=createVersionedStudyFixture({clock,database:db})
 const grade='G7',version='v1',profile={account:'fake-a',grade,allowedUnits:['demo-multiply','demo-history','demo-global-only']}
 for(const [unit,offset] of [['demo-multiply',1],['demo-history',100],['demo-global-only',200]]){
  const input={synthetic:true,groups:[{grade,unit,unitVersion:version,questions:
    Array.from({length:10},(_,i)=>({questionId:unit+'-'+i,version,type:'short',stem:(i+offset)+' × 3 = ?',answers:[String((i+offset)*3)]}))}]}
  const staged=quiz.stageDraft(input);assert.ok(staged.ok,JSON.stringify(staged.issues))
  assert.ok(quiz.simulateApproval({grade,unit,version,digest:staged.digest,expectedCurrent:null,checked:true}).ok)
 }
 let classId='fake-class-before'
 const plan=createPerfectReview({db,clock,allowed:(a,c)=>enabled&&a===profile.account&&c===classId})
 const planHere=(a,attempt)=>plan(a,attempt,classId)
 const gradeWith=(a,count)=>quiz.submit(profile,a.id,Object.fromEntries(a.questions.map((q,i)=>[q.id,i<count?String(Number(/^\d+/.exec(q.prompt)[0])*3):'wrong'])))
 const notPerfect=quiz.start(profile,'demo-multiply');assert.equal(gradeWith(notPerfect,3).correct,3)
 assert.equal(planHere(profile.account,notPerfect.id),null)
 const perfect=quiz.start(profile,'demo-multiply');assert.equal(gradeWith(perfect,5).correct,5)
 assert.equal(planHere(profile.account,perfect.id),null)
 enabled=true
 assert.equal(planHere('fake-b',perfect.id),null)
 assert.deepEqual(planHere(profile.account,perfect.id),{status:'pending-review',source:'learning-perfect',week:'2026-W53',proposedPoints:1,replayed:false})
 assert.equal(planHere(profile.account,perfect.id).replayed,true)
 assert.equal(plan(profile.account,perfect.id),null)
 classId='fake-class-after'
 assert.equal(planHere(profile.account,perfect.id),null)
 const later=quiz.start(profile,'demo-history');assert.equal(gradeWith(later,5).correct,5)
 assert.equal(planHere(profile.account,later.id),null)
 const stale=quiz.start(profile,'demo-history');time=Date.parse('2027-01-03T16:01:00Z')
 assert.equal(gradeWith(stale,5).eligibleToday,false);assert.equal(planHere(profile.account,stale.id),null)
 const recycled=quiz.start(profile,'demo-multiply');assert.equal(gradeWith(recycled,5).correct,5)
 assert.equal(planHere(profile.account,recycled.id),null)
 const fresh=quiz.start(profile,'demo-global-only');assert.equal(gradeWith(fresh,5).correct,5)
 assert.equal(planHere(profile.account,fresh.id).week,'2027-W01')
 assert.deepEqual(db.prepare('SELECT week,class_id FROM qa_perfect_review ORDER BY week').all().map(x=>[x.week,x.class_id]),
  [['2026-W53','fake-class-before'],['2027-W01','fake-class-after']])
 assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('wallet','ledger','pvp_rankings')").all(),[])
 db.close()
})
