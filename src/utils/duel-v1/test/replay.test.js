import { expect, it } from 'vitest'
import * as duel from '../index.js'
import { cloneConfig, demoTeams } from './fixtures.js'

it('exports exactly the six public runtime functions', () => {
  expect(Object.keys(duel).sort()).toEqual([
    'createBattle', 'createSeededRandom', 'getPublicState', 'restoreSeededRandom',
    'submitPlayerAction', 'validateDuelV1Config',
  ])
})

it('replays the next submission from serialized state and the saved random cursor', () => {
  const seed = 42
  const config = duel.validateDuelV1Config(cloneConfig())
  const rng = duel.createSeededRandom(seed)
  const opening = duel.createBattle({ battleId: 'public-replay', teams: demoTeams(), config, rng })
  const first = duel.submitPlayerAction(opening.state, { type: 'basic' }, config, rng)
  expect(first.ok).toBe(true)
  expect(first.state.phase).toBe('awaiting_player')
  const saved = JSON.parse(JSON.stringify(first.state))
  const action = { type: 'basic' }
  const uninterrupted = duel.submitPlayerAction(first.state, action, config, rng)
  const restored = duel.submitPlayerAction(saved, action, config, duel.restoreSeededRandom(seed, saved.rngCursor))
  expect(restored.ok).toBe(true)
  expect(restored.state.rngCursor).toBeGreaterThan(saved.rngCursor)
  expect(restored).toEqual(uninterrupted)
  const view = duel.getPublicState(restored.state)
  expect(view.turn).toBe(restored.state.turn)
  expect(view).not.toHaveProperty('rngCursor')
  expect(view).not.toHaveProperty('log')
})

it.each([42, 20261204, 0])('matches every restored submission and event sequence for seed %i', seed => {
  const config = cloneConfig()
  const rng = duel.createSeededRandom(seed)
  const opening = duel.createBattle({ battleId: 'multi-replay', teams: demoTeams(), config, rng })
  let continuous = opening.state
  let saved = JSON.stringify(opening.state)
  const history = [...opening.events]
  const commands = [{ type: 'basic' }, { type: 'swap', petInstanceId: 'p2' }, { type: 'basic' }]
  for (const command of commands) {
    const restored = JSON.parse(saved)
    const left = duel.submitPlayerAction(continuous, command, config, rng)
    const right = duel.submitPlayerAction(restored, command, config, duel.restoreSeededRandom(seed, restored.rngCursor))
    expect(left.ok).toBe(true)
    expect(right).toEqual(left)
    history.push(...right.events)
    expect(history.map(event => event.seq)).toEqual(history.map((_, i) => i + 1))
    expect(right.state.eventCursor).toBe(history.length)
    expect(right.state.log).toEqual(history)
    saved = JSON.stringify(right.state)
    continuous = left.state
  }
})

it('rejects invalid and post-finish commands without advancing state or randomness', () => {
  const config = cloneConfig()
  const rng = duel.createSeededRandom(42)
  const { state } = duel.createBattle({ battleId: 'finish-replay', teams: demoTeams(), config, rng })
  state.turn = config.rules.maxTurns
  const finished = duel.submitPlayerAction(state, { type: 'basic' }, config, rng)
  expect(finished.ok).toBe(true)
  expect(finished.state.status).toBe('finished')
  for (const [input, code] of [[state, 'SKILL_NOT_OWNED'], [finished.state, 'BATTLE_FINISHED']]) {
    const before = JSON.stringify(input)
    const result = duel.submitPlayerAction(input, { type: 'skill', skillId: 'absent' }, config, () => { throw new Error('unexpected draw') })
    expect(result).toMatchObject({ ok: false, code, events: [] })
    expect(result.state).toBe(input)
    duel.getPublicState(input)
    expect(JSON.stringify(input)).toBe(before)
  }
})

it('removes nested private keys and preserves equal-valued public fields', () => {
  const { state } = duel.createBattle({ battleId: 'view', teams: demoTeams(), config: cloneConfig(), rng: duel.createSeededRandom(42) })
  state.environment.current = { key: 'demo', params: { items: [{ seed: 42, rngCursor: 42, log: [42], visible: 42 }] } }
  const before = JSON.stringify(state)
  const view = duel.getPublicState(state)
  expect(view.environment.current.params.items).toEqual([{ visible: 42 }])
  expect(view).not.toHaveProperty('rngCursor')
  expect(view).not.toHaveProperty('log')
  expect(JSON.stringify(state)).toBe(before)
})
