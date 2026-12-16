import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { openFriendlyApprovedTerm } from '../../server/utils/friendly-approved-term.mjs'
import { openConfirmedFriendlyClassScope } from '../../candidates/friendly-pvp/confirmed-class-scope.mjs'
import { schema } from '../../server/utils/class-status-grants.mjs'

assert.equal(process.platform,'win32')
const db = new Database(':memory:')
let now = 1200
const clock = () => now
const opts = {campusId:'synthetic-campus', termId:'winter', clock}
const run = (sql,...args) => db.prepare(sql).run(...args)
function noWrites(fn) {
  const fingerprint = () => [db.prepare('SELECT total_changes()').pluck().get(), db.pragma('schema_version',{simple:true})]
  const before = fingerprint()
  db.pragma('query_only=ON')
  try { fn(); assert.deepEqual(fingerprint(),before) }
  finally { db.pragma('query_only=OFF') }
}
try {
  noWrites(() => assert.equal(openFriendlyApprovedTerm(db,opts)(),null))
  db.exec('CREATE TABLE school_friendly_release_terms (campus_id TEXT); CREATE TABLE school_friendly_release_classes (campus_id TEXT)')
  noWrites(() => assert.equal(openFriendlyApprovedTerm(db,opts)(),null))
  db.exec(
    'DROP TABLE school_friendly_release_terms; DROP TABLE school_friendly_release_classes;' +
    'CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER);'+
    'CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);'+
    'CREATE TABLE classes (id TEXT PRIMARY KEY); CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT, is_guest INTEGER);'
  )
  db.exec(schema)
  for (const s of ['allowed','unlisted','unconfirmed','other-campus']) run('INSERT INTO classes VALUES (?)',s)
  for (const s of ['allowed','unlisted','other-campus']) run('INSERT INTO school_confirmed_classes VALUES (?,?,?,NULL)',s,'fixture-admin',1100)
  run('INSERT INTO school_friendly_release_terms VALUES (?,?,?,?,?)','synthetic-campus','winter',1000,2000,1)
  run('INSERT INTO school_friendly_release_terms VALUES (?,?,?,?,?)','other-campus','winter',1000,2000,1)
  for(const [campus,cls,active] of [['synthetic-campus','allowed',1],['synthetic-campus','unconfirmed',1],['synthetic-campus','unlisted',0],['other-campus','other-campus',1]])
    run('INSERT INTO school_friendly_release_classes VALUES (?,?,?,?)',campus,'winter',cls,active)
  const read = openFriendlyApprovedTerm(db,opts)
  const scope = openConfirmedFriendlyClassScope(db,{readApprovedTerm:read,clock})
  noWrites(() => {
    assert.deepEqual(scope('allowed'),{allowed:true,campusId:opts.campusId,termId:opts.termId})
    for(const cls of ['unconfirmed','unlisted','other-campus'])assert.equal(scope(cls),null)
    assert.equal(openFriendlyApprovedTerm(db,{...opts,termId:'unapproved'})(),null)
    now=2000;assert.equal(scope('allowed'),null);now=1200
  })
  run('INSERT INTO school_friendly_release_terms VALUES (?,?,?,?,?)','synthetic-campus','overlap',1150,1300,1)
  noWrites(() => assert.equal(scope('allowed'),null))
  run("UPDATE school_friendly_release_terms SET approved=0 WHERE term_id='overlap'")
  run("UPDATE school_friendly_release_classes SET approved=0 WHERE class_id='allowed'")
  noWrites(() => assert.equal(scope('allowed'),null))
  run("UPDATE school_friendly_release_classes SET approved=1 WHERE class_id='allowed'")
  run("UPDATE school_confirmed_classes SET withdrawn_at=1200 WHERE class_id='allowed'")
  noWrites(() => assert.equal(scope('allowed'),null))
  run("UPDATE school_confirmed_classes SET withdrawn_at=NULL WHERE class_id='allowed'")
  run("UPDATE school_friendly_release_terms SET approved=0 WHERE campus_id='synthetic-campus'")
  noWrites(() => assert.equal(scope('allowed'),null))
  console.log('PASS Windows approved term provider: missing or malformed policy, overlapping active terms, wrong campus, unapproved or withdrawn class, expired or revoked term; zero writes during checks')
} finally { db.close() }
