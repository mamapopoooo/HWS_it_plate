// Unmounted persistence kernel. Callers must supply verified session actors.
export const scope='study.class-status.read'
export const schema=`
CREATE TABLE IF NOT EXISTS school_confirmed_classes(class_id TEXT PRIMARY KEY,confirmed_by TEXT NOT NULL,confirmed_at INTEGER NOT NULL,withdrawn_at INTEGER) STRICT;
CREATE TABLE IF NOT EXISTS school_class_status_grants(teacher_id TEXT NOT NULL,class_id TEXT NOT NULL,scope TEXT NOT NULL CHECK(scope='study.class-status.read'),generation INTEGER NOT NULL CHECK(generation>0),revoked_at INTEGER,PRIMARY KEY(teacher_id,class_id,scope)) STRICT;
CREATE TABLE IF NOT EXISTS school_class_status_audit(teacher_id TEXT NOT NULL,class_id TEXT NOT NULL,scope TEXT NOT NULL CHECK(scope='study.class-status.read'),generation INTEGER NOT NULL,decision TEXT NOT NULL CHECK(decision IN ('grant','revoke')),decided_by TEXT NOT NULL,decided_at INTEGER NOT NULL,PRIMARY KEY(teacher_id,class_id,scope,generation)) STRICT;
CREATE TRIGGER IF NOT EXISTS school_class_status_audit_no_edit BEFORE UPDATE ON school_class_status_audit BEGIN SELECT RAISE(ABORT,'append-only'); END;
CREATE TRIGGER IF NOT EXISTS school_class_status_audit_no_delete BEFORE DELETE ON school_class_status_audit BEGIN SELECT RAISE(ABORT,'append-only'); END;

CREATE TRIGGER IF NOT EXISTS school_role_boundary AFTER UPDATE OF role,is_guest,id ON users WHEN OLD.role='teacher' AND COALESCE(OLD.is_guest,0)=0 AND (NEW.role IS NOT 'teacher' OR COALESCE(NEW.is_guest,0)<>0 OR NEW.id IS NOT OLD.id)
BEGIN
 INSERT INTO school_class_status_audit
 SELECT teacher_id,class_id,scope,generation+1,'revoke','system:teacher-role',unixepoch()*1000
 FROM school_class_status_grants WHERE teacher_id=OLD.id AND revoked_at IS NULL;
 UPDATE school_class_status_grants SET generation=generation+1,revoked_at=unixepoch()*1000
 WHERE teacher_id=OLD.id AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS school_actor_deleted AFTER DELETE ON users
BEGIN
 INSERT INTO school_class_status_audit
 SELECT teacher_id,class_id,scope,generation+1,'revoke','system:teacher-deleted',unixepoch()*1000
 FROM school_class_status_grants WHERE teacher_id=OLD.id AND revoked_at IS NULL;
 UPDATE school_class_status_grants SET generation=generation+1,revoked_at=unixepoch()*1000
 WHERE teacher_id=OLD.id AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS school_confirmation_withdrawn AFTER UPDATE OF withdrawn_at,class_id ON school_confirmed_classes WHEN OLD.withdrawn_at IS NULL AND (NEW.withdrawn_at IS NOT NULL OR NEW.class_id IS NOT OLD.class_id)
BEGIN
 INSERT INTO school_class_status_audit
 SELECT teacher_id,class_id,scope,generation+1,'revoke','system:class-unconfirmed',unixepoch()*1000
 FROM school_class_status_grants WHERE class_id=OLD.class_id AND revoked_at IS NULL;
 UPDATE school_class_status_grants SET generation=generation+1,revoked_at=unixepoch()*1000
 WHERE class_id=OLD.class_id AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS school_confirmation_deleted AFTER DELETE ON school_confirmed_classes
BEGIN
 INSERT INTO school_class_status_audit
 SELECT teacher_id,class_id,scope,generation+1,'revoke','system:class-unconfirmed',unixepoch()*1000
 FROM school_class_status_grants WHERE class_id=OLD.class_id AND revoked_at IS NULL;
 UPDATE school_class_status_grants SET generation=generation+1,revoked_at=unixepoch()*1000
 WHERE class_id=OLD.class_id AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS school_class_removed AFTER DELETE ON classes
BEGIN
 INSERT INTO school_class_status_audit
 SELECT teacher_id,class_id,scope,generation+1,'revoke','system:class-deleted',unixepoch()*1000
 FROM school_class_status_grants WHERE class_id=OLD.id AND revoked_at IS NULL;
 UPDATE school_class_status_grants SET generation=generation+1,revoked_at=unixepoch()*1000
 WHERE class_id=OLD.id AND revoked_at IS NULL;
 UPDATE school_confirmed_classes SET withdrawn_at=unixepoch()*1000 WHERE class_id=OLD.id AND withdrawn_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS school_class_renamed_id AFTER UPDATE OF id ON classes WHEN OLD.id IS NOT NEW.id
BEGIN
 INSERT INTO school_class_status_audit
 SELECT teacher_id,class_id,scope,generation+1,'revoke','system:class-deleted',unixepoch()*1000
 FROM school_class_status_grants WHERE class_id=OLD.id AND revoked_at IS NULL;
 UPDATE school_class_status_grants SET generation=generation+1,revoked_at=unixepoch()*1000
 WHERE class_id=OLD.id AND revoked_at IS NULL;
 UPDATE school_confirmed_classes SET withdrawn_at=unixepoch()*1000 WHERE class_id=OLD.id AND withdrawn_at IS NULL;
END;
`
const id=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x
const gen=n=>Number.isSafeInteger(n)&&n>=0
const fail=code=>({ok:false,code})
export function openClassStatusGrants(db,{clock=Date.now,readStatus=()=> 'closed'}={}){
 const role=db.prepare('SELECT role FROM users WHERE id=? AND COALESCE(is_guest,0)=0')
 const confirmed=db.prepare('SELECT 1 FROM classes c JOIN school_confirmed_classes v ON v.class_id=c.id WHERE c.id=? AND v.withdrawn_at IS NULL')
 const get=db.prepare('SELECT generation,revoked_at FROM school_class_status_grants WHERE teacher_id=? AND class_id=? AND scope=?')
 const put=db.prepare(`INSERT INTO school_class_status_grants VALUES (?,?,?,?,?)
  ON CONFLICT(teacher_id,class_id,scope) DO UPDATE SET generation=excluded.generation,revoked_at=excluded.revoked_at`)
 const audit=db.prepare('INSERT INTO school_class_status_audit VALUES (?,?,?,?,?,?,?)')
 const visible=db.prepare(`SELECT c.id,c.name,g.generation FROM school_class_status_grants g JOIN classes c ON c.id=g.class_id
  JOIN school_confirmed_classes v ON v.class_id=g.class_id AND v.withdrawn_at IS NULL
  WHERE g.teacher_id=? AND g.scope=? AND g.revoked_at IS NULL ORDER BY c.name,c.id`)
 const edit=db.transaction((actor,teacher,classId,expected,grant)=>{
  if(role.get(actor)?.role!=='admin')return fail('ADMIN_REQUIRED')
  const prior=get.get(teacher,classId,scope), current=prior?.generation??0
  if(current!==expected)return fail('STALE_GENERATION')
  if(grant&&(role.get(teacher)?.role!=='teacher'||!confirmed.get(classId)))return fail('CONFIRMED_ASSIGNMENT_REQUIRED')
  if(!grant&&!prior)return fail('GRANT_NOT_FOUND')
  if(prior&&(prior.revoked_at===null)===grant)return {ok:true,changed:false,generation:current}
  const at=clock(), next=current+1
  if(!gen(at)||!gen(next))throw Error('Invalid grant clock or generation')
  put.run(teacher,classId,scope,next,grant?null:at)
  audit.run(teacher,classId,scope,next,grant?'grant':'revoke',actor,at)
  return {ok:true,changed:true,generation:next}
 })
 const read=db.transaction((actor,binding)=>{
  if(role.get(actor)?.role!=='teacher')return []
  return visible.all(actor,scope).filter(c=>binding===undefined||(c.id===binding.classId&&c.generation===binding.generation))
   .map(({id,name})=>({label:name,state:readStatus(id)==='open'?'open':'closed'}))
 })
 const change=(actor,teacher,c,expected,grant)=>id(actor)&&id(teacher)&&id(c)&&gen(expected)?edit.immediate(actor,teacher,c,expected,grant):fail('INVALID_GRANT_INPUT')
 return {
  grant:(actor,teacher,c,e)=>change(actor,teacher,c,e,true),
  revoke:(actor,teacher,c,e)=>change(actor,teacher,c,e,false),
  read:(actor,binding)=>id(actor)&&(binding===undefined||
    (id(binding?.classId)&&gen(binding?.generation)&&binding.generation>0))?read.deferred(actor,binding):[],
 }
}
