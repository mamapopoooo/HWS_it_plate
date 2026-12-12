import { expect, it } from 'vitest'
import { applyEnvironmentAtomically, forecastEnvironment, prepareEnvironment } from '../environments.js'
import { cloneConfig, demoTeams, sequenceRng } from './fixtures.js'
import { createInitialState } from '../state.js'

function setup() {
  const config = cloneConfig()
  const state = createInitialState({ battleId: 'demo-forecast', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  state.environment.lastKey = 'thunder'
  return { config, state }
}

it('draws once from the filtered pool', () => {
  const { config, state } = setup()
  const tide = config.environments.find(item => item.key === 'tide')
  config.environments = [config.environments.find(item => item.key === 'thunder'), tide]
  const cursor = state.rngCursor
  const rng = sequenceRng([0])
  const events = []
  forecastEnvironment(state, events, config, rng)
  expect(state.environment.next).toMatchObject(tide)
  expect(state.environment.next).not.toBe(tide)
  expect(events.map(event => event.kind)).toEqual(['environment_forecast'])
  expect(rng.calls()).toBe(1)
  expect(state.rngCursor).toBe(cursor + 1)
})

it('rejects an empty filtered pool before drawing', () => {
  const { config, state } = setup()
  config.environments = config.environments.filter(item => item.key === state.environment.lastKey)
  const cursor = state.rngCursor
  const rng = sequenceRng([])
  const events = []
  expect(() => forecastEnvironment(state, events, config, rng)).toThrow('不连续重复过滤后没有合法境象')
  expect(rng.calls()).toBe(0)
  expect(state.rngCursor).toBe(cursor)
  expect(events).toEqual([])
})

function resonanceSetup() {
  const { config, state } = setup()
  config.environments = [
    { key: 'tide', effect: 'tide', name: 'Tide', params: {} },
    { key: 'resonance', effect: 'resonance', name: 'Resonance', params: {} },
  ]
  config.trigrams = [
    { code: 'z', opposite: 'm' }, { code: 'm', opposite: 'z' },
    { code: 'a', opposite: 'b' }, { code: 'b', opposite: 'a' },
  ]
  return { config, state }
}

it.each([[0, ['m', 'z']], [0.5, ['a', 'b']]])('fixes the resonance pair with second draw %s', (roll, pair) => {
  const { config, state } = resonanceSetup()
  const cursor = state.rngCursor
  const rng = sequenceRng([0.8, roll])
  const events = []
  forecastEnvironment(state, events, config, rng)
  expect(state.environment.next.params.pair).toEqual(pair)
  expect(events[0].environment.params.pair).toEqual(pair)
  expect(config.environments[1].params).toEqual({})
  expect(rng.calls()).toBe(2)
  expect(state.rngCursor).toBe(cursor + 2)
})

it('reports an empty opposite pool before drawing a pair', () => {
  const { config, state } = resonanceSetup()
  config.trigrams = [{ code: 'a', opposite: 'a' }]
  const cursor = state.rngCursor
  const rng = sequenceRng([0.8])
  const events = []
  expect(() => forecastEnvironment(state, events, config, rng)).toThrow('斗法 V1 配置错误：共鸣没有合法对宫')
  expect(rng.calls()).toBe(1)
  expect(state.rngCursor).toBe(cursor + 1)
  expect(state.environment.next).toBeNull()
  expect(events).toEqual([])
})

it.each([[2, 2, 1], [3, 3, 2]])('runs the forecast cycle from turn %i for %i active and %i gap turns', (first, active, gap) => {
  const { config, state } = resonanceSetup()
  Object.assign(config.rules.environment, { firstForecastTurn: first, activeTurns: active, gapTurns: gap })
  const cursor = state.rngCursor
  const rng = sequenceRng([0.8, 0.5, 0])
  const step = (turn, kinds, draws) => {
    state.turn = turn
    const events = []
    prepareEnvironment(state, events, config, rng)
    expect(events.map(event => [event.side, event.kind, event.value])).toEqual(kinds.map(kind => ['system', kind, 0]))
    expect(rng.calls()).toBe(draws)
    expect(state.rngCursor).toBe(cursor + draws)
    return events
  }
  for (let turn = 1; turn < first; turn++) step(turn, [], 0)
  const [forecast] = step(first, ['environment_forecast'], 2)
  expect(forecast.environment).toMatchObject({ startTurn: first + 1, endTurn: first + active, params: { pair: ['a', 'b'] } })
  step(first, [], 2)
  expect(state.environment.next).toEqual(forecast.environment)
  expect(state.environment.current).toBeNull()
  const [start] = step(first + 1, ['environment_start'], 2)
  expect(start.environment).toEqual(forecast.environment)
  expect(state.environment.current).toEqual(forecast.environment)
  expect(state.environment.next).toBeNull()
  for (let turn = first + 2; turn <= first + active; turn++) {
    step(turn, [], 2)
    expect(state.environment.current).toEqual(forecast.environment)
  }
  const nextForecast = first + active + gap
  for (let turn = first + active + 1; turn <= nextForecast; turn++) {
    const kinds = []
    if (turn === first + active + 1) kinds.push('environment_end')
    if (turn === nextForecast) kinds.push('environment_forecast')
    const events = step(turn, kinds, turn === nextForecast ? 3 : 2)
    if (kinds.includes('environment_end')) expect(events[0].environment).toEqual(forecast.environment)
    expect(state.environment.current).toBeNull()
    expect(state.environment.lastKey).toBe('resonance')
  }
  expect(state.environment.next).toMatchObject({ key: 'tide', startTurn: nextForecast + 1 })
})

it('resolves both thunder hits before publishing either KO', () => {
  const { state, config } = setup()
  state.environment.current = { effect: 'thunder', params: { maxHpPercent: 10 } }
  const player = state.teams.player.pets[0]
  const enemy = state.teams.enemy.pets[0]
  for (const team of Object.values(state.teams)) {
    for (const reserve of team.pets.slice(1)) reserve.hp = 0
  }
  Object.assign(player, { hp: 8, maxHp: 105 })
  player.shield.value = 3
  enemy.hp = 1
  const events = []
  const hpAtFirstEvent = []
  const push = events.push.bind(events)
  events.push = (...items) => {
    if (!events.length) hpAtFirstEvent.push(player.hp, enemy.hp)
    return push(...items)
  }
  applyEnvironmentAtomically(state, events, { player: false, enemy: false }, config)
  expect(hpAtFirstEvent).toEqual([0, 0])
  expect(player.shield.value).toBe(0)
  expect(events.map(e => [e.kind, e.value, e.side, e.targetSide, e.targetPetInstanceId])).toEqual([
    ['shield_absorb', 3, 'system', 'player', player.instanceId],
    ['environment_damage', 8, 'system', 'player', player.instanceId],
    ['ko', 0, 'system', 'player', player.instanceId],
    ['environment_damage', 1, 'system', 'enemy', enemy.instanceId],
    ['ko', 0, 'system', 'enemy', enemy.instanceId],
  ])
  expect([state.teams.player.activeIndex, state.teams.enemy.activeIndex, state.winner, state.result]).toEqual([null, null, null, null])
})

it.each(['swap', 'empty'])('skips the %s side while the opposing shield absorbs thunder', mode => {
  const { state, config } = setup()
  state.environment.current = { effect: 'thunder', params: { maxHpPercent: 8 } }
  if (mode === 'empty') state.teams.player.activeIndex = null
  const playerBefore = JSON.stringify(state.teams.player)
  const enemy = state.teams.enemy.pets[0]
  enemy.maxHp = 100
  enemy.shield.value = 10
  const hp = enemy.hp
  const events = []
  applyEnvironmentAtomically(state, events, { player: mode === 'swap', enemy: false }, config)
  expect(JSON.stringify(state.teams.player)).toBe(playerBefore)
  expect([enemy.shield.value, enemy.hp]).toEqual([2, hp])
  expect(events.map(e => [e.targetSide, e.kind, e.value])).toEqual([
    ['enemy', 'shield_absorb', 8], ['enemy', 'environment_damage', 0],
  ])
})

it.each([null, { effect: 'tide' }, { effect: 'resonance' }])('leaves state untouched outside thunder (%j)', current => {
  const { state, config } = setup()
  state.environment.current = current
  const before = JSON.stringify(state)
  const events = []
  applyEnvironmentAtomically(state, events, { player: false, enemy: false }, config)
  expect(JSON.stringify(state)).toBe(before)
  expect(events).toEqual([])
})
