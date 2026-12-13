import assert from 'node:assert/strict'
import test from 'node:test'

const nextPeriod = day => {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

function fullScorePlan(attempt, { enabled, alreadyPlanned }) {
  if (!enabled || !attempt.verified || !attempt.eligibleToday || attempt.total !== 5 || attempt.correct !== 5 ||
      !Number.isInteger(attempt.ordinal) || attempt.ordinal < 1 || attempt.ordinal > 10) return null
  const key = ['learning-perfect', nextPeriod(attempt.day), attempt.account].join(':')
  return alreadyPlanned.has(key) ? null : { key, amount: 1, source: 'learning-perfect' }
}

function monthlyPlan({ month, currentMonth, rows, enabled, paid }) {
  if (!enabled || month >= currentMonth) return []
  const groups = new Map()
  for (const { cohort, account, day, passed, firstCorrect, validated } of rows) {
    if (!validated || !passed || !day.startsWith(month + '-') || !Number.isInteger(firstCorrect) || firstCorrect < 0 || firstCorrect > 5) continue
    if (!groups.has(cohort)) groups.set(cohort, new Map())
    const users = groups.get(cohort)
    if (!users.has(account)) users.set(account, new Map())
    const days = users.get(account)
    if (!days.has(day)) days.set(day, firstCorrect)
    else assert.equal(days.get(day), firstCorrect, 'first attempt snapshots must match')
  }
  const paidAccounts = new Set()
  const plan = []
  for (const [cohort, users] of groups) {
    const ordered = Array.from(users, ([account, days]) => ({
      account, days: days.size, correct: Array.from(days.values()).reduce((sum, n) => sum + n, 0),
    })).filter(x => x.days >= 3).sort((a, b) => b.days - a.days || b.correct - a.correct)
    let rank = 0
    for (const [i, value] of ordered.entries()) {
      const prev = ordered[i - 1]
      if (!prev || value.days !== prev.days || value.correct !== prev.correct) rank = i + 1
      assert(!paidAccounts.has(value.account), 'account cohort must be frozen for the month')
      paidAccounts.add(value.account)
      const key = ['learning-month', month, value.account].join(':')
      if (rank <= 10 && !paid.has(key)) plan.push({ key, cohort, rank, amount: rank === 1 ? 3 : rank <= 3 ? 2 : 1, source: 'learning-month' })
    }
  }
  return plan
}

const attempt = { account: 'synthetic-A', day: '2027-01-03', verified: true, eligibleToday: true, correct: 5, total: 5, ordinal: 10 }
test('100% grants one planning entry per Shanghai week; Monday rollover is independent', () => {
  const alreadyPlanned = new Set()
  assert.equal(fullScorePlan(attempt, { enabled: false, alreadyPlanned }), null)
  assert.equal(fullScorePlan({ ...attempt, correct: 4 }, { enabled: true, alreadyPlanned }), null)
  assert.equal(fullScorePlan({ ...attempt, eligibleToday: false }, { enabled: true, alreadyPlanned }), null)
  const first = fullScorePlan(attempt, { enabled: true, alreadyPlanned })
  assert.deepEqual(first, { key: 'learning-perfect:2026-12-28:synthetic-A', amount: 1, source: 'learning-perfect' })
  alreadyPlanned.add(first.key)
  assert.equal(fullScorePlan(attempt, { enabled: true, alreadyPlanned }), null)
  assert.ok(fullScorePlan({ ...attempt, day: '2027-01-04' }, { enabled: true, alreadyPlanned }))
})
function entries(account, days, firstCorrect = 3) {
  return Array.from({ length: days }, (_, i) => ({
    account, cohort: 'synthetic-grade', day: '2026-12-' + String(i + 1).padStart(2, '0'), validated: true, passed: true, firstCorrect,
  }))
}
test('monthly rewards freeze previous month, remove duplicate days, and honor ties', () => {
  const rows = [...entries('leader-0', 14), ...entries('new', 2)]
  for (let i = 1; i < 9; i++) rows.push(...entries('leader-' + i, 14-i), ...entries('leader-' + i, 14-i)); for (let i = 0; i < 3; i++) rows.push(...entries('tie-' + i, 3))
  const common = { month: '2026-12', currentMonth: '2027-01', enabled: true, paid: new Set(), rows }
  const plan = monthlyPlan(common)
  assert.deepEqual(plan.map(x => x.amount), [3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1])
  assert.equal(new Set(plan.map(x => x.key)).size, plan.length)
  assert.deepEqual(monthlyPlan({ ...common, currentMonth: '2026-12' }), [])
  assert.deepEqual(monthlyPlan({ ...common, enabled: false }), [])
  assert.deepEqual(monthlyPlan({ ...common, paid: new Set(plan.map(x => x.key)) }), [])
})
