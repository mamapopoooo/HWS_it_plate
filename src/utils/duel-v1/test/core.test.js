import { expect, it } from 'vitest'
import { submitPlayerAction, createBattle, finishReplacementsOrTurn, startNextTurn, advanceDurations, finishAtTurnLimit, finishIfWiped, executeAction, orderedActions, replacePet, validatePlayerAction } from '../core.js'
import { createInitialState } from '../state.js'
import { cloneConfig, demoTeams, sequenceRng } from './fixtures.js'

it.each([[3, null], [2, 'ENERGY_INSUFFICIENT']])('preflights the same cost-3 skill with %i energy', (energy, expected) => {
  const config = cloneConfig()
  const rng = sequenceRng([0.2])
  const state = createInitialState({ battleId: 'demo-preflight', teams: demoTeams(), config, rng })
  state.phase = 'awaiting_player'
  const team = state.teams.player
  const skill = team.pets[team.activeIndex].skills[0]
  Object.assign(skill, { cost: 3, remainingCooldown: 0 })
  team.energy = energy
  const before = JSON.stringify(state)
  const calls = rng.calls()
  expect(validatePlayerAction(state, { type: 'skill', skillId: skill.id }, config)).toBe(expected)
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(calls)
})

function setupPreflight() {
  const config = cloneConfig()
  const rng = sequenceRng([0.2])
  const state = createInitialState({ battleId: 'demo-action', teams: demoTeams(), config, rng })
  state.phase = 'awaiting_player'
  function check(action, expected) {
    const configBefore = JSON.stringify(config)
    const before = JSON.stringify(state)
    const calls = rng.calls()
    expect(validatePlayerAction(state, action, config)).toBe(expected)
    expect(JSON.stringify(state)).toBe(before)
    expect(JSON.stringify(config)).toBe(configBefore)
    expect(rng.calls()).toBe(calls)
  }
  return { state, config, team: state.teams.player, check }
}

it.each([
  [0, 3, true, null],
  [1, 3, true, 'SKILL_COOLDOWN'],
  [1, 2, true, 'SKILL_COOLDOWN'],
  [0, 3, false, 'SKILL_NOT_OWNED'],
])('checks cooldown %i, energy %i and ownership %s', (cooldown, energy, owned, expected) => {
  const { team, check } = setupPreflight()
  const skill = team.pets[team.activeIndex].skills[0]
  Object.assign(skill, { cost: 3, remainingCooldown: cooldown })
  team.energy = energy
  check({ type: 'skill', skillId: owned ? skill.id : 'unowned-demo' }, expected)
})

it.each([
  [1, null], [3, 'PET_NOT_FOUND'], [2, 'PET_DEFEATED'], [0, 'ALREADY_ACTIVE'],
])('checks voluntary swap target at fixture index %i', (index, expected) => {
  const { team, check } = setupPreflight()
  team.pets[2].hp = 0
  check({ type: 'swap', petInstanceId: team.pets[index]?.instanceId ?? 'absent-demo' }, expected)
})

function setupReplacement() {
  const fixture = setupPreflight()
  fixture.state.phase = 'awaiting_replacement'
  fixture.team.pets[fixture.team.activeIndex].hp = 0
  fixture.team.activeIndex = null
  return fixture
}

it('allows basic and rejects replace in the normal phase', () => {
  const { team, check } = setupPreflight()
  check({ type: 'replace', petInstanceId: team.pets[1].instanceId }, 'INVALID_ACTION')
  check({ type: 'basic' }, null)
})

it.each([[1, null], [0, 'PET_DEFEATED'], [3, 'PET_NOT_FOUND']])('checks forced replacement target %i', (index, expected) => {
  const { team, check } = setupReplacement()
  check({ type: 'replace', petInstanceId: team.pets[index]?.instanceId ?? 'missing-demo' }, expected)
})

it.each(['basic', 'skill', 'swap'])('requires replacement instead of %s', type => {
  setupReplacement().check({ type }, 'REPLACEMENT_REQUIRED')
})

