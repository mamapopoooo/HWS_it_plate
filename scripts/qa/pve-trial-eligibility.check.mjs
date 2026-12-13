import assert from 'node:assert/strict'
import { test } from 'node:test'

// QA-only pure decision; neither a wallet nor a production settlement service.
function planGrowth({ lookupResult, trialRules, clearedTrials }, account, { eventId } = {}) {
  if (typeof eventId !== 'string' || eventId.trim().length === 0) return null
  const result = lookupResult(eventId)
  if (!result || result.eventId !== eventId || result.accountId !== account.id ||
      result.completed !== true || !['win', 'loss', 'draw'].includes(result.outcome) ||
      !['ordinary', 'trial'].includes(result.mode) || !Array.isArray(result.participants)) return null
  const byId = new Map(account.pets.map(p => [p.id, p]))
  const pets = [...new Set(result.participants)].map(id => byId.get(id)).filter(Boolean)
  if (pets.length === 0) return null
  const ordinary = pets.map(pet => pet.id)
  const trial = result.mode === 'trial' && result.outcome === 'win' ? trialRules.get(result.trialId) : undefined
  if (!trial) return { ordinary, firstClear: null, qualifiedForms: [] }
  const eligible = pets.filter(p => p.role === trial.role && p.stage + 1 === trial.stage)
  if (eligible.length === 0) return { ordinary, firstClear: null, qualifiedForms: [] }
  return {
    ordinary,
    firstClear: clearedTrials.get(account.id)?.has(result.trialId) ? null : {
      trialId: result.trialId, perPet: 30, pets: ordinary,
    },
    // This is a trial qualification only. The level and art checks still gate the actual form.
    qualifiedForms: eligible.map(p => ({ petId: p.id, stage: trial.stage })),
  }
}

const account = { id: 'qa-a', pets: [
  { id: 'p1', role: 'guard', stage: 1 },
  { id: 'p2', role: 'support', stage: 1 },
  { id: 'p3', role: 'guard', stage: 1 },
] }
const trialRules = new Map([
  ['first-guard', { role: 'guard', stage: 2 }],
  ['second-guard', { role: 'guard', stage: 3 }],
])
const result = overrides => ({
  eventId: 'fixture-event', accountId: account.id, completed: true, outcome: 'win',
  mode: 'trial', trialId: 'first-guard', participants: ['p1', 'p2', 'p1', 'foreign-pet'], ...overrides,
})
function apply(trusted, request = { eventId: trusted.eventId }, clearedTrials = new Map(), viewer = account) {
  const index = new Map([[trusted.eventId, trusted]])
  return planGrowth({ lookupResult: id => index.get(id), trialRules, clearedTrials }, viewer, request)
}
const noTrial = { ordinary: ['p1', 'p2'], firstClear: null, qualifiedForms: [] }

test('first clear qualifies only matching participants from the trusted configured trial', () => {
  assert.deepEqual(apply(result()), {
    ordinary: ['p1', 'p2'],
    firstClear: { trialId: 'first-guard', perPet: 30, pets: ['p1', 'p2'] },
    qualifiedForms: [{ petId: 'p1', stage: 2 }],
  })
})
test('completed defeat or draw keeps ordinary XP eligibility but is not a first clear', () => {
  for (const outcome of ['loss', 'draw']) assert.deepEqual(apply(result({ outcome })), noTrial)
})
test('ordinary victory does not become a trial from trusted or client-side stray hints', () => {
  assert.deepEqual(apply(result({ mode: 'ordinary' }), {
    eventId: 'fixture-event', mode: 'trial', outcome: 'win', firstClear: true, trialId: 'first-guard',
  }), noTrial)
})
test('missing result, wrong account, incomplete and no valid participants give no awards', () => {
  assert.equal(apply(result(), { eventId: '' }), null)
  assert.equal(apply(result(), { eventId: 'unknown' }), null)
  assert.equal(apply(result({ accountId: 'other' })), null)
  assert.equal(apply(result({ completed: false })), null)
  assert.equal(apply(result({ mode: 'not-pve' })), null)
  assert.equal(apply(result({ participants: null })), null)
  assert.equal(apply(result({ participants: ['foreign-pet'] })), null)
})
test('unknown trial, wrong role, or skipping a form are not first clears', () => {
  assert.deepEqual(apply(result({ trialId: 'unknown' })), noTrial)
  assert.deepEqual(apply(result({ trialId: 'second-guard' })), noTrial)
  assert.deepEqual(apply(result({ participants: ['p2'] })), { ...noTrial, ordinary: ['p2'] })
})
test('first-clear eligibility is per account and per trial, not a global flag', () => {
  const cleared = new Map([['qa-a', new Set(['first-guard'])]])
  assert.deepEqual(apply(result(), { eventId: 'fixture-event' }, cleared), {
    ...noTrial, qualifiedForms: [{ petId: 'p1', stage: 2 }],
  })
  const veteran = { ...account, pets: account.pets.map(p => p.id === 'p1' ? { ...p, stage: 2 } : p) }
  assert.equal(apply(result({ trialId: 'second-guard' }), { eventId: 'fixture-event' }, cleared, veteran).firstClear.perPet, 30)
  const second = { ...account, id: 'qa-b' }
  assert.equal(apply(result({ accountId: 'qa-b' }), { eventId: 'fixture-event' }, cleared, second).firstClear.perPet, 30)
  assert.deepEqual([...cleared.get('qa-a')], ['first-guard'])
})
