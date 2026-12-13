import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudyQuizFixture } from './study-quiz-fixture.mjs'

const make = unit => Array.from({ length: 52 }, (_, i) => ({
  id: unit + '-synthetic-' + i, version: 'v1', prompt: 'Synthetic objective item ' + i,
  accepted: ['alpha'], explanation: 'Synthetic explanation',
}))
function scenario(t) {
  const bank = { current: make('current'), review: make('review') }
  let now = Date.parse('2026-05-01T15:50:00Z')
  const q = createStudyQuizFixture({ bank, clock: () => now })
  t.after(q.close)
  const profile = { account: 'synthetic-account-A', allowedUnits: ['current', 'review'] }
  return { q, profile, bank, nextDay: () => { now += 20 * 60 * 1000 } }
}
const answer = (group, correct) => Object.fromEntries(group.questions.map((q, i) => [q.id, i < correct ? ' Ａｌｐｈａ ' : 'wrong']))
test('closed units denied; open group resumes without reveal or an added attempt', t => {
  const { q, profile } = scenario(t)
  assert.equal(q.start(profile, 'other').code, 'UNIT_NOT_AVAILABLE')
  const first = q.start(profile, 'current')
  assert.equal(first.ordinal, 1)
  assert.ok(first.questions.every(x => !Object.hasOwn(x, 'accepted') && !Object.hasOwn(x, 'explanation')))
  const resumed = q.start(profile, 'review')
  assert.equal(resumed.id, first.id)
  assert.equal(resumed.resumed, true)
  assert.equal(resumed.ordinal, 1)
})
test('2/5 is not eligible; retry changes every item; 3/5 is eligible', t => {
  const { q, profile } = scenario(t)
  const group = q.start(profile, 'current')
  const fail = q.submit(profile, group.id, answer(group, 2))
  assert.equal(fail.correct, 2); assert.equal(fail.pass, false); assert.equal(fail.eligibleToday, false)
  const next = q.start(profile, 'current')
  const prior = new Set(group.questions.map(x => x.id))
  assert.ok(next.questions.every(x => !prior.has(x.id)))
  const pass = q.submit(profile, next.id, answer(next, 3))
  assert.equal(pass.correct, 3); assert.equal(pass.pass, true); assert.equal(pass.eligibleToday, true)
  assert.equal(pass.results.filter(x => x.correct).length, 3)
})
test('only the owner may submit; replay returns same result, changed answers do not rescore', t => {
  const { q, profile } = scenario(t)
  const group = q.start(profile, 'current')
  assert.equal(q.submit({ account: 'synthetic-other' }, group.id, answer(group, 5)).code, 'ATTEMPT_NOT_FOUND')
  assert.equal(q.submit(profile, group.id, {}).code, 'INVALID_ANSWERS')
  const first = q.submit(profile, group.id, answer(group, 3))
  assert.deepEqual(q.submit(profile, group.id, answer(group, 3)), { ...first, replayed: true })
  assert.equal(q.submit(profile, group.id, answer(group, 5)).code, 'ATTEMPT_CLOSED')
  assert.equal(q.settlement(profile.account, group.id).correct, 3)
})
test('the tenth group starts, the eleventh is denied; limit applies across units', t => {
  const { q, profile } = scenario(t)
  for (let i = 1; i <= 10; i++) {
    const group = q.start(profile, i % 2 ? 'current' : 'review')
    assert.equal(group.ordinal, i)
    q.submit(profile, group.id, answer(group, 0))
  }
  assert.equal(q.start(profile, 'review').code, 'DAILY_ATTEMPT_LIMIT')
})
test('past-midnight group can score but cannot earn today; frozen version drives score', t => {
  const { q, profile, nextDay, bank } = scenario(t)
  const first = q.start(profile, 'current')
  for (const row of bank.current) { row.accepted = ['different']; row.version = 'v2' }
  nextDay()
  const result = q.submit(profile, first.id, answer(first, 3))
  assert.equal(result.correct, 3)
  assert.equal(result.pass, true)
  assert.equal(result.eligibleToday, false)
  assert.ok(result.results.every(x => x.version === 'v1'))
  assert.equal(q.start(profile, 'current').ordinal, 1)
})
test('topic lacking fresh items does not create a reward attempt', t => {
  const { q, profile, bank } = scenario(t)
  bank.review.length = 4
  assert.equal(q.start(profile, 'review').code, 'INSUFFICIENT_VARIANTS')
  assert.equal(q.start(profile, 'current').ordinal, 1)
})
