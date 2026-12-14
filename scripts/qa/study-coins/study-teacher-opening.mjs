import express from 'express';
import { authMiddleware } from '../../../server/middleware/auth.js';
import { db } from '../../../server/db.js';
import { previewPath } from './study-signed-preview.mjs';

// Reuses the reviewed explicit teacher/class/revocation predicate, not the awards capability.
export const signedTeacherClassStatusPath=previewPath+'/teacher-my-class-status';

export function mountStudyTeacherOpening(app, { env, quiz, readOnly = false, pilot = null, perfectTotals = null }) {
  if (process.platform !== 'win32' || env.NODE_ENV !== 'development' ||
      env.MOJING_STUDY_SESSION_QA !== '1' || env.MOJING_STUDY_TEACHER_QA !== '1' ||
      env.PET_GARDEN_DB !== ':memory:' ||
      db.prepare('PRAGMA database_list').all().some(entry => entry.file)) return null;
  const perfect=pilot?.scope==='study.class-perfect.read';
  if((perfect&&(!readOnly||env.MOJING_STUDY_PERFECT_TEACHER_QA!=='1'||typeof perfectTotals!=='function'))||
     (!perfect&&perfectTotals!==null))return null;
  const generations=perfect?'qa_study_perfect_read_generations':'qa_study_pilot_generations';
  db.exec(`
    CREATE TABLE IF NOT EXISTS qa_study_teacher_grants (
      teacher_id TEXT NOT NULL, class_id TEXT NOT NULL, grade TEXT NOT NULL, revoked_at INTEGER,
      PRIMARY KEY(teacher_id,class_id));
    CREATE TABLE IF NOT EXISTS qa_study_openings (
      class_id TEXT PRIMARY KEY, grade TEXT NOT NULL, unit TEXT NOT NULL,
      version TEXT NOT NULL, digest TEXT NOT NULL, opening_id INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS qa_study_opening_audit (
      id INTEGER PRIMARY KEY, actor_id TEXT NOT NULL, class_id TEXT NOT NULL,
      grade TEXT NOT NULL, unit TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('open','close')), happened_at INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS qa_study_audit_no_edit BEFORE UPDATE ON qa_study_opening_audit
      BEGIN SELECT RAISE(ABORT,'study opening audit is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS qa_study_audit_no_delete BEFORE DELETE ON qa_study_opening_audit
      BEGIN SELECT RAISE(ABORT,'study opening audit is append-only'); END;
  `);
  const delegatedClasses = `
      FROM qa_study_teacher_grants g
      JOIN classes c ON c.id=g.class_id JOIN users u ON u.id=g.teacher_id
     WHERE g.teacher_id=? AND g.revoked_at IS NULL
       AND u.role='teacher' AND COALESCE(u.is_guest,0)=0`;
  const grant = db.prepare(`SELECT g.grade ${delegatedClasses} AND g.class_id=?`);
  const get = db.prepare('SELECT grade,unit,version,digest,opening_id AS openingId FROM qa_study_openings WHERE class_id=?');
  const requireSigned = (req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    if (!/^Bearer \S+$/.test(req.get('authorization')||'')||req.get('authorization')==='Bearer guest')
      return res.status(401).json({ok:false,code:'SESSION_REQUIRED'});
    return authMiddleware(req,res,next);
  };
  if (pilot && !readOnly) return null;
  if (readOnly) {
    const list = db.prepare(`SELECT g.class_id AS classId,g.grade,c.name AS label ${delegatedClasses} ORDER BY c.name,g.class_id`);
    let pilotGrant;
    if (pilot) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS ${generations} (
          teacher_id TEXT NOT NULL, class_id TEXT NOT NULL, generation INTEGER NOT NULL
            CHECK (generation > 0 AND generation <= 9007199254740991),
          active INTEGER NOT NULL CHECK(active IN (0,1)), PRIMARY KEY(teacher_id,class_id)
        ) STRICT;
      `);
      // Only the synthetic service calls this; there is no HTTP grant or issuance path.
      const transition = db.prepare(`
        INSERT INTO ${generations} VALUES (?,?,1,?)
        ON CONFLICT(teacher_id,class_id) DO UPDATE SET generation=generation+1,active=excluded.active
        RETURNING generation
      `);
      pilotGrant = db.transaction((teacherId,classId,active) => {
        const exists=db.prepare(`SELECT 1 FROM qa_study_teacher_grants WHERE teacher_id=? AND class_id=?`).get(teacherId,classId);
        if (!exists) throw Error('QA assignment required');
        const {generation}=transition.get(teacherId,classId,active?1:0);
        return active ? pilot.issue(teacherId,classId,generation) : undefined;
      });

    }
    // Pilot is a local QA-only single-class capability; live roster/class is checked at every read.
    const limited = pilot && db.prepare(`SELECT g.class_id AS classId,g.grade,c.name AS label ${delegatedClasses}
      AND g.class_id=? AND u.class_id_ref=g.class_id AND EXISTS (
        SELECT 1 FROM ${generations} p WHERE p.teacher_id=g.teacher_id AND p.class_id=g.class_id
         AND p.active=1 AND p.generation=?)`);
    const requireReader = pilot ? (req,res,next)=>{
      res.set('Cache-Control','private, no-store');
      const credential=pilot.parse(req.get('authorization'));
      if (!credential) return res.status(401).json({ok:false,code:'SESSION_REQUIRED'});
      if (!Number.isSafeInteger(credential.generation)||credential.generation<1)
        return res.status(401).json({ok:false,code:'SESSION_REQUIRED'});
      req.studyPilot=credential;
      next();
    } : requireSigned;
    const reader = express.Router();
    const signedOwn=env.MOJING_STUDY_SIGNED_TEACHER_QA==='1' && !perfect && db.prepare(`
      SELECT g.class_id AS classId,g.grade,c.name AS label ${delegatedClasses} AND u.class_id_ref=g.class_id`);
    const readClasses=(req,res)=>{
      if (Object.keys(req.query).length || req.get('content-length') || req.get('transfer-encoding'))
        return res.status(400).json({ok:false,code:'INVALID_INPUT'});
      const allowed=req.signedOwnTeacher ? signedOwn.all(req.userId) : pilot ? limited.all(req.studyPilot.sub,req.studyPilot.grant,req.studyPilot.generation) : list.all(req.userId);
      if (!allowed.length) return res.status(403).json({ok:false,code:'CLASS_STATUS_UNAVAILABLE'});
      if(perfect){
        const {label,classId}=allowed[0], {week,pendingCount,proposedPoints}=perfectTotals(classId);
        return res.json({ok:true,label,week,pendingCount,proposedPoints,rewardsEnabled:false});
      }
      const classes=allowed.map(({classId,grade,label})=>{
        const current=get.get(classId);
        return current?.grade===grade && quiz.hasApproval(current)
          ? {label,grade,state:'open',unit:current.unit,version:current.version}
          : {label,grade,state:'closed'};
      });
      return res.json({ok:true,classes});
    };
    reader.get('/',requireReader,readClasses);
    if(signedOwn)app.get(signedTeacherClassStatusPath,requireSigned,(req,res)=>{
      req.signedOwnTeacher=true;
      return readClasses(req,res);
    });
    app.use(previewPath+(perfect?'/teacher-perfect-review':'/teacher-class-status'),reader);
    return pilot ? { renew:(teacherId,classId)=>pilotGrant(teacherId,classId,true),
      revoke:(teacherId,classId)=>pilotGrant(teacherId,classId,false) } : true; // no write routes are mounted
  }
  const latestRevision = db.prepare('SELECT id FROM qa_study_opening_audit WHERE class_id=? ORDER BY id DESC LIMIT 1');
  const add = db.prepare('INSERT INTO qa_study_openings VALUES (?,?,?,?,?,?)');
  const drop = db.prepare('DELETE FROM qa_study_openings WHERE class_id=?');
  const audit = db.prepare(`INSERT INTO qa_study_opening_audit(actor_id,class_id,grade,unit,version,digest,action,happened_at)
                           VALUES (?,?,?,?,?,?,?,?)`);
  const decide = db.transaction((actor, {classId,unit,version,digest,opened,expectedRevision}) => {
    const delegation=grant.get(actor,classId);
    if (!delegation) return [403,'CLASS_DELEGATION_REQUIRED'];
    const {grade}=delegation;
    // Closed states still have a revision, so an old explicit intent cannot reopen or close them.
    const revision=latestRevision.get(classId)?.id ?? 0;
    if(expectedRevision!==revision) return [409,{ok:false,code:'STALE_OPENING',revision}];
    if (!quiz.hasApproval({grade,unit,version,digest})) return [403,'APPROVED_VERSION_REQUIRED'];
    const now=get.get(classId);
    const exact=now && ['grade','unit','version','digest'].every(k=>now[k]===({grade,unit,version,digest})[k]);
    if (now && !exact) return [409,'OPENING_CONFLICT'];
    if (Boolean(now)===opened) return [200,{ok:true,opened,replayed:true,revision}];
    const event=audit.run(actor,classId,grade,unit,version,digest,opened?'open':'close',Date.now());
    if (opened) add.run(classId,grade,unit,version,digest,event.lastInsertRowid);
    else drop.run(classId);
    return [200,{ok:true,opened,replayed:false,revision:Number(event.lastInsertRowid)}];
  });
  const router=express.Router();
  router.use(requireSigned);
  router.use(express.json({limit:'4kb'}));
  router.post('/',(req,res)=>{
    const b=req.body, fields=['classId','unit','version','digest','opened','expectedRevision'];
    if (!b||Array.isArray(b)||Object.keys(b).length!==fields.length||!fields.every(k=>Object.hasOwn(b,k))||
        typeof b.opened!=='boolean'||!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||!['classId','unit','version'].every(k=>typeof b[k]==='string' && /^[\w-]{1,100}$/.test(b[k]))||
        typeof b.digest!=='string'||!/^[a-f\d]{64}$/.test(b.digest))
      return res.status(400).json({ok:false,code:'INVALID_INPUT'});
    const [status,result]=decide(req.userId,b);
    return res.status(status).json(typeof result==='string'?{ok:false,code:result}:result);
  });
  router.use((error,_req,res,_next)=>res.status(error.type==='entity.too.large'?413:400).json({ok:false,code:'INVALID_INPUT'}));
  app.use(previewPath+'/teacher-opening',router);
  return { get:classId=>get.get(classId) };
}
