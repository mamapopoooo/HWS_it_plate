// Optional candidate audit, installed only by explicit release configuration.
export function prepareReissueAudit(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS student_reissue_audit (
      event_id INTEGER PRIMARY KEY,
      staff_id TEXT NOT NULL, subject_id TEXT NOT NULL, at_utc_ms INTEGER NOT NULL,
      outcome TEXT NOT NULL CHECK(outcome IN ('issued','denied'))
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS student_reissue_audit_no_edit BEFORE UPDATE ON student_reissue_audit
      BEGIN SELECT RAISE(ABORT,'append-only'); END;
    CREATE TRIGGER IF NOT EXISTS student_reissue_audit_no_delete BEFORE DELETE ON student_reissue_audit
      BEGIN SELECT RAISE(ABORT,'append-only'); END;
  `)
  const append = db.prepare('INSERT INTO student_reissue_audit(staff_id,subject_id,at_utc_ms,outcome) VALUES(?,?,?,?)')
  return ({staffId,subjectId,atUtcMs,outcome})=>db.inTransaction && append.run(staffId,subjectId,atUtcMs,outcome).changes===1
}
