import assert from 'node:assert/strict'
import {readFileSync,realpathSync,lstatSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,join,resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'
const [phase,file]=process.argv.slice(2);
if(process.platform!=='win32'||process.env.NODE_ENV==='production'||process.env.MOJING_STUDY_DEMO!=='1'||
   process.env.MOJING_STUDY_VERSION_DEMO!=='1'||process.env.MOJING_SYNTHETIC_DB_RESTART!=='1') {
 throw Error('Dedicated Windows synthetic restart fixture is disabled');
}
if(!['seed','resume'].includes(phase)||!file||resolve(file)!==file||basename(file)!=='synthetic-restart.sqlite')throw Error('Dedicated SQLite fixture path required');
const dir=realpathSync(dirname(file)),base=realpathSync(tmpdir());
if(dirname(file).toLowerCase()!==dir.toLowerCase())throw Error("Refuse junction for a synthetic fixture");
if(dirname(dir).toLowerCase()!==base.toLowerCase()||!/^mojing-synthetic-version-restart-/.test(basename(dir)))throw Error('Path outside dedicated TEMP fixture');
const marker=join(dir,'.fixture-nonce'),workerNonce=process.env.MOJING_SYNTHETIC_FIXTURE_NONCE;
if(!/^[a-f0-9-]{36}$/.test(workerNonce??'')||lstatSync(marker).isSymbolicLink()||readFileSync(marker,'utf8')!==workerNonce)throw Error('Fixture marker mismatch');
if(existsSync(file)){const details=lstatSync(file);if(details.isSymbolicLink()||!details.isFile()||details.nlink!==1||phase==='seed')throw Error('Unexpected existing target');}
else if(phase==='resume')throw Error('Fixture missing on resume');
const db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;');
db.exec(`
CREATE TABLE IF NOT EXISTS fixture_clock (singleton INTEGER PRIMARY KEY CHECK(singleton=1), ms INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS fixture_checkpoint (id TEXT PRIMARY KEY, attemptA TEXT NOT NULL, attemptC TEXT NOT NULL, startDay TEXT NOT NULL, v1Digest TEXT NOT NULL, v2Digest TEXT NOT NULL, seedPid INTEGER NOT NULL) STRICT;
CREATE TRIGGER IF NOT EXISTS fixture_clock_no_rollback BEFORE UPDATE OF ms ON fixture_clock
WHEN NEW.ms < OLD.ms BEGIN SELECT RAISE(ABORT,'Synthetic clock cannot regress'); END;
`);
const timestamp=Date.parse('2026-12-13T15:50:00Z');
if(phase==='seed')db.prepare('INSERT INTO fixture_clock(singleton,ms) VALUES (1,?)').run(timestamp);
const clock=()=>db.prepare('SELECT ms FROM fixture_clock WHERE singleton=1').get().ms;
const localDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(clock()));
const fixture=createVersionedStudyFixture({clock,database:db});
const allowedUnit='demo-multiply', grade='G7';
const denied={ok:false,code:'FIXTURE_ROLE_REQUIRED',grants:false,published:false};
const authority=new WeakMap();
const makeActor=(role,id)=>{const object=Object.freeze({label:id});authority.set(object,Object.freeze({role,id}));return object;};
const teacher=makeActor('teacher','qa-teacher'),studentA=makeActor('student','qa-student-a'),studentB=makeActor('student','qa-student-b'),studentC=makeActor('student','qa-student-c');
const teacherOnly=(actor,fn)=>authority.get(actor)?.role==='teacher'?fn():denied;
const studentOnly=(actor,fn)=>{
 const x=authority.get(actor);return x?.role==='student'?fn({account:x.id,grade,allowedUnits:[allowedUnit]}):denied;
};
const stage=(actor,x)=>teacherOnly(actor,()=>fixture.stageDraft(x));
const approve=(actor,x)=>teacherOnly(actor,()=>fixture.simulateApproval(x));
const start=(actor)=>studentOnly(actor,profile=>fixture.start(profile,allowedUnit));
const score=(actor,id,answers)=>studentOnly(actor,profile=>fixture.submit(profile,id,answers));
const settle=(actor,id)=>studentOnly(actor,profile=>fixture.settlement(profile.account,id));
const revision=(actor,version)=>teacherOnly(actor,()=>fixture.revision(grade,allowedUnit,version));
const approved=(d,expectedCurrent,checked)=>({grade,unit:allowedUnit,version:d.version,digest:d.digest,expectedCurrent,checked});
function syntheticVersion(v,count=12){
 const factor=v==='v1'?4:5;
 return {synthetic:true,groups:[{grade,unit:allowedUnit,unitVersion:v,questions:Array.from({length:count},(_,i)=>({
   questionId:'demo-persist-'+String(i+1),version:v,stem:(i+10)+' × '+factor+' = ?',type:'short',answers:[String((i+10)*factor)]
 }))}]};
}
const answers=(g,mult)=>Object.fromEntries(g.questions.map(q=>[q.id,String(Number(q.prompt.match(/^\d+/)[0])*mult)]));
function assertSnapshot(g,v){
 assert.equal(g.ok,true);assert.equal(g.questions.length,5);assert(g.questions.every(q=>q.version===v));
 assert(!/(?:accepted|answerKey|explanation|digest)/iu.test(JSON.stringify(g)));
}
try {
 if(phase==='seed'){
  assert.equal(stage(studentA,syntheticVersion('v1')).code,denied.code);
  assert.equal(stage({role:'teacher'},syntheticVersion('v1')).code,denied.code);
  assert.equal(start(teacher).code,denied.code);
  const first=stage(teacher,syntheticVersion('v1')),next=stage(teacher,syntheticVersion('v2'));
  assert.equal(start(studentA).code,'NO_APPROVED_UNIT');
  assert.equal(approve(studentA,approved(first,null,true)).code,denied.code);
  assert.equal(approve(teacher,approved(first,null,false)).code,'EXPLICIT_APPROVAL_REQUIRED');
  assert.equal(approve(teacher,approved(first,null,true)).ok,true);
  const old=start(studentA),expire=start(studentC);assertSnapshot(old,'v1');assertSnapshot(expire,'v1');
  assert.equal(approve(teacher,approved(next,null,true)).code,'STALE_ACTIVE_VERSION');
  assert.equal(approve(teacher,approved(next,'v1',true)).ok,true);
  assert.equal(settle(teacher,old.id).code,denied.code);
  assert.equal(revision(studentA,'v1').code,denied.code);
  assert.deepEqual(fixture.diagnostics(),{revisions:2,approvals:2,active:1});
  db.prepare("INSERT INTO fixture_checkpoint VALUES('restart',?,?,?,?,?,?)").run(old.id,expire.id,localDay(),first.digest,next.digest,process.pid);
  console.log(JSON.stringify({phase,pid:process.pid,day:localDay(),retained:['v1','v2'],openGroups:2}));
 }else{
  const save=db.prepare("SELECT * FROM fixture_checkpoint WHERE id='restart'").get();
  assert(save);assert.notEqual(save.seedPid,process.pid,'must run a different local process');assert.equal(localDay(),save.startDay);
  assert.equal(clock(),timestamp);
  assert.equal(revision(teacher,'v1').digest,save.v1Digest);assert.equal(revision(teacher,'v2').digest,save.v2Digest);
  assert.throws(()=>db.prepare("UPDATE revisions SET content='{}' WHERE version='v1'").run(),/immutable/);
  assert.throws(()=>db.prepare("DELETE FROM approvals WHERE version='v1'").run(),/immutable/);
  assert.throws(()=>db.prepare("UPDATE fixture_clock SET ms=? WHERE singleton=1").run(timestamp-10),/cannot regress/);
  const old=start(studentA);assert.equal(old.id,save.attemptA);assert.equal(old.resumed,true);assertSnapshot(old,'v1');
  const now=start(studentB);assertSnapshot(now,'v2');assert.notEqual(now.id,old.id);
  assert.equal(score(studentB,old.id,answers(old,4)).code,'ATTEMPT_NOT_FOUND');
  assert.equal(settle(studentB,old.id),null);assert.equal(score(teacher,old.id,answers(old,4)).code,denied.code);
  const gradeOld=score(studentA,old.id,answers(old,4));assert.equal(gradeOld.correct,5);
  assert(gradeOld.results.every(r=>r.version==='v1'));assert.equal(gradeOld.eligibleToday,true);assert.equal(gradeOld.day,save.startDay);
  assert.deepEqual(score(studentA,old.id,answers(old,4)),{...gradeOld,replayed:true});
  assert.equal(score(studentA,old.id,answers(old,5)).code,'ATTEMPT_CLOSED');
  const newer=start(studentA);assertSnapshot(newer,'v2');assert(newer.questions.every(q=>!old.questions.some(a=>a.id===q.id)));
  assert.equal(score(studentA,newer.id,answers(newer,5)).correct,5);
  const late=start(studentC);assert.equal(late.id,save.attemptC);assertSnapshot(late,'v1');
  db.prepare('UPDATE fixture_clock SET ms=? WHERE singleton=1').run(timestamp+24*3600000);
  assert.equal(localDay(),'2026-12-14');
  const lateGrade=score(studentC,late.id,answers(late,4));
  assert.equal(lateGrade.correct,5);assert(lateGrade.results.every(q=>q.version==='v1'));assert.equal(lateGrade.eligibleToday,false);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name IN ('wallet','ledger','pvp_rankings','game_points')").get().n,0);
  console.log(JSON.stringify({phase,pid:process.pid,priorPid:save.seedPid,restoredDay:save.startDay,changedDay:localDay(),old:'v1',new:'v2',walletTables:0}));
 }
}
finally {fixture.close();db.close();}
