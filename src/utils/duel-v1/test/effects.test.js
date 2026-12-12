import { expect, it } from 'vitest'
import { applySkillEffect, applyDamage, applyFixedDamage, coefficientAgainst, markDefeated, selectAoeTargets, tickBurnsAtomically } from '../effects.js'
import { createInitialState } from '../state.js'
import { cloneConfig, demoTeams, sequenceRng } from './fixtures.js'

const config = cloneConfig()
config.rules.damage.oppositeCoefficient = 1.25
config.rules.environment.resonanceCoefficient = 1.75
const resonance = { effect: 'resonance', params: { pair: ['qian', 'kun'] } }

it.each([
  ['all', 'kun', resonance, 1],
  ['qian', 'all', resonance, 1],
  ['qian', 'li', null, 1],
  ['qian', 'kun', null, 1.25],
  ['kan', 'li', resonance, 1.25],
  ['qian', 'kun', resonance, 1.75],
  ['kun', 'qian', resonance, 1.75],
  ['kan,qian', 'kun', resonance, 1.75],
  ['qian', 'kun,li', resonance, 1],
])('%s 对 %s 在 %j 下取系数 %s', (attacker, defender, environment, expected) => {
  expect(coefficientAgainst(attacker, defender, config, environment)).toBe(expected)
})

