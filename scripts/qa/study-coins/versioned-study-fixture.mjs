import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import lintModule from './study-bank-lint.cjs'
import {createStudyQuizFixture} from './study-quiz-fixture.mjs'

const {lintImport}=lintModule;
const deny=code=>({ok:false,code,published:false,grants:false});
const safe=fields=>({ok:true,published:false,grants:false,...fields});
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
  ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const deepFreeze=value=>{
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const x of Object.values(value))deepFreeze(x);Object.freeze(value);}
 return value;
};
const revisionNum=v=>typeof v==='string'&&/^v[1-9]\d{0,4}$/.test(v)?Number(v.slice(1)):null;
const normalize=({grade,unit,unitVersion,questions})=>({grade,unit,unitVersion,questions});
const parseJSON=s=>deepFreeze(JSON.parse(s));

export function createVersionedStudyFixture({clock,minimumVariants=5,database,readStudyOpening}={}){
 const db=database??new DatabaseSync(':memory:');db.exec(`
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS revisions(grade TEXT NOT NULL,unit TEXT NOT NULL,version TEXT NOT NULL,digest TEXT NOT NULL,content TEXT NOT NULL,
    PRIMARY KEY(grade,unit,version),UNIQUE(grade,unit,version,digest)) STRICT;
  CREATE TABLE IF NOT EXISTS approvals(grade TEXT NOT NULL,unit TEXT NOT NULL,version TEXT NOT NULL,digest TEXT NOT NULL,
    PRIMARY KEY(grade,unit,version),UNIQUE(grade,unit,version,digest),
    FOREIGN KEY(grade,unit,version,digest) REFERENCES revisions(grade,unit,version,digest)) STRICT;
  CREATE TABLE IF NOT EXISTS active(grade TEXT NOT NULL,unit TEXT NOT NULL,version TEXT NOT NULL,digest TEXT NOT NULL,
    PRIMARY KEY(grade,unit),FOREIGN KEY(grade,unit,version,digest) REFERENCES approvals(grade,unit,version,digest)) STRICT;
  CREATE TRIGGER IF NOT EXISTS no_revision_update BEFORE UPDATE ON revisions BEGIN SELECT RAISE(ABORT,'Fixture revision immutable');END;
  CREATE TRIGGER IF NOT EXISTS no_revision_delete BEFORE DELETE ON revisions BEGIN SELECT RAISE(ABORT,'Fixture revision immutable');END;
  CREATE TRIGGER IF NOT EXISTS no_approval_update BEFORE UPDATE ON approvals BEGIN SELECT RAISE(ABORT,'Fixture approval immutable');END;
  CREATE TRIGGER IF NOT EXISTS no_approval_delete BEFORE DELETE ON approvals BEGIN SELECT RAISE(ABORT,'Fixture approval immutable');END;
 `);
 const bank=Object.create(null), keyByUnit=new Map();
 const quiz=createStudyQuizFixture({bank,clock,database,readStudyOpening});
 const identity=({grade,unit,version})=>typeof grade==='string'&&typeof unit==='string'&&revisionNum(version)!==null;
 const withLock=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}
  catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}};
 const active=(grade,unit)=>db.prepare('SELECT version,digest FROM active WHERE grade=? AND unit=?').get(grade,unit)??null;
 function revision(grade,unit,version){
   const r=db.prepare('SELECT digest,content FROM revisions WHERE grade=? AND unit=? AND version=?').get(grade,unit,version);
   return r?safe({digest:r.digest,group:parseJSON(r.content)}):null;
 }
 function stageDraft(envelope){
   const verdict=lintImport(envelope,{minimumVariants});
   if(!verdict.draftReady)return {...deny('DRAFT_LINT_FAILED'),issues:verdict.issues};
   if(envelope.groups.length!==1)return deny('ONE_UNIT_PER_FIXTURE_DRAFT');
   const g=normalize(envelope.groups[0]),version=g.unitVersion;
   const content=JSON.stringify(canonical(g)),digest=createHash('sha256').update(content).digest('hex');
   return withLock(()=>{
    const old=db.prepare('SELECT digest FROM revisions WHERE grade=? AND unit=? AND version=?').get(g.grade,g.unit,version);
    if(old&&old.digest!==digest)return deny('REVISION_IMMUTABLE');
    if(!old)db.prepare('INSERT INTO revisions VALUES (?,?,?,?,?)').run(g.grade,g.unit,version,digest,content);
    return safe({stage:'draft',grade:g.grade,unit:g.unit,version,digest,replayed:!!old});
   });
 }
 function simulateApproval(request){
   if(!request||request.checked!==true||!identity(request)||
       !Object.hasOwn(request,'expectedCurrent')||typeof request.digest!=='string'||
       !/^[a-f\d]{64}$/.test(request.digest)||![null,'string'].includes(request.expectedCurrent===null?null:typeof request.expectedCurrent)){
      return deny('EXPLICIT_APPROVAL_REQUIRED');
   }
   const {grade,unit,version,digest,expectedCurrent}=request;
   return withLock(()=>{
    const next=revision(grade,unit,version);
    if(!next||next.digest!==digest)return deny('DRAFT_DIGEST_MISMATCH');
    const prev=active(grade,unit);
    if(prev?.version===version&&prev.digest===digest)return safe({stage:'simulated-approved',version,digest,replayed:true});
    if((prev?.version??null)!==expectedCurrent)return deny('STALE_ACTIVE_VERSION');
    if(prev&&revisionNum(version)<=revisionNum(prev.version))return deny('VERSION_MUST_MOVE_FORWARD');
    db.prepare('INSERT INTO approvals VALUES (?,?,?,?)').run(grade,unit,version,digest);
    db.prepare('INSERT INTO active VALUES (?,?,?,?) ON CONFLICT(grade,unit) DO UPDATE SET version=excluded.version,digest=excluded.digest')
      .run(grade,unit,version,digest);
    return safe({stage:'simulated-approved',version,digest,replayed:false});
   });
 }
 function startAt(profile,unit,ptr){
   if(!profile?.allowedUnits?.includes(unit))return deny('UNIT_NOT_AVAILABLE');
   if(!ptr)return deny('NO_APPROVED_UNIT');
   const key=profile.grade+':'+unit+':'+ptr.digest;
   if(keyByUnit.get(unit)!==key){
    const {group}=revision(profile.grade,unit,ptr.version);
    bank[unit]=deepFreeze(group.questions.map(q=>({
     id:q.questionId, version:q.version, prompt:q.stem, accepted:q.answers,
     ...(q.options?{choices:q.options}:{}),explanation:'已从服务器冻结的 '+q.version+' 版虚构题判分。'
    })));
    keyByUnit.set(unit,key);
   }
   // Existing open attempts still use their stored snapshot, even when the catalog has moved on.
   return quiz.start(profile,unit,ptr);
 }
 function hasApproval({grade,unit,version,digest}){
   return Boolean(db.prepare('SELECT 1 FROM approvals WHERE grade=? AND unit=? AND version=? AND digest=?').get(grade,unit,version,digest));
 }
 function start(profile,unit){return startAt(profile,unit,profile && active(profile.grade,unit));}
 function startApproved(profile,opening){
   const {grade,unit,version,digest}=opening;
   if(profile?.grade!==grade || !hasApproval({grade,unit,version,digest})) return deny('NO_APPROVED_UNIT');
   return startAt(profile,unit,opening);
 }
 function settlement(account,attemptId){return quiz.settlement(account,attemptId);}
 function submit(profile,attemptId,answers){return quiz.submit(profile,attemptId,answers);}
 function diagnostics(){return {
   revisions:db.prepare('SELECT count(*) AS n FROM revisions').get().n, approvals:db.prepare('SELECT count(*) AS n FROM approvals').get().n,
   active:db.prepare('SELECT count(*) AS n FROM active').get().n
 };}
 return {stageDraft,simulateApproval,hasApproval,startApproved,start,submit,abandon:quiz.abandon,abandonment:quiz.abandonment,settlement,revision,diagnostics,close:()=>{quiz.close();if(!database)db.close();}};
}