it('validates state and configuration before accepting a replacement', () => {
  const { state, config, team, check } = setupReplacement()
  const action = { type: 'replace', petInstanceId: team.pets[1].instanceId }
  config.environments = []
  check(action, 'CONFIG_INVALID')
  state.teams.enemy.activeIndex = 8
  check(action, 'STATE_INVALID')
})

it('promotes a living reserve and records its index and identity', () => {
  const { state, team } = setupReplacement()
  const events = []
  const id = team.pets[2].instanceId
  replacePet(state, events, 'player', id)
  expect(team.activeIndex).toBe(2)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ side: 'player', kind: 'replace', value: 2, targetSide: 'player', targetPetInstanceId: id })
  expect(state.log).toEqual(events)
})

it.each(['dead', 'absent', 'opponent'])('rejects %s replacement atomically', which => {
  const { state, team } = setupReplacement()
  const ids = { dead: team.pets[0].instanceId, absent: 'missing-demo', opponent: state.teams.enemy.pets[1].instanceId }
  const events = []
  const before = JSON.stringify(state)
  expect(() => replacePet(state, events, 'player', ids[which])).toThrow('非法补位')
  expect(JSON.stringify(state)).toBe(before)
  expect(events).toEqual([])
})

it.each([
  ['basic', 'basic', 10, 20, null, 'player', ['enemy', 'player']],
  ['basic', 'basic', 10, 20, 'wind', 'enemy', ['player', 'enemy']],
  ['first', 'basic', 10, 20, null, 'enemy', ['player', 'enemy']],
  ['basic', 'first', 10, 20, 'wind', 'player', ['enemy', 'player']],
  ['first', 'first', 10, 20, 'wind', 'player', ['enemy', 'player']],
  ['basic', 'basic', 20, 20, 'wind', 'enemy', ['enemy', 'player']],
  ['first', 'first', 20, 20, null, 'player', ['player', 'enemy']],
  ['swap', 'basic', 20, 10, null, 'player', ['enemy']],
  ['basic', 'unavailable', 10, 20, null, 'enemy', ['player']],
])('orders %s/%s at %i/%i in %s with tie side %s', (left, right, leftSpeed, rightSpeed, effect, tieSide, expected) => {
  const { state } = setupPreflight()
  state.environment.current = effect ? { effect } : null
  state.tieBreakSide = tieSide
  for (const [side, type, speed] of [['player', left, leftSpeed], ['enemy', right, rightSpeed]]) {
    const actor = state.teams[side].pets[0]
    actor.spd = speed
    actor.skills[0].effectCode = 'first_strike'
    state.intents[side] = type === 'first' ? { type: 'skill', skillId: actor.skills[0].id } : { type }
  }
  const before = JSON.stringify(state)
  const entries = orderedActions(state)
  expect(entries.map(entry => entry.side)).toEqual(expected)
  for (const entry of entries) {
    expect(entry.actor).toBe(state.teams[entry.side].pets[0])
    expect(entry.action).toBe(state.intents[entry.side])
  }
  expect(JSON.stringify(state)).toBe(before)
})

function setupExecution() {
  const { state, config, team } = setupPreflight()
  const actor = team.pets[0]
  const enemy = state.teams.enemy
  const target = enemy.pets[0]
  Object.assign(actor, { baseAtk: 40, trigram: 'all', hp: 50, maxHp: 100 })
  Object.assign(target, { hp: 100, maxHp: 100, baseDef: 0 })
  team.energy = 5
  const skill = actor.skills[0]
  Object.assign(skill, { effectCode: 'damage_single', cost: 2, cooldown: 3, remainingCooldown: 0, params: { power: 50 } })
  config.rules.basicAttack.power = 75
  const entry = { side: 'player', actor, action: { type: 'skill', skillId: skill.id } }
  const rng = sequenceRng([0.99, 0.99])
  const events = []
  const run = () => executeAction(state, events, entry, config, rng)
  return { team, enemy, actor, target, skill, entry, events, rng, run }
}

