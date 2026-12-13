import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {basename,dirname,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {existsSync,lstatSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'

const [phase,file]=process.argv.slice(2)
assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
const root=realpathSync(tmpdir())
if (!phase) {
 const dir=mkdtempSync(join(root,'mojing-synthetic-binding-'))
 const nonce=randomUUID()
 writeFileSync(join(dir,'.fixture-nonce'),nonce,{flag:'wx'})
 const shared=join(dir,'synthetic-binding.sqlite')
 const env={...process.env,NODE_ENV:'development',MOJING_STUDY_BIND_QA:'1',MOJING_STUDY_BIND_NONCE:nonce}
 for(const step of ['seed','resume']){
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),step,shared],{env,encoding:'utf8',timeout:20000,windowsHide:true})
  assert.equal(child.status,0,child.stderr)
  assert.match(child.stdout,new RegExp('PASS binding '+step))
  console.log(child.stdout.trim())
 }
} else {
 assert(['seed','resume'].includes(phase))
 assert.equal(process.env.NODE_ENV,'development')
 assert.equal(process.env.MOJING_STUDY_BIND_QA,'1')
 assert(file && resolve(file)===file && basename(file)==='synthetic-binding.sqlite')
 const dir=realpathSync(dirname(file))
 assert.equal(dir.toLowerCase(),dirname(file).toLowerCase())
 assert.equal(dirname(dir).toLowerCase(),root.toLowerCase())
 assert.match(basename(dir),/^mojing-synthetic-binding-/)
 const marker=join(dir,'.fixture-nonce'), nonce=process.env.MOJING_STUDY_BIND_NONCE
 assert.match(nonce??'',/^[a-f0-9-]{36}$/)
 assert(lstatSync(marker).isFile()&&!lstatSync(marker).isSymbolicLink())
 assert.equal(readFileSync(marker,'utf8'),nonce)
 assert.equal(existsSync(file),phase==='resume')
 if (phase==='resume'){
  const info=lstatSync(file)
  assert(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1)
 }
 const db=new DatabaseSync(file)
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;')
 const clock=()=>Date.parse('2026-12-13T12:00:00Z')
 const unit='demo-multiply',grade='G7',version='v1'
 const teacherState=`
 CREATE TABLE IF NOT EXISTS qa_bind_students(account TEXT PRIMARY KEY,classId TEXT NOT NULL,grade TEXT NOT NULL,enabled INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS qa_bind_openings(classId TEXT PRIMARY KEY,openingId INTEGER NOT NULL,grade TEXT NOT NULL,
  unit TEXT NOT NULL,version TEXT NOT NULL,digest TEXT NOT NULL,opened INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS qa_bind_checkpoint(account TEXT PRIMARY KEY,attemptId TEXT NOT NULL,seedPid INTEGER NOT NULL) STRICT;
 `
 db.exec(teacherState)
 const input=account=>({account,grade,allowedUnits:[unit]})
 const seats=['qa-valid','qa-closed','qa-transfer','qa-reopen','qa-legacy','qa-rollback','qa-other']
 try {
  if(phase==='seed'){
   const vanilla=createVersionedStudyFixture({database:db,clock})
   const draft=vanilla.stageDraft({synthetic:true,groups:[{grade,unit,unitVersion:version,questions:
    Array.from({length:12},(_,i)=>({questionId:'qa-bind-'+i,version,type:'short',stem:(i+10)+' × 5 = ?',answers:[String((i+10)*5)]}))
   }]})
   assert.equal(draft.ok,true)
   assert(vanilla.simulateApproval({grade,unit,version,digest:draft.digest,expectedCurrent:null,checked:true}).ok)
   const s=db.prepare('INSERT INTO qa_bind_students VALUES(?,?,?,1)')
   const c=db.prepare('INSERT INTO qa_bind_openings VALUES(?,?,?,?,?,?,1)')
   for(let i=0;i<seats.length;i++) {
    const id='class-'+seats[i]
    s.run(seats[i],id,grade);c.run(id,10+i,grade,unit,version,draft.digest)
   }
   const l=vanilla.start(input('qa-legacy'),unit)
   assert(l.ok && l.ordinal===1)
   db.prepare('INSERT INTO qa_bind_checkpoint VALUES(?,?,?)').run('qa-legacy',l.id,process.pid)
   assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='attempt_authorizations'").get(),undefined)
   vanilla.close()
  }
  const current=db.prepare(`
    SELECT o.classId,o.openingId,o.grade,o.unit,o.version,o.digest FROM qa_bind_students s
     JOIN qa_bind_openings o ON s.classId=o.classId AND s.grade=o.grade
     JOIN approvals a ON a.grade=o.grade AND a.unit=o.unit AND a.version=o.version AND a.digest=o.digest
     WHERE s.account=? AND s.enabled=1 AND o.opened=1 AND o.unit=?`)
  const trusted=(account,unit)=>current.get(account,unit)
  const quiz=createVersionedStudyFixture({database:db,clock,readStudyOpening:(connection,account,unit)=>{
   assert.equal(connection,db);assert.equal(connection.isTransaction,true);return trusted(account,unit)
  }})
  const request=account=>{
   const opening=trusted(account,unit)
   return opening ? quiz.startApproved(input(account),opening) : {ok:false,code:'CLASS_NOT_OPEN'}
  }
  const counts=(account)=>[
   db.prepare('SELECT count(*) n FROM attempts WHERE account=?').get(account).n,
   db.prepare('SELECT count(*) n FROM attempt_authorizations WHERE account=?').get(account).n
  ]
  const changed=()=>db.prepare('SELECT total_changes() n').get().n
  const check=db.prepare('SELECT * FROM qa_bind_checkpoint WHERE account=?')
  const mark=db.prepare('INSERT INTO qa_bind_checkpoint VALUES(?,?,?)')
  const deny=(account,code)=>{
   const n=changed(), state=counts(account)
   assert.deepEqual(request(account),{ok:false,code})
   assert.deepEqual(counts(account),state)
   assert.equal(changed(),n)
  }
  if(phase==='seed'){
   for(const account of seats.slice(0,4)){
    const result=request(account)
    assert(result.ok && result.ordinal===1 && !result.resumed)
    assert.deepEqual(counts(account),[1,1])
    mark.run(account,result.id,process.pid)
   }
   assert.deepEqual(counts('qa-legacy'),[1,0])
   db.exec(`CREATE TEMP TRIGGER qa_bind_fail_guard BEFORE INSERT ON attempt_authorizations
     WHEN NEW.account='qa-rollback' BEGIN SELECT RAISE(ABORT,'fixture rollback injection'); END`)
   assert.throws(()=>request('qa-rollback'),/fixture rollback injection/)
   assert.deepEqual(counts('qa-rollback'),[0,0])
   db.exec('DROP TRIGGER qa_bind_fail_guard')
   db.prepare("UPDATE qa_bind_openings SET opened=0 WHERE classId='class-qa-closed'").run()
   db.prepare("UPDATE qa_bind_students SET classId='class-qa-other' WHERE account='qa-transfer'").run()
   db.prepare("UPDATE qa_bind_openings SET openingId=100 WHERE classId='class-qa-reopen'").run()
  }else{
   for(const account of ['qa-valid','qa-closed','qa-transfer','qa-reopen','qa-legacy'])
    assert.notEqual(check.get(account).seedPid,process.pid)
   const before=changed(), old=check.get('qa-valid'), valid=request('qa-valid')
   assert.equal(valid.id,old.attemptId);assert.equal(valid.ordinal,1);assert.equal(valid.resumed,true)
   assert.equal(valid.questions.length,5)
   assert.doesNotMatch(JSON.stringify(valid),/accepted|answerKey|explanation|digest/)
   assert.deepEqual(counts('qa-valid'),[1,1]);assert.equal(changed(),before)
   deny('qa-closed','CLASS_NOT_OPEN')
   deny('qa-transfer','ATTEMPT_GRANT_CHANGED')
   deny('qa-reopen','ATTEMPT_GRANT_CHANGED')
   deny('qa-legacy','ATTEMPT_BINDING_REQUIRED')
   assert.deepEqual(counts('qa-legacy'),[1,0])
   assert.deepEqual(counts('qa-rollback'),[0,0])
   const recovery=request('qa-rollback')
   assert(recovery.ok && recovery.ordinal===1 && !recovery.resumed)
   assert.deepEqual(counts('qa-rollback'),[1,1])
   // A server request fenced to an obsolete opening is rechecked inside the scorer transaction.
   const currentGrant=trusted('qa-valid',unit), beforeStale=changed()
   assert.deepEqual(quiz.startApproved(input('qa-valid'),{...currentGrant,openingId:currentGrant.openingId+500}),
    {ok:false,code:'ATTEMPT_GRANT_CHANGED'})
   assert.equal(changed(),beforeStale)
  }
  assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name IN ('wallet','ledger','users','game_points_records')").get().n,0)
  quiz.close()
  console.log('PASS binding '+phase)
 }finally{db.close()}
}
