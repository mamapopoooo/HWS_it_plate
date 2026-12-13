import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { planGrowth, trialRules } from './pve-trial-planner.mjs'

const lead = { id: 'qa-a', pets: [
  { id: 'guard', role: 'guard', stage: 1 },
  { id: 'aid', role: 'support', stage: 1 },
  { id: 'reserve', role: 'guard', stage: 1 },
] }
const shanghai = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' })

test('Windows synthetic trusted trial: cap, atomic posting, retry and new-day recovery', () => {
  assert.equal(process.platform, 'win32')
  const location = join(mkdtempSync(join(tmpdir(), 'mojing-trial-qa-')), 'fixture.sqlite')
  let db = new Sqlite(location)
  try {
    db.exec('CREATE TABLE trusted (id TEXT PRIMARY KEY, result TEXT NOT NULL);' +
      'CREATE TABLE events (id TEXT PRIMARY KEY, account TEXT NOT NULL, day TEXT NOT NULL, ordinary INTEGER NOT NULL);' +
      'CREATE TABLE first_clears (account TEXT NOT NULL, trial TEXT NOT NULL, PRIMARY KEY(account,trial));' +
      'CREATE TABLE xp (event TEXT NOT NULL, pet TEXT NOT NULL, reason TEXT NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(event,pet,reason));')
    const result = (id, changes = {}) => ({
      eventId: id, accountId: lead.id, completed: true, outcome: 'loss', mode: 'ordinary',
      participants: ['guard', 'aid'], at: '2026-12-13T15:59:59Z', ...changes,
    })
    const insert = entry => db.prepare('INSERT INTO trusted VALUES (?, ?)').run(entry.eventId, JSON.stringify(entry))
    for (let i = 1; i <= 5; i++) insert(result('ordinary-' + i))
    for (const id of ['trial-1', 'trial-2']) insert(result(id, { outcome: 'win', mode: 'trial', trialId: 'first-guard' }))
    insert(result('next-day', { at: '2026-12-13T16:00:00Z' }))

    const post = (eventId, { fail = false, ...claims } = {}) => db.transaction(() => {
      const row = db.prepare('SELECT result FROM trusted WHERE id=?').pluck().get(eventId)
      if (!row || db.prepare('SELECT 1 FROM events WHERE id=?').get(eventId)) return null
      const trusted = JSON.parse(row)
      const cleared = db.prepare('SELECT trial FROM first_clears WHERE account=?').pluck().all(lead.id)
      const plan = planGrowth({ lookupResult: () => trusted, trialRules, clearedTrials: new Map([[lead.id, new Set(cleared)]]) },
        lead, { eventId, ...claims })
      if (!plan) return null
      const day = shanghai.format(new Date(trusted.at))
      const normal = db.prepare('SELECT COUNT(*) FROM events WHERE account=? AND day=? AND ordinary=1').pluck().get(lead.id, day) < 5
      db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)').run(eventId, lead.id, day, Number(normal))
      const line = db.prepare('INSERT INTO xp VALUES (?, ?, ?, ?)')
      if (normal) for (const pet of plan.ordinary) line.run(eventId, pet, 'ordinary', 20)
      if (plan.firstClear) {
        db.prepare('INSERT INTO first_clears VALUES (?, ?)').run(lead.id, plan.firstClear.trialId)
        for (const pet of plan.firstClear.pets) line.run(eventId, pet, 'trial', plan.firstClear.perPet)
      }
      if (fail) throw Error('before commit')
      return { ordinary: normal, firstClear: Boolean(plan.firstClear), forms: plan.qualifiedForms }
    }).immediate()

    const total = (pet, reason) => db.prepare('SELECT COALESCE(SUM(amount),0) FROM xp WHERE pet=? AND reason=?').pluck().get(pet, reason)
    const clears = () => db.prepare('SELECT COUNT(*) FROM first_clears').pluck().get()
    for (let i = 1; i <= 5; i++) {
      assert.deepEqual(post('ordinary-' + i, { outcome: 'win', trialId: 'first-guard' }),
        { ordinary: true, firstClear: false, forms: [] })
    }
    assert.equal(total('guard', 'ordinary'), 100)
    assert.throws(() => post('trial-1', { fail: true }), /before commit/)
    assert.equal(clears(), 0)
    assert.equal(total('guard', 'trial'), 0)
    assert.equal(db.prepare("SELECT COUNT(*) FROM events WHERE id='trial-1'").pluck().get(), 0)

    db.close()
    db = new Sqlite(location)
    assert.deepEqual(post('trial-1'), { ordinary: false, firstClear: true, forms: [{ petId: 'guard', stage: 2 }] })
    assert.equal(post('trial-1'), null)
    assert.equal(post('trial-2').firstClear, false)
    assert.equal(clears(), 1)
    assert.deepEqual(lead.pets.map(p => total(p.id, 'trial')), [30, 30, 0])
    assert.equal(total('guard', 'ordinary'), 100)
    assert.equal(post('next-day').ordinary, true)

    db.close()
    db = new Sqlite(location)
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok')
    assert.equal(total('guard', 'ordinary'), 120)
    assert.equal(total('aid', 'trial'), 30)
    assert.equal(clears(), 1)
  } finally { db.close() }
})
