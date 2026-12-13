import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture, worker, plan, sides } from './six-replay-fixture.mjs'
import { planGrowth, trialRules } from './pve-trial-planner.mjs'

for (const knockedOutEarly of [false, true]) {
  test('synthetic committed six-pet result binds participation (early KO=' + knockedOutEarly + ')', () => {
    const db = { row: fixture() }, records = new Map()
    const accountId = 'qa-account', eventId = 'qa-battle:final'
    const activeAtStart = Object.freeze(db.row.state.pets.filter(p => p.side === 'player').map(p => p.id))
    const account = { id: accountId, pets: [...activeAtStart, 'reserve'].map(id => ({ id })) }
    const [playerFirst] = db.row.state.pets
    const enemyFirst = db.row.state.pets.find(p => p.id === 'enemy0')
    if (knockedOutEarly) {
      playerFirst.hp = 1
      enemyFirst.speed = 230
      enemyFirst.skills.push('hit')
    } else playerFirst.skills.push('hit')
    function picked(side) {
      const alive = new Set(db.row.state.pets.filter(p => p.hp > 0).map(p => p.id))
      return plan(side).filter(a => alive.has(a.actor)).map(a => {
        if (knockedOutEarly && db.row.turn === 1 && a.actor === enemyFirst.id) {
          return { actor: a.actor, move: 'hit', target: playerFirst.id }
        }
        if (!knockedOutEarly && db.row.turn === 12 && a.actor === playerFirst.id) {
          return { actor: a.actor, move: 'hit', target: 'enemy2' }
        }
        return side === 'enemy' ? { ...a, target: 'enemy0' } : a
      })
    }
    const submit = worker(db, picked)
    function recordCommitted() {
      const end = db.row.events.at(-1)
      if (end?.kind !== 'finished' || records.has(eventId)) return
      const outcome = { player: 'win', enemy: 'loss', draw: 'draw' }[end.outcome]
      assert.ok(outcome)
      records.set(eventId, Object.freeze({
        eventId, accountId, completed: true, outcome, mode: 'ordinary', participants: activeAtStart,
      }))
    }
    for (let turn = 1; turn <= 12; turn++) {
      const last = picked('enemy')
      submit('player', turn, 'p-' + turn, picked('player')); recordCommitted()
      assert.equal(records.size, 0)
      submit('enemy', turn, 'e-' + turn, last); recordCommitted()
      assert.equal(records.size, Number(turn === 12))
      if (turn === 12) {
        submit('enemy', turn, 'e-' + turn, last); recordCommitted()
        assert.equal(records.size, 1)
      }
    }
    if (knockedOutEarly) {
      assert(db.row.events.some(e => e.kind === 'cancelled' && e.actor === playerFirst.id && e.turn === 1))
      assert(!db.row.events.some(e => e.kind === 'shield' && e.actor === playerFirst.id))
    }
    const audit = records.get(eventId)
    assert.equal(audit.outcome, knockedOutEarly ? 'loss' : 'win')
    const dependencies = { lookupResult: id => records.get(id), trialRules, clearedTrials: new Map() }
    assert.deepEqual(planGrowth(dependencies, account, { eventId, participants: ['reserve'], outcome: 'win' }), {
      ordinary: activeAtStart, firstClear: null, qualifiedForms: [],
    })
    assert.equal(planGrowth(dependencies, { ...account, id: 'other-account' }, { eventId }), null)
  })
}