it.each(['dead', 'vacant', 'left', 'stunned', 'empty target', 'unavailable'])('skips execution for %s', reason => {
  const { team, enemy, actor, target, skill, entry, events, rng, run } = setupExecution()
  if (reason === 'dead') actor.hp = 0
  if (reason === 'vacant') team.activeIndex = null
  if (reason === 'left') team.activeIndex = 1
  if (reason === 'stunned') actor.stunCharges = 1
  if (reason === 'empty target') enemy.activeIndex = null
  if (reason === 'unavailable') entry.action = { type: 'unavailable', reason: 'demo' }
  run()
  const kind = reason === 'stunned' ? 'stun_skip' : reason === 'unavailable' ? 'action_unavailable' : 'action_cancelled'
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ side: 'player', kind, value: 0, targetSide: reason === 'empty target' ? 'enemy' : 'player' })
  expect([actor.stunCharges, team.energy, skill.remainingCooldown, target.hp, rng.calls()]).toEqual([0, 5, 0, 100, 0])
})

it.each([['basic', 30, 5, 0], ['skill', 20, 3, 3]])('executes %s once', (type, damage, energy, cooldown) => {
  const { team, target, skill, entry, events, rng, run } = setupExecution()
  if (type === 'basic') entry.action = { type }
  run()
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'hit', value: damage, side: 'player', targetPetInstanceId: target.instanceId })
  expect([target.hp, team.energy, skill.remainingCooldown, rng.calls()]).toEqual([100 - damage, energy, cooldown, 2])
})

it.each([['heal_pct', 'heal'], ['shield_pct', 'shield_gain'], ['buff_stat', 'buff']])('executes %s with no opposing active pet', (effectCode, kind) => {
  const { team, enemy, actor, skill, events, rng, run } = setupExecution()
  enemy.activeIndex = null
  Object.assign(skill, { effectCode, params: { stat: 'atk', ratio: 10, turns: 2 } })
  run()
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind, value: 10, targetSide: 'player', targetPetInstanceId: actor.instanceId })
  expect([team.energy, skill.remainingCooldown, rng.calls()]).toEqual([3, 3, 0])
  if (kind === 'heal') expect(actor.hp).toBe(60)
  if (kind === 'shield_gain') expect(actor.shield).toEqual({ value: 10, turns: 2 })
  if (kind === 'buff') expect(actor.atkBuff).toEqual({ ratio: 0.1, turns: 2 })
})

it('rejects an unknown locked skill before paying', () => {
  const { entry, team, skill, events, rng, run } = setupExecution()
  entry.action.skillId = 'missing-demo'
  expect(run).toThrow('锁定技能不在当前主战宠技能列表')
  expect([team.energy, skill.remainingCooldown, rng.calls(), events.length]).toEqual([5, 0, 0, 0])
})

it('regenerates both teams and advances every pet timer exactly once', () => {
  const { state, config } = setupPreflight()
  Object.assign(config.rules.energy, { max: 8, regen: 3 })
  state.teams.player.energy = 7
  state.teams.enemy.energy = 2
  for (const team of Object.values(state.teams)) {
    team.pets.forEach((pet, i) => {
      pet.skills.forEach(skill => { skill.remainingCooldown = i })
      pet.shield = { value: 9, turns: i + 1 }
      pet.atkBuff = { ratio: 0.3, turns: i + 1 }
      pet.burn = { damage: 2, turns: i + 1, sourceSide: 'player', sourcePetInstanceId: 'demo' }
    })
  }
  advanceDurations(state, config)
  expect([state.teams.player.energy, state.teams.enemy.energy]).toEqual([8, 5])
  for (const team of Object.values(state.teams)) {
    team.pets.forEach((pet, i) => {
      for (const skill of pet.skills) expect(skill.remainingCooldown).toBe(Math.max(0, i - 1))
      expect(pet.shield).toEqual({ value: i ? 9 : 0, turns: i })
      expect(pet.atkBuff).toEqual({ ratio: i ? 0.3 : 0, turns: i })
      expect(pet.burn).toEqual(i ? { damage: 2, turns: i, sourceSide: 'player', sourcePetInstanceId: 'demo' } : null)
    })
  }
})

