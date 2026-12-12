import { expect, it } from 'vitest'
import { chooseAiIntent, chooseAiReplacement, legalActions } from '../ai.js'

function demoTeam() {
  return {
    activeIndex: 1, energy: 3,
    pets: [
      { instanceId: 'reserve', hp: 1 },
      { instanceId: 'active', hp: 10, skills: [
        { id: 'ready', remainingCooldown: 0, cost: 3 },
        { id: 'cooling', remainingCooldown: 1, cost: 0 },
        { id: 'expensive', remainingCooldown: 0, cost: 4 },
        { id: 'free', remainingCooldown: 0, cost: 0 },
      ] },
      { instanceId: 'defeated', hp: 0 },
    ],
  }
}

it.each(['player', 'enemy'])('enumerates actions using only the %s team', side => {
  const state = { teams: { [side]: demoTeam() } }
  expect(legalActions(state, side, {})).toEqual([
    { type: 'basic' },
    { type: 'skill', skillId: 'ready' },
    { type: 'skill', skillId: 'free' },
    { type: 'swap', petInstanceId: 'reserve' },
  ])
})

it.each([null, 2])('returns no actions for absent or defeated active pet (index %s)', activeIndex => {
  const team = demoTeam()
  team.activeIndex = activeIndex
  expect(legalActions({ teams: { enemy: team } }, 'enemy', {})).toEqual([])
})

it.each([[80, 13], [5, 8]])('returns the only legal basic intent against %i HP without drawing', (hp, score) => {
  const enemy = demoTeam()
  enemy.pets[0].hp = 0
  Object.assign(enemy.pets[1], { skills: [], baseAtk: 40, atkBuff: { ratio: 0.25 }, trigram: 'all' })
  const player = { activeIndex: 0, pets: [{ hp, shield: { value: 3 }, baseDef: 100, trigram: 'all' }] }
  const state = {
    teams: { player, enemy }, environment: { current: null }, rngCursor: 7,
    get playerIntent() { throw new Error('private intent accessed') },
  }
  const config = { rules: { basicAttack: { power: 50 } } }
  const intent = chooseAiIntent(state, config, () => { throw new Error('unexpected draw') })
  expect(intent).toEqual({ type: 'basic', score, targetSide: 'player', targetPosition: 'active' })
  expect(state.rngCursor).toBe(7)
})

it.each([
  ['damage_single', 40, 80, 'basic', 13],
  ['first_strike', 60, 80, 'skill', 15],
  ['damage_burn', 40, 80, 'skill', 25],
  ['damage_aoe', 60, 12, 'skill', 10015],
])('chooses the unique winner against %s power %i', (effectCode, power, hp, type, score) => {
  const enemy = demoTeam()
  enemy.pets[0].hp = 0
  const skill = { id: 'demo', effectCode, params: { power }, remainingCooldown: 0, cost: 3 }
  Object.assign(enemy.pets[1], { skills: [skill], baseAtk: 40, atkBuff: { ratio: 0.25 }, trigram: 'all' })
  const player = { activeIndex: 0, pets: [{ hp, shield: { value: 3 }, baseDef: 100, trigram: 'all' }] }
  const state = {
    teams: { player, enemy }, environment: { current: null }, rngCursor: 7,
    get playerIntent() { throw new Error('private intent accessed') },
  }
  const config = { rules: { basicAttack: { power: 50 } } }
  const intent = chooseAiIntent(state, config, () => { throw new Error('unexpected draw') })
  const action = type === 'skill' ? { type, skillId: skill.id } : { type }
  expect(intent).toEqual({ ...action, score, targetSide: 'player', targetPosition: 'active' })
  expect(state.rngCursor).toBe(7)
})

it.each([
  [0.4999, 'z-first'], [0.5, 'a-last'], [0.5001, 'a-last'],
])('draws only among the highest scoring skills at %s', (roll, skillId) => {
  const enemy = demoTeam()
  enemy.pets[0].hp = 0
  const skills = [['z-first', 60], ['low', 10], ['a-last', 60]].map(([id, power]) => ({
    id, effectCode: 'damage_single', params: { power }, cost: 1, remainingCooldown: 0,
  }))
  Object.assign(enemy.pets[1], { skills, baseAtk: 100, atkBuff: { ratio: 0 }, trigram: 'all' })
  const player = { activeIndex: 0, pets: [{ hp: 100, shield: { value: 0 }, baseDef: 0, trigram: 'all' }] }
  const state = { teams: { player, enemy }, environment: { current: null }, rngCursor: 4 }
  const config = { rules: { basicAttack: { power: 20 } } }
  let calls = 0
  const intent = chooseAiIntent(state, config, () => { calls++; return roll })
  expect(intent).toEqual({ type: 'skill', skillId, score: 60, targetSide: 'player', targetPosition: 'active' })
  expect(calls).toBe(1)
  expect(state.rngCursor).toBe(5)
})

