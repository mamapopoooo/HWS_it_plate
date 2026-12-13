import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const formatDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayOf = ms => formatDay.format(new Date(ms))
const normalized = answer => typeof answer === 'string' ? answer.normalize('NFKC').trim().toLowerCase() : ''
const digest = (...items) => createHash('sha256').update(JSON.stringify(items)).digest('hex')
const problem = code => ({ ok: false, code })

// Synthetic QA adapter only. account and allowedUnits must come from a verified session.
export function createStudyQuizFixture({ bank, clock, ids = randomUUID, database, readStudyOpening }) {
  const db = database ?? new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE IF NOT EXISTS attempts (
      id TEXT PRIMARY KEY, account TEXT NOT NULL, day TEXT NOT NULL, ordinal INTEGER NOT NULL,
      unit TEXT NOT NULL, questions TEXT NOT NULL, answer_digest TEXT, result TEXT, abandoned_at INTEGER,
      UNIQUE(account, day, ordinal)
    );
  `)
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try { const out = fn(); db.exec('COMMIT'); return out }
    catch (err) { db.exec('ROLLBACK'); throw err }
  }
  // Existing synthetic fixtures may reopen a DB created before explicit abandonment.
  transaction(() => {
    if (!db.prepare('PRAGMA table_info(attempts)').all().some(c => c.name === 'abandoned_at'))
      db.exec('ALTER TABLE attempts ADD COLUMN abandoned_at INTEGER');
    const index = db.prepare("SELECT sql FROM sqlite_master WHERE name='one_open_group'").get();
    if (index && !index.sql?.includes('abandoned_at')) db.exec('DROP INDEX one_open_group');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS one_open_group ON attempts(account, day) WHERE result IS NULL AND abandoned_at IS NULL');
  });
  // Local synthetic readback proof only. Caller must read authoritative rows on this same connection.
  if (readStudyOpening) db.exec(`
    CREATE TABLE IF NOT EXISTS attempt_authorizations (
      attempt_id TEXT PRIMARY KEY REFERENCES attempts(id), account TEXT NOT NULL,
      classId TEXT NOT NULL, openingId INTEGER NOT NULL CHECK(openingId>0), grade TEXT NOT NULL,
      unit TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL) STRICT;
    CREATE TRIGGER IF NOT EXISTS attempt_auth_no_replace BEFORE UPDATE ON attempt_authorizations
      BEGIN SELECT RAISE(ABORT,'attempt authorization is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS attempt_auth_no_delete BEFORE DELETE ON attempt_authorizations
      BEGIN SELECT RAISE(ABORT,'attempt authorization is immutable'); END;
  `)
  const bindingKeys = ['classId','openingId','grade','unit','version','digest']
  const authorizedSame = (a,b) => a && b && bindingKeys.every(key => a[key] === b[key])
  const validOpening = a => a && Number.isSafeInteger(a.openingId) && a.openingId > 0
    && bindingKeys.filter(k=>k!=='openingId').every(k=>typeof a[k]==='string'&&a[k].length>0)
    && /^[a-f0-9]{64}$/.test(a.digest)
  function view(row, resumed) {
    return {
      ok: true, id: row.id, day: row.day, unit: row.unit, ordinal: row.ordinal, resumed,
      questions: JSON.parse(row.questions).map(({ id, version, prompt, choices }) => ({ id, version, prompt, ...(choices ? { choices } : {}) })),
    }
  }
  function start({ account, allowedUnits }, unit, opening) {
    if (!account || !allowedUnits?.includes(unit) || !Array.isArray(bank[unit])) return problem('UNIT_NOT_AVAILABLE')
    const day = dayOf(clock())
    return transaction(() => {
      // Compare the requested server opening with live roster/grant while holding the same write lock.
      const current = readStudyOpening?.(db,account,unit)
      if (readStudyOpening && (!validOpening(opening) || opening.unit !== unit || !authorizedSame(current,opening)))
        return problem('ATTEMPT_GRANT_CHANGED')
      const rows = db.prepare('SELECT * FROM attempts WHERE account=? AND day=? ORDER BY ordinal').all(account, day)
      const open = rows.find(row => row.result === null && row.abandoned_at === null)
      if (open) {
        if (readStudyOpening) {
          const original = db.prepare('SELECT * FROM attempt_authorizations WHERE attempt_id=? AND account=?').get(open.id,account)
          if (!original) return problem('ATTEMPT_BINDING_REQUIRED')
          if (!authorizedSame(original,current)) return problem('ATTEMPT_GRANT_CHANGED')
        }
        return allowedUnits.includes(open.unit) ? view(open,true) : problem('UNIT_NOT_AVAILABLE')
      }
      if (rows.length >= 10) return problem('DAILY_ATTEMPT_LIMIT')
      const used = new Set(rows.flatMap(row => JSON.parse(row.questions).map(q => q.id)))
      const ordinal = rows.length + 1
      const picks = bank[unit].filter(q => !used.has(q.id))
        .map(q => [digest(account, day, ordinal, q.id), q])
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(0, 5).map(([, q]) => q)
      if (picks.length !== 5 || new Set(picks.map(q => q.id)).size !== 5) return problem('INSUFFICIENT_VARIANTS')
      const row = { id: ids(), day, unit, ordinal, questions: JSON.stringify(picks) }
      db.prepare('INSERT INTO attempts(id,account,day,ordinal,unit,questions) VALUES (?,?,?,?,?,?)')
        .run(row.id, account, row.day, ordinal, unit, row.questions)
      if (readStudyOpening)
        db.prepare('INSERT INTO attempt_authorizations VALUES (?,?,?,?,?,?,?,?)')
          .run(row.id,account,current.classId,current.openingId,current.grade,unit,current.version,current.digest)
      return view(row, false)
    })
  }
  function submit({ account }, id, answers) {
    if (readStudyOpening) return problem('PERSISTENT_PREVIEW_READ_ONLY')
    const settledAt = clock()
    const day = dayOf(settledAt)
    return transaction(() => {
      const row = db.prepare('SELECT * FROM attempts WHERE id=? AND account=?').get(id, account)
      if (!row) return problem('ATTEMPT_NOT_FOUND')
      if (row.abandoned_at !== null) return problem('ATTEMPT_ABANDONED')
      const questions = JSON.parse(row.questions)
      if (!answers || Object.keys(answers).length !== questions.length ||
          questions.some(q => !Object.hasOwn(answers, q.id) || typeof answers[q.id] !== 'string' || answers[q.id].length > 256)) {
        return problem('INVALID_ANSWERS')
      }
      const fingerprint = digest(questions.map(q => normalized(answers[q.id])))
      if (row.result) return row.answer_digest === fingerprint
        ? { ...JSON.parse(row.result), replayed: true } : problem('ATTEMPT_CLOSED')
      const results = questions.map(q => ({
        id: q.id, version: q.version, correct: q.accepted.some(a => normalized(a) === normalized(answers[q.id])),
        explanation: q.explanation,
      }))
      const correct = results.filter(q => q.correct).length
      const result = { ok: true, attemptId: id, account, day: row.day, correct, total: questions.length,
        ordinal: row.ordinal, settledAt, snapshotVerified: true, pass: correct * 100 >= questions.length * 60,
        eligibleToday: day === row.day && correct * 100 >= questions.length * 60, results }
      db.prepare('UPDATE attempts SET answer_digest=?,result=? WHERE id=?').run(fingerprint, JSON.stringify(result), id)
      return result
    })
  }
  function abandon({ account }, id) {
    if (readStudyOpening) return problem('PERSISTENT_PREVIEW_READ_ONLY')
    const at = clock()
    const day = dayOf(at)
    return transaction(() => {
      const row = db.prepare('SELECT day, result, abandoned_at FROM attempts WHERE id=? AND account=?').get(id, account)
      if (!row) return problem('ATTEMPT_NOT_FOUND')
      if (row.day !== day || row.result !== null) return problem('ATTEMPT_NOT_ABANDONABLE')
      if (row.abandoned_at !== null) return { ok: true, replayed: true }
      db.prepare('UPDATE attempts SET abandoned_at=? WHERE id=? AND account=?').run(at, id, account)
      return { ok: true, replayed: false }
    })
  }
  function abandonment(account, id) {
    const row = db.prepare('SELECT abandoned_at FROM attempts WHERE id=? AND account=?').get(id, account)
    return row ? { abandoned: row.abandoned_at !== null } : null
  }
  // Immutable scoring record only. Wallet owns one-award-per-day and must independently check current Beijing day.
  function settlement(account, id) {
    const row = db.prepare('SELECT result FROM attempts WHERE id=? AND account=?').get(id, account)
    return row?.result ? JSON.parse(row.result) : null
  }
  return { start, submit, abandon, abandonment, settlement, close: () => { if (!database) db.close() } }
}
