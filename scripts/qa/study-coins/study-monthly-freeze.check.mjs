import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createStudyQuizFixture} from './study-quiz-fixture.mjs'
import {createMonthlyStudyPreview} from './study-monthly-freeze.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',MOJING_STUDY_MONTHLY_QA:'1'})
const path=join(mkdtempSync(join(realpathSync(tmpdir()),'mojing-synthetic-monthly-')),'synthetic-monthly.sqlite')
let db=new DatabaseSync(path), now
const clock=()=>now
const bank={current:Array.from({length:50},(_,i)=>({id:'qa-'+i,version:'v1',prompt:(i+3)+' × 2 = ?',accepted:[String((i+3)*2)]}))}
const q=createStudyQuizFixture({bank,clock,database:db})
let preview=createMonthlyStudyPreview({database:db,clock})
const cohort=db.prepare('INSERT INTO qa_monthly_cohorts VALUES (?,?,?,?)')
const profiles=new Map()
const enroll=(month,number,g)=>{
 const account='qa-private-account-'+number, label='Demo-'+String(number).padStart(2,'0')
 cohort.run(month,account,label,'Demo-'+g)
 profiles.set(number,{account,allowedUnits:['current']})
}
const date=(month,day)=>month+'-'+String(day).padStart(2,'0')
const at=(day,h='04:00:00')=>Date.parse(day+'T'+h+'Z')
const open=(n,day,time)=>{
 now=at(day,time)
 const p=profiles.get(n), group=q.start(p,'current')
 assert(group.ok);return group
}
const grade=(n,group,correct=4)=>{
 const answers=Object.fromEntries(group.questions.map(({id},i)=>[id,i<correct?bank.current.find(x=>x.id===id).accepted[0]:'wrong']))
 const snapshot=q.submit(profiles.get(n),group.id,answers)
 assert(snapshot.ok&&snapshot.snapshotVerified&&snapshot.correct===correct)
 return snapshot
}
function practice(n,month,days,correct=4){
 for(let i=1;i<=days;i++)grade(n,open(n,date(month,i)),correct)
}
const total=()=>db.prepare('SELECT total_changes() n').get().n
enroll('2026-11',19,'G7');practice(19,'2026-11',3)
for(const [offset,days] of [14,13,12,11,10,9,8,7,6,3,3,3,2].entries()){
 const id=offset+1;enroll('2026-12',id,'G7');practice(id,'2026-12',days)
}
enroll('2026-12',14,'G6');practice(14,'2026-12',3,3)
enroll('2026-12',15,'G6');practice(15,'2026-12',2)
const overnight=open(15,'2026-12-31','15:59:30')
now=at('2026-12-31','16:00:30')
assert.equal(grade(15,overnight).eligibleToday,false)
enroll('2026-12',16,'G6');practice(16,'2026-12',2)
open(16,'2026-12-03') // unfinished, no result and no day credit
const aborted=open(16,'2026-12-04')
assert(q.abandon(profiles.get(16),aborted.id).ok)
profiles.set(20,{account:'qa-unknown-no-grade',allowedUnits:['current']});practice(20,'2026-12',7)
enroll('2027-01',14,'G6');practice(14,'2027-01',3,5)
enroll('2027-01',18,'G7');practice(18,'2027-01',3,3)

now=at('2026-12-31','15:59:59')
const nov=preview.freezePrevious()
assert.equal(nov.month,'2026-11')
assert.deepEqual(nov.grades[0].rows,[{label:'Demo-19',rank:1,amount:3}])
now=at('2026-12-31','16:00:00')
const beforeFreeze=total()
assert.equal(preview.viewPrevious(),null);assert.equal(total(),beforeFreeze)
const december=preview.freezePrevious()
assert.equal(total(),beforeFreeze+1)
assert.equal(december.month,'2026-12');assert.equal(december.canGrant,false)
assert.match(december.digest,/^[a-f\d]{64}$/)
const g6=december.grades.find(g=>g.grade==='G6'),g7=december.grades.find(g=>g.grade==='G7')
assert.deepEqual(g6.rows,[{label:'Demo-14',rank:1,amount:3}])
assert(g7.cutoffTieBudgetReview)
assert.deepEqual(g7.rows.slice(-3).map(x=>[x.rank,x.amount]),[[10,1],[10,1],[10,1]])
assert.equal(g7.rows.length,12)
assert.doesNotMatch(JSON.stringify(december),/qa-private|questions|reward_id|answer|correct|Demo-19/)
// The only read model contains public demo labels and ranks, not any roster/class or attempt metadata.
for(const g of december.grades){
 assert.deepEqual(Object.keys(g).sort(),['budget','cutoffTieBudgetReview','grade','rows']);
 for(const row of g.rows){
  assert.deepEqual(Object.keys(row).sort(),['amount','label','rank']);
  assert.match(row.label,/^Demo-\d{2}$/);
 }
}