it.each([
  ['heal_pct', 105, null, null, 0, 'basic', 10],
  ['heal_pct', 102, null, null, 0, 'skill', 12],
  ['heal_pct', 10, null, null, 0, 'skill', 44],
  ['heal_pct', 10, 'tide', 'tide', 0, 'skill', 72],
  ['shield_pct', 105, null, null, 0, 'skill', 22],
  ['shield_pct', 105, null, 'tide', 0, 'skill', 36],
  ['stun', 105, null, null, 0, 'skill', 500],
  ['stun', 105, null, null, 1, 'basic', 10],
])('scores %s with HP %i, environments %s/%s and stun charges %i', (effectCode, hp, current, next, stunCharges, type, score) => {
  const enemy = demoTeam()
  enemy.pets[0].hp = 0
  const skill = { id: 'support', effectCode, params: { ratio: 10 }, cost: 1, remainingCooldown: 0 }
  Object.assign(enemy.pets[1], { hp, maxHp: 105, skills: [skill], baseAtk: 10, atkBuff: { ratio: 0 }, trigram: 'all' })
  const player = { activeIndex: 0, pets: [{ hp: 100, shield: { value: 0 }, stunCharges, baseDef: 0, trigram: 'all' }] }
  const state = {
    teams: { player, enemy }, rngCursor: 4,
    environment: { current: current && { effect: current }, next: next && { effect: next } },
    get playerIntent() { throw new Error('private intent accessed') },
  }
  const config = { rules: { basicAttack: { power: 100 }, environment: { tideBonusPercent: 7 } } }
  const intent = chooseAiIntent(state, config, () => { throw new Error('unexpected draw') })
  const action = type === 'skill' ? { type, skillId: skill.id } : { type }
  expect(intent).toEqual({ ...action, score, targetSide: 'player', targetPosition: 'active' })
  expect(state.rngCursor).toBe(4)
})

it.each([
  [null, null, 100, 'skill', 100],
  ['tide', 'thunder', 73, 'swap', 777],
  [null, 'thunder', 100, 'swap', 750],
])('scores swap versus attack buff in %s/%s at %i HP', (current, next, hp, type, score) => {
  const enemy = demoTeam()
  Object.assign(enemy.pets[1], { hp, maxHp: 100, baseAtk: 5, atkBuff: { ratio: 0 }, trigram: 'b',
    skills: [{ id: 'boost', effectCode: 'buff_stat', remainingCooldown: 0, cost: 1, params: { stat: 'atk' } }] })
  enemy.pets[0].trigram = 'all'
  const player = { activeIndex: 0, pets: [{ hp: 100, shield: { value: 0 }, trigram: 'a', baseDef: 0 }] }
  const state = { teams: { player, enemy }, environment: { current: current && { effect: current }, next: next && { effect: next } } }
  const config = { trigrams: [{ code: 'a', opposite: 'b' }, { code: 'b', opposite: 'a' }], rules: { damage: { oppositeCoefficient: 1.25 }, basicAttack: { power: 100 } } }
  const intent = chooseAiIntent(state, config, () => { throw new Error('unexpected draw') })
  const action = type === 'swap' ? { type, petInstanceId: 'reserve' } : { type, skillId: 'boost' }
  expect(intent).toEqual({ ...action, score, targetSide: 'player', targetPosition: 'active' })
})

it('reports no action without a living active pet', () => {
  expect(chooseAiIntent({ teams: { enemy: { pets: [], activeIndex: null } } }, {})).toEqual({
    type: 'unavailable', reason: 'no_living_active_pet',
  })
})

it.each([
  [[0, 0, 0], 0, null, 0],
  [[2, 1, 0], 0, 0, 0],
  [[2, 2, 0], 0, 1, 0],
  [[0, 2, 2], 0.4999, 1, 1],
  [[0, 2, 2], 0.5, 2, 1],
])('selects a living replacement from %j at %f', (health, roll, index, draws) => {
  const pets = health.map((hp, i) => ({ instanceId: String(i), hp, baseDef: [1, 3, 2][i], spd: [1, 1, 2][i] }))
  const state = { teams: { enemy: { pets } }, rngCursor: 5 }
  let calls = 0
  const picked = chooseAiReplacement(state, {}, () => { calls++; return roll })
  expect(picked).toBe(index === null ? null : pets[index])
  expect(calls).toBe(draws)
  expect(state.rngCursor).toBe(5 + draws)
})
