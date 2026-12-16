import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { openFriendlyApprovedContact } from '../../candidates/friendly-pvp/approved-contact.mjs'
import { openFriendlyApprovedTerm } from '../../server/utils/friendly-approved-term.mjs'
import { createFriendlyPvpService } from '../../candidates/friendly-pvp/friendly-pvp-service.mjs'

assert.equal(process.platform, 'win32')
const policy = new Database(':memory:')
let now = 1200
const clock = () => now
const opts = { campusId: 'fixture-campus', termId: 'winter', clock }
const input = { actor: 'fake-a', campusId: opts.campusId, termId: opts.termId, code: 'QA-FRIEND-AB' }
const write = (sql, ...args) => policy.prepare(sql).run(...args)
let service
try {
  assert.equal(openFriendlyApprovedContact(policy, { ...opts, readApprovedTerm: () => null }).allowNewRoom('fake-a', 'fake-b'), false)
  policy.exec(`
    CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER);
    CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);
    CREATE TABLE school_friendly_contact_codes(campus_id TEXT,term_id TEXT,issued_code TEXT,target_id TEXT,enabled INTEGER,expires_at INTEGER);
    CREATE TABLE school_friendly_contact_pairs(campus_id TEXT,term_id TEXT,account_a TEXT,account_b TEXT,consent_a INTEGER,consent_b INTEGER,starts_at INTEGER,expires_at INTEGER,revoked_at INTEGER);
  `)
  write('INSERT INTO school_friendly_release_terms VALUES (?,?,?,?,?)', opts.campusId, opts.termId, 1000, 2000, 1)
  write('INSERT INTO school_friendly_release_classes VALUES (?,?,?,1)', opts.campusId, opts.termId, 'fixture-class')
  write('INSERT INTO school_friendly_contact_codes VALUES (?,?,?,?,1,?)', opts.campusId, opts.termId, input.code, 'fake-b', 1600)
  write('INSERT INTO school_friendly_contact_pairs VALUES (?,?,?,?,1,1,1000,1800,NULL)', opts.campusId, opts.termId, 'fake-a', 'fake-b')
  const readApprovedTerm = openFriendlyApprovedTerm(policy, opts)
  const contact = openFriendlyApprovedContact(policy, { ...opts, readApprovedTerm })
  function readOnly(fn) {
    const before = policy.prepare('SELECT total_changes()').pluck().get()
    policy.pragma('query_only=ON')
    try { fn(); assert.equal(policy.prepare('SELECT total_changes()').pluck().get(), before) }
    finally { policy.pragma('query_only=OFF') }
  }
  readOnly(() => {
    assert.equal(contact.readVisibleContact(input), 'fake-b')
    assert.equal(contact.allowNewRoom('fake-b', 'fake-a'), true)
    assert.equal(contact.readVisibleContact({ ...input, campusId: 'other-campus' }), null)
    assert.equal(contact.readVisibleContact({ ...input, termId: 'past' }), null)
    assert.equal(contact.readVisibleContact({ ...input, actor: 'fake-c' }), null)
    assert.equal(contact.readVisibleContact({ ...input, actor: 'fake-b' }), null)
    now = 1600; assert.equal(contact.readVisibleContact(input), null)
    now = 1800; assert.equal(contact.allowNewRoom('fake-a', 'fake-b'), false)
    now = 1200
  })
  write('INSERT INTO school_friendly_contact_codes SELECT * FROM school_friendly_contact_codes')
  readOnly(() => assert.equal(contact.readVisibleContact(input), null))
  write('DELETE FROM school_friendly_contact_codes WHERE rowid=2')
  write('INSERT INTO school_friendly_contact_pairs SELECT * FROM school_friendly_contact_pairs')
  readOnly(() => assert.equal(contact.allowNewRoom('fake-a', 'fake-b'), false))
  write('DELETE FROM school_friendly_contact_pairs WHERE rowid=2')
  write('UPDATE school_friendly_contact_pairs SET consent_b=0')
  readOnly(() => assert.equal(contact.readVisibleContact(input), null))
  write('UPDATE school_friendly_contact_pairs SET consent_b=1')

  const directory = await mkdtemp(join(tmpdir(), 'mojing-contact-qa-'))
  service = createFriendlyPvpService({
    enabled: true, directory, mapVersion: 'fixture-map',
    lookupSubject: ({ actor }) => actor, canPlay: actor => ['fake-a','fake-b'].includes(actor), allowOrigin: () => true,
    lookupContact: (actor, code) => contact.readVisibleContact({ ...opts, actor, code }),
    allowNewRoom: contact.allowNewRoom,
    readOwnRoster: actor => [1, 2, 3].map(i => ({ id: actor + '-pet-' + i, hp:40,max:40,shield:0,speed:40,skills:['hit'] })),
  })
  const request = (actor, path, body) => service.handle({ method: body ? 'POST' : 'GET', path, context: { actor }, body })
  const invite = await request('fake-a','/invite',{ recipientCode: input.code })
  assert.equal(invite.status, 201)
  write('UPDATE school_friendly_contact_pairs SET revoked_at=?', now)
  const forbidden = await request('fake-b','/accept',{ inviteId:invite.value.inviteId })
  assert.equal(forbidden.status, 404)
  assert.equal((await request('fake-b','/inbox')).value.latestBattleId, null)
  write('UPDATE school_friendly_contact_pairs SET revoked_at=NULL')
  write('UPDATE school_friendly_release_terms SET approved=0')
  assert.equal((await request('fake-b','/accept',{ inviteId:invite.value.inviteId })).status, 404)
  write('UPDATE school_friendly_release_terms SET approved=1')
  const accepted = await request('fake-b','/accept',{ inviteId:invite.value.inviteId })
  assert.equal(accepted.status, 200)
  assert.equal(accepted.value.ranked, false)
  assert.equal(accepted.value.rewardEnabled, false)
  const one = await request('fake-a','/snapshot')
  const two = await request('fake-b','/snapshot')
  assert.equal(one.status, 200)
  assert.equal(two.status, 200)
  assert.equal(one.value.battleId, accepted.value.battleId)
  assert.equal(two.value.battleId, accepted.value.battleId)
  console.log('PASS Windows friendly exact code and two-sided consent, no policy writes, withdraw after invite blocks admission, both eligible accounts see one no-reward room')
} finally { service?.close(); policy.close() }