it.each([
  ['wipe', [0, 0, 0], [0, 0, 0], null],
  ['wipe', [0, 1, 0], [0, 0, 0], 'player'],
  ['wipe', [0, 0, 0], [0, 0, 1], 'enemy'],
  ['turn_limit', [1, 1, 0], [100, 0, 0], 'player'],
  ['turn_limit', [45, 0, 0], [60, 0, 0], 'player'],
  ['turn_limit', [20, 0, 0], [60, 0, 0], 'enemy'],
  ['turn_limit', [30, 0, 0], [60, 0, 0], null],
])('finishes %s for HP %j versus %j', (reason, playerHp, enemyHp, winner) => {
  const { state } = setupPreflight()
  for (const [side, hp, maxHp] of [['player', playerHp, 50], ['enemy', enemyHp, 100]]) {
    const team = state.teams[side]
    team.pets.forEach((pet, i) => Object.assign(pet, { hp: hp[i], maxHp }))
    state.intents[side] = { type: 'basic' }
  }
  state.pendingReplacement = 'player'
  const events = []
  if (reason === 'wipe') expect(finishIfWiped(state, events)).toBe(true)
  else finishAtTurnLimit(state, events)
  expect(state).toMatchObject({ status: 'finished', phase: 'finished', winner, result: { reason, winner },
    pendingReplacement: null, intents: { player: null, enemy: null } })
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'battle_end', side: 'system', phase: 'finished', value: 0, reason, winner })
  expect(state.log).toEqual(events)
})

it('leaves an ongoing battle untouched when each team has a survivor', () => {
  const { state } = setupPreflight()
  const before = JSON.stringify(state)
  const events = []
  expect(finishIfWiped(state, events)).toBe(false)
  expect(JSON.stringify(state)).toBe(before)
  expect(events).toEqual([])
})

it('locks exactly one opening intent without forecasting', () => {
  const config = cloneConfig()
  config.rules.environment.firstForecastTurn = 1
  const rng = sequenceRng([0.2, 0.8])
  const { state, events } = createBattle({ battleId: 'demo-opening', teams: demoTeams(), config, rng })
  expect(state).toMatchObject({ turn: 1, phase: 'awaiting_player', environment: { next: null, current: null } })
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'intent', side: 'enemy', phase: 'ai_intent', turn: 1, intent: state.intents.enemy })
  expect(events[0].intent).not.toBe(state.intents.enemy)
  expect(state.log).toEqual(events)
  expect(state.rngCursor).toBe(rng.calls())
})

it('replaces the enemy immediately and waits for the player before forecasting or locking', () => {
  const { state, config, team } = setupReplacement()
  const enemy = state.teams.enemy
  enemy.pets[0].hp = 0
  enemy.activeIndex = null
  const incoming = enemy.pets[1]
  incoming.hp = incoming.maxHp
  incoming.skills = []
  incoming.trigram = 'all'
  enemy.pets[2].hp = 1
  enemy.pets[2].trigram = 'all'
  state.intents.player = { type: 'basic' }
  config.rules.environment.firstForecastTurn = 2
  config.environments = [config.environments.find(item => item.effect === 'thunder')]
  const events = []
  const rng = sequenceRng([0])
  const cursor = state.rngCursor
  finishReplacementsOrTurn(state, events, config, rng)
  expect(state).toMatchObject({ turn: 1, phase: 'awaiting_replacement', pendingReplacement: 'player', rngCursor: cursor })
  expect(enemy.activeIndex).toBe(1)
  expect(team.activeIndex).toBeNull()
  expect(events.map(e => [e.kind, e.side])).toEqual([['replace', 'enemy']])
  expect(rng.calls()).toBe(0)

  replacePet(state, events, 'player', team.pets[1].instanceId)
  startNextTurn(state, events, config, rng)
  expect(state).toMatchObject({ turn: 2, phase: 'awaiting_player', pendingReplacement: null, rngCursor: cursor + 1,
    intents: { player: null, enemy: { type: 'swap', petInstanceId: enemy.pets[2].instanceId, score: 500 } } })
  expect(rng.calls()).toBe(1)
  expect(events.map(e => [e.kind, e.phase, e.turn])).toEqual([
    ['replace', 'replacement', 1], ['replace', 'awaiting_replacement', 1],
    ['environment_forecast', 'round_start', 2], ['intent', 'ai_intent', 2],
  ])
})