it.each([
  ['存活主战', 0, 1, 0, 0],
  ['倒下主战', 0, 0, null, 1],
  ['倒下后备', 2, 0, 0, 1],
])('%s 的索引和 KO 记录', (_label, index, hp, activeIndex, count) => {
  const state = createInitialState({ battleId: 'demo-ko', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const events = []
  const target = state.teams.enemy.pets[index]
  target.hp = hp
  markDefeated(state, events, 'enemy', target, 'player')
  markDefeated(state, events, 'enemy', target, 'player')
  expect(state.teams.enemy.activeIndex).toBe(activeIndex)
  expect(state.teams.player.activeIndex).toBe(0)
  expect(events).toHaveLength(count)
  expect(state.log).toEqual(events)
  expect(state.eventCursor).toBe(count)
  if (count) {
    expect(events[0]).toMatchObject({ kind: 'ko', seq: 1, value: 0, side: 'player', targetSide: 'enemy', targetPetInstanceId: target.instanceId })
  }
})

it.each([
  ['护盾全吸收', 8, 5, 5, 0, ['shield_absorb', 'damage']],
  ['护盾部分吸收', 3, 7, 3, 4, ['shield_absorb', 'damage']],
  ['破盾后过量伤害', 3, 20, 3, 10, ['shield_absorb', 'damage', 'ko']],
  ['无盾恰好致死', 0, 10, 0, 10, ['damage', 'ko']],
])('%s 时结算固定伤害', (_label, shield, amount, absorbed, hpLoss, kinds) => {
  const state = createInitialState({ battleId: 'demo-fixed', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const target = state.teams.enemy.pets[0]
  target.hp = 10
  target.shield.value = shield
  const events = []
  const result = applyFixedDamage(state, events, { side: 'player', targetSide: 'enemy', target, amount, kind: 'damage' })
  expect(result).toEqual({ absorbed, hpLoss })
  expect(target.shield.value).toBe(shield - absorbed)
  expect(target.hp).toBe(10 - hpLoss)
  expect(events.map((event) => event.kind)).toEqual(kinds)
  const values = { shield_absorb: absorbed, damage: hpLoss, ko: 0 }
  for (const event of events) {
    expect(event).toMatchObject({ side: 'player', targetSide: 'enemy', targetPetInstanceId: target.instanceId, value: values[event.kind] })
  }
})

it.each([
  ['player', 'enemy', 0],
  ['enemy', 'player', 0.3749],
])('行动方 %s 对 %s 抽到 %s 时只记录一次落空', (side, targetSide, roll) => {
  const config = cloneConfig()
  config.rules.damage.missChance = 0.375
  const state = createInitialState({ battleId: 'demo-miss', teams: demoTeams(), config, rng: sequenceRng([0.9]) })
  const actor = state.teams[side].pets[0]
  const target = state.teams[targetSide].pets[0]
  target.shield = { value: 8, turns: 2 }
  const hp = target.hp
  const cursor = state.rngCursor
  const rng = sequenceRng([roll])
  const events = []
  expect(applyDamage(state, events, { side, actor, target, power: 50 }, config, rng)).toEqual({ hit: false, hpLoss: 0 })
  expect(rng.calls()).toBe(1)
  expect(state.rngCursor).toBe(cursor + 1)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ side, targetSide, targetPetInstanceId: target.instanceId, kind: 'miss', value: 0 })
  expect(state.log).toEqual(events)
  expect(target.hp).toBe(hp)
  expect(target.shield).toEqual({ value: 8, turns: 2 })
})

it('两次抽样等于各自阈值时普通命中，四舍五入后先扣盾再扣血', () => {
  const config = cloneConfig()
  config.rules.damage.missChance = 0.375
  config.rules.damage.critChance = 0.25
  config.rules.damage.oppositeCoefficient = 1.25
  const state = createInitialState({ battleId: 'demo-hit', teams: demoTeams(), config, rng: sequenceRng([0.9]) })
  const actor = state.teams.enemy.pets[0]
  const target = state.teams.player.pets[0]
  Object.assign(actor, { trigram: 'qian', baseAtk: 21, atkBuff: { ratio: 0.2, turns: 1 } })
  Object.assign(target, { trigram: 'kun', baseDef: 20, hp: 30, shield: { value: 3, turns: 1 } })
  const events = []
  const rng = sequenceRng([0.375, 0.25])
  const cursor = state.rngCursor
  const result = applyDamage(state, events, { side: 'enemy', actor, target, power: 60 }, config, rng)
  // 21 × 1.2 × 0.6 × 1.25 / 1.2 = 15.75，取整为 16。
  expect(result).toEqual({ hit: true, absorbed: 3, hpLoss: 13 })
  expect(target.shield.value).toBe(0)
  expect(target.hp).toBe(17)
  expect(events.map((event) => event.kind)).toEqual(['shield_absorb', 'hit'])
  expect(events[1]).toMatchObject({ side: 'enemy', targetSide: 'player', targetPetInstanceId: target.instanceId, value: 13 })
  expect(state.rngCursor).toBe(cursor + 2)
  expect(rng.calls()).toBe(2)
})

it('暴击倍率先乘后取整，复用护盾结算且仅抽样两次', () => {
  const config = cloneConfig()
  Object.assign(config.rules.damage, { missChance: 0.1, critChance: 0.25, critMultiplier: 2 })
  const state = createInitialState({ battleId: 'demo-crit', teams: demoTeams(), config, rng: sequenceRng([0.9]) })
  const actor = state.teams.player.pets[0]
  const target = state.teams.enemy.pets[0]
  Object.assign(actor, { baseAtk: 21, trigram: 'all' })
  Object.assign(target, { baseDef: 0, hp: 20, shield: { value: 3, turns: 1 } })
  const events = []
  const rng = sequenceRng([0.75, 0.125])
  const cursor = state.rngCursor
  // 21 × 0.5 × 2 = 21；若提前取整则为 22。
  const result = applyDamage(state, events, { side: 'player', actor, target, power: 50 }, config, rng)
  expect(result).toEqual({ hit: true, absorbed: 3, hpLoss: 18 })
  expect(target.hp).toBe(2)
  expect(target.shield.value).toBe(0)
  expect(events.map((event) => event.kind)).toEqual(['shield_absorb', 'crit'])
  expect(events[1]).toMatchObject({ side: 'player', targetSide: 'enemy', targetPetInstanceId: target.instanceId, value: 18 })
  expect(rng.calls()).toBe(2)
  expect(state.rngCursor).toBe(cursor + 2)
})

it.each([
  ['主战优先于靠前的后备', 'player', 1, [], 2, ['e2', 'e1']],
  ['跳过倒下的后备', 'player', 1, [0], 2, ['e2', 'e3']],
  ['仅剩主战', 'player', 1, [0, 2], 2, ['e2']],
  ['单目标取对方主战', 'enemy', 2, [], 1, ['p3']],
  ['等待补位时仅取首只存活后备', 'player', null, [0], 2, ['e2']],
  ['无人存活', 'player', null, [0, 1, 2], 2, []],
])('%s', (_label, side, activeIndex, defeated, limit, expected) => {
  const state = createInitialState({ battleId: 'demo-aoe', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const team = state.teams[side === 'player' ? 'enemy' : 'player']
  team.activeIndex = activeIndex
  for (const index of defeated) team.pets[index].hp = 0
  const selected = selectAoeTargets(state, side, limit)
  expect(selected.map((pet) => pet.instanceId)).toEqual(expected)
})

it('群伤先对主战落空，再命中第一只后备，仅消耗三次抽样', () => {
  const state = createInitialState({ battleId: 'demo-aoe-skill', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const actor = state.teams.player.pets[0]
  const skill = actor.skills.find((entry) => entry.effectCode === 'damage_aoe')
  const [active, reserve, last] = state.teams.enemy.pets
  const hpBefore = state.teams.enemy.pets.map((pet) => pet.hp)
  const playerBefore = state.teams.player.pets.map((pet) => pet.hp)
  const cursor = state.rngCursor
  const rng = sequenceRng([0, 0.99, 0.99])
  const events = []
  applySkillEffect(state, events, { side: 'player', actor, target: active, skill }, config, rng)
  expect(events.map(({ kind, targetPetInstanceId }) => [kind, targetPetInstanceId])).toEqual([
    ['miss', active.instanceId],
    ['hit', reserve.instanceId],
  ])
  expect(events[1].value).toBeGreaterThan(0)
  expect([active.hp, reserve.hp, last.hp]).toEqual([hpBefore[0], hpBefore[1] - events[1].value, hpBefore[2]])
  expect(state.teams.player.pets.map((pet) => pet.hp)).toEqual(playerBefore)
  expect(rng.calls()).toBe(3)
  expect(state.rngCursor).toBe(cursor + 3)
})

it.each([
  ['普通治疗四舍五入', null, 30, 11],
  ['灵潮增加配置的百分点', 'tide', 30, 18],
  ['恢复量以缺失生命封顶', null, 102, 3],
  ['满血时记录零治疗', 'tide', 105, 0],
])('%s', (_label, environment, hp, healed) => {
  const config = cloneConfig()
  config.rules.environment.tideBonusPercent = 7
  const state = createInitialState({ battleId: 'demo-heal', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  state.environment.current = environment ? { effect: environment } : null
  const actor = state.teams.enemy.pets[1]
  Object.assign(actor, { maxHp: 105, hp })
  const skill = { effectCode: 'heal_pct', params: { ratio: 10 } }
  const events = []
  const cursor = state.rngCursor
  const rng = sequenceRng([0.9])
  applySkillEffect(state, events, { side: 'enemy', actor, skill }, config, rng)
  expect(actor.hp).toBe(hp + healed)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'heal', value: healed, side: 'enemy', targetSide: 'enemy', targetPetInstanceId: actor.instanceId })
  expect(state.log).toEqual(events)
  expect(rng.calls()).toBe(0)
  expect(state.rngCursor).toBe(cursor)
})

it.each([
  ['普通护盾四舍五入', null, 3, 2, 11],
  ['灵潮按配置增加百分点后取整', 'tide', 3, 4, 18],
  ['保留较高盾值并刷新持续回合', null, 25, 3, 25],
])('%s', (_label, environment, previous, turns, expected) => {
  const config = cloneConfig()
  config.rules.environment.tideBonusPercent = 7
  const state = createInitialState({ battleId: 'demo-shield', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  state.environment.current = environment ? { effect: environment } : null
  const actor = state.teams.player.pets[0]
  Object.assign(actor, { maxHp: 105, hp: 40, shield: { value: previous, turns: 5 } })
  const skill = { effectCode: 'shield_pct', params: { ratio: 10, turns } }
  const events = []
  const rng = sequenceRng([0.9])
  applySkillEffect(state, events, { side: 'player', actor, skill }, config, rng)
  expect(actor.shield).toEqual({ value: expected, turns })
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'shield_gain', value: expected, side: 'player', targetSide: 'player', targetPetInstanceId: actor.instanceId })
  expect(rng.calls()).toBe(0)
})

it.each([
  [null, 23, 4],
  ['tide', 17, 2],
])('buff_stat replaces attack buff in %s', (environment, ratio, turns) => {
  const config = cloneConfig()
  const state = createInitialState({ battleId: 'demo-buff', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  state.environment.current = environment ? { effect: environment } : null
  const actor = state.teams.enemy.pets[1]
  actor.atkBuff = { ratio: 0.5, turns: 8 }
  const expected = JSON.parse(JSON.stringify(state.teams))
  expected.enemy.pets[1].atkBuff = { ratio: ratio / 100, turns }
  const skill = { effectCode: 'buff_stat', params: { stat: 'atk', ratio, turns } }
  const events = []
  const rng = sequenceRng([])
  applySkillEffect(state, events, { side: 'enemy', actor, skill }, config, rng)
  expect(state.teams).toEqual(expected)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'buff', side: 'enemy', targetSide: 'enemy', targetPetInstanceId: actor.instanceId, value: ratio })
  expect(rng.calls()).toBe(0)
})

it.each([
  [0.24, 0, 'stun', 1],
  [0.24, 1, 'stun', 1],
  [0.25, 0, 'stun_resist', 0],
  [0.26, 1, 'stun_resist', 1],
])('stun roll %s with %s existing charges', (roll, prior, kind, charges) => {
  const config = cloneConfig()
  const state = createInitialState({ battleId: 'demo-stun', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const actor = state.teams.enemy.pets[0]
  const target = state.teams.player.pets[1]
  target.stunCharges = prior
  const expected = JSON.parse(JSON.stringify(state.teams))
  expected.player.pets[1].stunCharges = charges
  const skill = { effectCode: 'stun', params: { chance: 25 } }
  const rng = sequenceRng([roll])
  const cursor = state.rngCursor
  const events = []
  applySkillEffect(state, events, { side: 'enemy', actor, target, skill }, config, rng)
  expect(rng.calls()).toBe(1)
  expect(state.rngCursor).toBe(cursor + 1)
  expect(state.teams).toEqual(expected)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ side: 'enemy', targetSide: 'player', targetPetInstanceId: target.instanceId, kind, value: kind === 'stun' ? 1 : 0 })
})

it.each([false, true])('burn phase with simultaneous KO = %s', (lethal) => {
  const state = createInitialState({ battleId: 'demo-burn', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const player = state.teams.player.pets[0]
  const enemy = state.teams.enemy.pets[0]
  player.hp = lethal ? 2 : 10
  player.shield.value = 3
  player.burn = { damage: 8, turns: 2, sourceSide: 'enemy' }
  if (lethal) {
    enemy.hp = 4
    enemy.burn = { damage: 6, turns: 1, sourceSide: 'player' }
  }
  const cursor = state.rngCursor
  const events = []
  tickBurnsAtomically(state, events)
  expect(state.rngCursor).toBe(cursor)
  expect(player.shield.value).toBe(0)
  expect(player.hp).toBe(lethal ? 0 : 5)
  const expected = [
    ['shield_absorb', 3, 'enemy', 'player', player.instanceId],
    ['burn', lethal ? 2 : 5, 'enemy', 'player', player.instanceId],
  ]
  if (lethal) {
    expect(enemy.hp).toBe(0)
    expect([state.teams.player.activeIndex, state.teams.enemy.activeIndex]).toEqual([null, null])
    expected.push(
      ['ko', 0, 'enemy', 'player', player.instanceId],
      ['burn', 4, 'player', 'enemy', enemy.instanceId],
      ['ko', 0, 'player', 'enemy', enemy.instanceId],
    )
  }
  expect(events.map(e => [e.kind, e.value, e.side, e.targetSide, e.targetPetInstanceId])).toEqual(expected)
})

it.each([
  ['damage_single', 100, [0.99, 0.99], 75, ['hit']],
  ['first_strike', 100, [0.99, 0.99], 75, ['hit']],
  ['damage_burn', 100, [0.99, 0.99], 75, ['hit', 'burn_apply']],
  ['damage_burn', 100, [0], 100, ['miss']],
  ['damage_burn', 1, [0.99, 0.99], 0, ['hit', 'ko']],
])('%s on %i HP with rolls %j', (effectCode, hp, rolls, remaining, kinds) => {
  const config = cloneConfig()
  config.rules.burn.attackSnapshotPercent = 23
  const state = createInitialState({ battleId: 'demo-single', teams: demoTeams(), config, rng: sequenceRng([0.2]) })
  const actor = state.teams.enemy.pets[0]
  const target = state.teams.player.pets[0]
  Object.assign(actor, { baseAtk: 40, trigram: 'all', atkBuff: { ratio: 0.25, turns: 2 } })
  Object.assign(target, { hp, baseDef: 0 })
  const events = []
  const rng = sequenceRng(rolls)
  const skill = { effectCode, params: { power: 50, turns: 4 } }
  applySkillEffect(state, events, { side: 'enemy', actor, target, skill }, config, rng)
  expect(rng.calls()).toBe(rolls.length)
  expect(target.hp).toBe(remaining)
  expect(events.map(event => event.kind)).toEqual(kinds)
  if (kinds.includes('burn_apply')) {
    actor.baseAtk = 1
    expect(target.burn).toEqual({ damage: 12, turns: 4, sourceSide: 'enemy', sourcePetInstanceId: actor.instanceId })
    expect(events[1]).toMatchObject({ value: 12, side: 'enemy', targetSide: 'player', targetPetInstanceId: target.instanceId })
  } else {
    expect(target.burn).toBeNull()
  }
})
