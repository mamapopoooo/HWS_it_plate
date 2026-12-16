// @vitest-environment node
import { once } from 'node:events'
import Database from 'better-sqlite3'
import express from 'express'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({ db: null }))
vi.mock('./db.js', () => ({ get db() { return fixture.db } }))
vi.mock('./utils/token.js', () => ({
  verifyToken: (token) => ['one', 'three', 'teacher', 'missing'].includes(token) ? { userId: token } : null,
}))
import game from './routes/game-v3.js'
import { installStudentCutover } from '../candidates/student-login/install-cutover.mjs'
import { openFriendlyApprovedTerm } from './utils/friendly-approved-term.mjs'
import { openFriendlyApprovedContact } from '../candidates/friendly-pvp/approved-contact.mjs'

let db, server, origin
const domain='https://fixture.school.invalid'
const activeStudentSessions=new Map()
beforeAll(async () => {
  db = fixture.db = new Database(':memory:')
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, role TEXT, is_guest INTEGER, class_id_ref TEXT);
    CREATE TABLE students(student_no TEXT, class_id TEXT, name TEXT, name_en TEXT, gender TEXT);
    CREATE TABLE trainers(user_id TEXT PRIMARY KEY);
    CREATE TABLE characters(id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, gender TEXT,
      created_at INTEGER, updated_at INTEGER);
    CREATE TABLE classes(id TEXT PRIMARY KEY);
    INSERT INTO classes VALUES ('qa-class');
    CREATE TABLE player_pets (id TEXT PRIMARY KEY, user_id TEXT);
    INSERT INTO users VALUES ('one','001','student',0,'qa-class'),('three','003','student',0,'qa-class'),
      ('teacher','teacher','admin',0,NULL),('guest-id','guest','student',1,NULL);
    INSERT INTO students(student_no,class_id,name,name_en) VALUES ('001','qa-class','RosterOne','FictionOne'),('003','qa-class','RosterThree','FictionThree');
    INSERT INTO player_pets VALUES ('p1','one'),('p2','three'),('p3','three'),('p4','three');
  `)
  const app = express()
  const cutover=installStudentCutover(app,db,{approved:true,origin:domain,fixtureTransport:req=>req.get('X-Fixture-Secure')==='yes'})
  const {issued}=cutover.prepare(['001','003'],{preview:false})
  app.use('/api/v3', game)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  for (const [index, actor] of ['one','three'].entries()) {
    const call=(path, payload)=>fetch(origin+'/api/auth/student/'+path,{
      method:'POST',headers:{Origin:domain,'X-Fixture-Secure':'yes','Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(3500),
    })
    const signIn=await (await call('sign-in',{studentNo:index?'003':'001',proof:issued[index].code})).json()
    expect(signIn.code).toBe('PASSWORD_CHANGE_REQUIRED')
    const result=await (await call('activate',{activation:signIn.activation,password:'Fixture-forest-1209',nickname:'InkFox'+index})).json()
    expect(result.code).toBe('SIGNED_IN')
    activeStudentSessions.set(actor,result.session)
  }
})
afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
  db?.close()
})
function read(token) {
  return fetch(origin + '/api/v3/pvp/availability', {
    headers: {Origin:domain,'X-Fixture-Secure':'yes',...(token?{Authorization:'Bearer '+(activeStudentSessions.get(token)??token)}:{})},
    signal: AbortSignal.timeout(3000),
  })
}
it.each([['one', false], ['three', true]])('reads only own roster readiness for %s and keeps both modes closed', async (token, rosterReady) => {
  const before = db.prepare('SELECT total_changes() AS changes').get()
  const response = await read(token)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(await response.json()).toEqual({ rosterReady, requiredPets: 3, modes: { ranked: 'closed', friendly: 'closed' } })
  expect(db.prepare('SELECT total_changes() AS changes').get()).toEqual(before)
})
it.each([[undefined, 401], ['missing', 401], ['guest', 401], ['teacher', 403]])('does not return availability to %s', async (token, status) => {
  const response = await read(token)
  expect(response.status).toBe(status)
  expect(await response.json()).not.toHaveProperty('modes')
})


it('keeps formal availability closed even with a fully approved isolated preview', async () => {
  db.exec(
    'CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER);'+
    'CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);'+
    'CREATE TABLE school_friendly_contact_codes(campus_id TEXT,term_id TEXT,issued_code TEXT,target_id TEXT,enabled INTEGER,expires_at INTEGER);'+
    'CREATE TABLE school_friendly_contact_pairs(campus_id TEXT,term_id TEXT,account_a TEXT,account_b TEXT,consent_a INTEGER,consent_b INTEGER,starts_at INTEGER,expires_at INTEGER,revoked_at INTEGER);'
  )
  db.exec("INSERT INTO school_friendly_release_terms VALUES ('qa-campus','qa-term',1000,1400,1);"+
    "INSERT INTO school_friendly_release_classes VALUES ('qa-campus','qa-term','qa-class',1);"+
    "INSERT INTO school_friendly_contact_codes VALUES ('qa-campus','qa-term','QA-FRIEND-01','three',1,1350);"+
    "INSERT INTO school_friendly_contact_pairs VALUES ('qa-campus','qa-term','one','three',1,1,1050,1350,NULL);")
  const options = { campusId: 'qa-campus', termId: 'qa-term', clock: () => 1200 }
  const readApprovedTerm = openFriendlyApprovedTerm(db, options)
  const preview = openFriendlyApprovedContact(db, { ...options, readApprovedTerm })
  const before = db.prepare('SELECT total_changes()').pluck().get()
  db.pragma('query_only=ON')
  try {
    expect(preview.readVisibleContact({ ...options, actor: 'one', code: 'QA-FRIEND-01' })).toBe('three')
    expect(preview.allowNewRoom('one', 'three')).toBe(true)
    const response = await read('three')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ rosterReady:true, requiredPets:3, modes:{ ranked:'closed', friendly:'closed' } })
    expect(db.prepare('SELECT total_changes()').pluck().get()).toBe(before)
  } finally { db.pragma('query_only=OFF') }
})