it('starts the next turn directly when neither side needs replacement', () => {
  const { state, config } = setupPreflight()
  const events = []
  finishReplacementsOrTurn(state, events, config, sequenceRng([0]))
  expect(state).toMatchObject({ turn: 2, phase: 'awaiting_player', pendingReplacement: null })
  expect(events.map(e => e.kind)).toEqual(['environment_forecast', 'intent'])
})

it('rejects an unaffordable submission before cloning or drawing', () => {
  const { state, config, team } = setupPreflight()
  const skill = team.pets[0].skills[0]
  Object.assign(skill, { cost: 3, remainingCooldown: 0 })
  team.energy = 2
  state.intents.enemy = { type: 'basic' }
  const before = JSON.stringify(state)
  const rng = sequenceRng([])
  const result = submitPlayerAction(state, { type: 'skill', skillId: skill.id }, config, rng)
  expect(result).toEqual({ ok: false, code: 'ENERGY_INSUFFICIENT', state, events: [] })
  expect(result.state).toBe(state)
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(0)
})

it.each(['environment', 'dot'])('finishes only after both sides take lethal %s damage', phase => {
  const { state, config } = setupPreflight()
  state.intents.enemy = { type: 'basic' }
  for (const [side, team] of Object.entries(state.teams)) {
    const actor = team.pets[0]
    actor.hp = 1
    actor.stunCharges = 1
    for (const pet of team.pets.slice(1)) pet.hp = 0
    const other = side === 'player' ? 'enemy' : 'player'
    actor.burn = { damage: 1, turns: 1, sourceSide: other, sourcePetInstanceId: state.teams[other].pets[0].instanceId }
  }
  if (phase === 'environment') state.environment.current = { effect: 'thunder', params: { maxHpPercent: 100 } }
  const before = JSON.stringify(state)
  const rng = sequenceRng([])
  const result = submitPlayerAction(state, { type: 'basic' }, config, rng)
  expect(result.ok).toBe(true)
  expect(result.state).not.toBe(state)
  expect(JSON.stringify(state)).toBe(before)
  expect(result.state).toMatchObject({ turn: 1, actionCursor: 1, result: { reason: 'wipe', winner: null } })
  const damage = phase === 'environment' ? 'environment_damage' : 'burn'
  expect(result.events.map(e => e.kind)).toEqual(['stun_skip', 'stun_skip', damage, 'ko', damage, 'ko', 'battle_end'])
  expect(result.events.filter(e => e.kind === 'ko').map(e => [e.targetSide, e.phase])).toEqual([['player', phase], ['enemy', phase]])
  expect(rng.calls()).toBe(0)
})

it.each([false, true])('gates player replacement after DOT with limit=%s', atLimit => {
  const { state, config, team } = setupPreflight()
  if (atLimit) state.turn = config.rules.maxTurns
  state.intents.enemy = { type: 'swap', petInstanceId: state.teams.enemy.pets[1].instanceId }
  const actor = team.pets[0]
  actor.hp = 1
  actor.stunCharges = 1
  actor.burn = { damage: 2, turns: 2, sourceSide: 'enemy', sourcePetInstanceId: state.teams.enemy.pets[0].instanceId }
  team.energy = 0
  const rng = sequenceRng([0.2])
  const result = submitPlayerAction(state, { type: 'basic' }, config, rng)
  expect(result.ok).toBe(true)
  expect(result.events.slice(0, 4).map(e => e.kind)).toEqual(['swap', 'stun_skip', 'burn', 'ko'])
  expect(result.state.turn).toBe(state.turn)
  expect(rng.calls()).toBe(0)
  if (atLimit) {
    expect(result.state.result).toEqual({ reason: 'turn_limit', winner: 'enemy' })
    expect(result.events.slice(4).map(e => e.kind)).toEqual(['battle_end'])
    expect(result.state.teams.player.energy).toBe(0)
    expect(result.state.teams.player.pets[0].burn.turns).toBe(2)
    return
  }
  expect(result.state.phase).toBe('awaiting_replacement')
  const energy = result.state.teams.player.energy
  expect(energy).toBe(config.rules.energy.regen)
  const replaced = submitPlayerAction(result.state, { type: 'replace', petInstanceId: team.pets[2].instanceId }, config, rng)
  expect(replaced.ok).toBe(true)
  expect(replaced.state).toMatchObject({ turn: 2, actionCursor: 2, phase: 'awaiting_player', pendingReplacement: null })
  expect(replaced.state.teams.player.activeIndex).toBe(2)
  expect(replaced.state.teams.player.energy).toBe(energy)
  expect(replaced.events.map(e => e.kind)).toEqual(['replace', 'environment_forecast', 'intent'])
  expect(result.state.teams.player.activeIndex).toBeNull()
})