assert.throws(()=>preview.freezePrevious({month:'2026-11',rows:[]}),/no input/)
assert.throws(()=>preview.viewPrevious({rank:1,points:999}),/no input/)
assert.throws(()=>db.exec("UPDATE qa_monthly_previews SET digest='modified' WHERE month='2026-12'"),/immutable/)
assert.throws(()=>db.exec("DELETE FROM qa_monthly_previews WHERE month='2026-12'"),/immutable/)

// This synthetic late-arriving genuine score would change a rebuild; a freeze is not a rebuild.
grade(16,open(16,'2026-12-20'),5)
now=at('2027-01-02')
const afterLate=total()
assert.deepEqual(preview.freezePrevious(),december)
assert.equal(total(),afterLate)
db.close()
// A new Windows process must recover exactly the frozen record without rebuilding it.
const child=spawnSync(process.execPath,['--input-type=module','--eval',`
 import {DatabaseSync} from 'node:sqlite';
 import {createMonthlyStudyPreview} from ${JSON.stringify(new URL('./study-monthly-freeze.mjs',import.meta.url).href)};
 const db=new DatabaseSync(process.argv[1]);
 const preview=createMonthlyStudyPreview({database:db,clock:()=>Date.parse('2027-01-02T04:00:00Z')});
 const frozen=preview.freezePrevious();
 const writes=db.prepare('SELECT total_changes() n').get().n;
 process.stdout.write(JSON.stringify({frozen,writes}));
 db.close();
`,path],{encoding:'utf8',timeout:10000,windowsHide:true});
assert.equal(child.status,0,child.error?.message||'monthly restart failed');
assert.deepEqual(JSON.parse(child.stdout),{frozen:december,writes:0});

db=new DatabaseSync(path)
preview=createMonthlyStudyPreview({database:db,clock})
assert.deepEqual(preview.freezePrevious(),december)
assert.equal(total(),0)
if(process.argv.includes('--edge-preview')){
 const { verifyTeacherFrozenEdge }=await import('./teacher-frozen-edge.mjs')
 await verifyTeacherFrozenEdge(preview.viewPrevious(),path)
}

// Read-only loopback surface in the fixture only. No client input and no job/award mount.
const srv=createServer((req,res)=>{
 if(req.method!=='GET'||req.url!=='/preview'||req.headers['content-length']||req.headers['transfer-encoding']){
  res.statusCode=404;return res.end()
 }
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store')
 res.end(JSON.stringify(preview.viewPrevious()))
})
srv.listen(0,'127.0.0.1')
try{
 await once(srv,'listening')
 const origin='http://127.0.0.1:'+srv.address().port
 const read=await fetch(origin+'/preview')
 assert.equal(read.status,200);assert.deepEqual(await read.json(),december)
 assert.equal((await fetch(origin+'/preview?month=2026-11&rank=1&score=100')).status,404)
 assert.equal((await fetch(origin+'/preview',{method:'POST',body:JSON.stringify({rows:[{rank:1,score:100,amount:100}]})})).status,404)
 assert.equal((await fetch(origin+'/grant',{method:'POST',body:'{}'})).status,404)
 assert.equal(total(),0)
}finally{await new Promise(done=>srv.close(done))}
now=at('2027-01-31','15:59:59')
assert.deepEqual(preview.viewPrevious(),december)
now=at('2027-01-31','16:00:00')
assert.equal(preview.viewPrevious(),null)
const january=preview.freezePrevious()
assert.equal(january.month,'2027-01');assert.notEqual(january.digest,december.digest)
assert.deepEqual(january.grades.map(x=>[x.grade,x.rows[0].label]),[['G6','Demo-14'],['G7','Demo-18']])
assert.equal(db.prepare('SELECT count(*) n FROM qa_monthly_previews').get().n,3)
assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name IN ('wallet','ledger','pvp_rankings','game_points_records')").get().n,0)
db.close()
console.log('PASS monthly Windows scorer-backed freeze: exact Shanghai previous month, grade/cutoff ties, immutable digest after reopen, no browser inputs/award')