function restoredOpening(config) {
  const { state } = createBattle({ battleId: 'restore-demo', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  return JSON.parse(JSON.stringify(state))
}

it.each([
  'unknown swap', 'active swap', 'dead swap', 'opposing swap', 'unknown skill',
  'cooling skill', 'unaffordable skill', 'missing enemy active', 'missing player active',
  'missing intent', 'unknown intent', 'replacement with active player', 'replacement without enemy',
])('atomically rejects restored state: %s', scenario => {
  const config = cloneConfig()
  const state = restoredOpening(config)
  const { enemy, player } = state.teams
  const skill = enemy.pets[0].skills[0]
  state.intents.enemy = { type: 'skill', skillId: skill.id }
  let action = { type: 'basic' }
  if (scenario.endsWith('swap')) {
    const ids = { 'unknown swap': 'missing', 'active swap': enemy.pets[0].instanceId,
      'dead swap': enemy.pets[1].instanceId, 'opposing swap': player.pets[1].instanceId }
    if (scenario === 'dead swap') enemy.pets[1].hp = 0
    state.intents.enemy = { type: 'swap', petInstanceId: ids[scenario] }
  }
  if (scenario === 'unknown skill') state.intents.enemy.skillId = 'missing'
  if (scenario === 'cooling skill') skill.remainingCooldown = 1
  if (scenario === 'unaffordable skill') skill.cost = enemy.energy + 1
  if (scenario === 'missing enemy active') enemy.activeIndex = null
  if (scenario === 'missing player active') player.activeIndex = null
  if (scenario === 'missing intent') state.intents.enemy = null
  if (scenario === 'unknown intent') state.intents.enemy = { type: 'other' }
  if (scenario.startsWith('replacement')) {
    state.phase = 'awaiting_replacement'
    state.pendingReplacement = 'player'
    action = { type: 'replace', petInstanceId: player.pets[1].instanceId }
    if (scenario === 'replacement without enemy') {
      player.activeIndex = null
      player.pets[0].hp = 0
      enemy.activeIndex = null
    }
  }
  const before = JSON.stringify(state)
  const rng = sequenceRng([0.99])
  const result = submitPlayerAction(state, action, config, rng)
  expect(result).toMatchObject({ ok: false, code: 'STATE_INVALID', events: [] })
  expect(result.state).toBe(state)
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(0)
})

it('restores a replacement gate after the locked enemy swap already happened', () => {
  const config = cloneConfig()
  const state = restoredOpening(config)
  const player = state.teams.player
  player.pets[0].hp = 1
  player.pets[0].stunCharges = 1
  player.pets[0].burn = { turns: 2, damage: 1, sourceSide: 'enemy', sourcePetInstanceId: state.teams.enemy.pets[0].instanceId }
  const id = state.teams.enemy.pets[1].instanceId
  state.intents.enemy = { type: 'swap', petInstanceId: id }
  const round = submitPlayerAction(state, { type: 'basic' }, config, sequenceRng([]))
  expect(round.state.phase).toBe('awaiting_replacement')
  const gate = JSON.parse(JSON.stringify(round.state))
  expect(gate.teams.enemy.pets[gate.teams.enemy.activeIndex].instanceId).toBe(id)
  expect(submitPlayerAction(gate, { type: 'basic' }, config, sequenceRng([])).code).toBe('REPLACEMENT_REQUIRED')
  const resumed = submitPlayerAction(gate, { type: 'replace', petInstanceId: player.pets[1].instanceId }, config, sequenceRng([0.2]))
  expect(resumed.ok).toBe(true)
  expect(resumed.state).toMatchObject({ turn: 2, phase: 'awaiting_player' })
})
