import { expect, it } from 'vitest'
import { createBattle, submitPlayerAction } from '../index.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

const start = (battleId) => {
  const created = createBattle({ battleId, teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  created.state.intents.enemy = { type: 'basic' }
  return created
}
const damageEvents = (events) => events.filter((event) => ['hit', 'crit', 'miss'].includes(event.kind))

it('双方同时轮换按固定事件顺序写入，换入宠不追加攻击', () => {
  const { state } = start('double-swap')
  state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  const result = submitPlayerAction(state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5]))
  expect(result.events.filter((event) => event.kind === 'swap').map((event) => event.targetPetInstanceId)).toEqual(['p2', 'e2'])
  expect(damageEvents(result.events)).toEqual([])
  expect(result.state.teams.player.activeIndex).toBe(1)
  expect(result.state.teams.enemy.activeIndex).toBe(1)
})

it('风穴只反转普通阶段，先制技能和同速固定优先方不变', () => {
  const wind = start('wind-order')
  wind.state.environment.current = { key: 'wind', effect: 'wind', params: {}, startTurn: 1, endTurn: 2 }
  wind.state.teams.player.pets[0].spd = 100
  wind.state.teams.enemy.pets[0].spd = 1
  const reversed = submitPlayerAction(wind.state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5, 0.5]))
  expect(damageEvents(reversed.events)[0].side).toBe('enemy')

  const first = start('wind-first')
  first.state.environment.current = { key: 'wind', effect: 'wind', params: {}, startTurn: 1, endTurn: 2 }
  first.state.teams.player.pets[0].spd = 1
  first.state.teams.enemy.pets[0].spd = 100
  const priority = submitPlayerAction(first.state, { type: 'skill', skillId: 'demo_first' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5, 0.5]))
  expect(damageEvents(priority.events)[0].side).toBe('player')

  const tied = start('same-speed')
  const fixed = submitPlayerAction(tied.state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5, 0.5]))
  expect(fixed.state.tieBreakSide).toBe('player')
  expect(damageEvents(fixed.events)[0].side).toBe('player')
})

it('灵力恢复不超过上限，普通攻击始终免费', () => {
  const { state } = start('energy-cap')
  state.teams.player.energy = 100
  state.teams.enemy.energy = 100
  const result = submitPlayerAction(state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5, 0.5]))
  expect(result.state.teams.player.energy).toBe(100)
  expect(result.state.teams.enemy.energy).toBe(100)
})

it('群伤全部 miss 仍扣灵力并进入冷却，换宠不额外恢复', () => {
  const { state } = start('miss-cost')
  state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  const before = state.teams.player.energy
  const result = submitPlayerAction(state, { type: 'skill', skillId: 'demo_aoe' }, sandboxConfig, sequenceRng([0.07, 0.07]))
  const pet = result.state.teams.player.pets[0]
  expect(result.events.filter((event) => event.kind === 'miss')).toHaveLength(2)
  expect(pet.skills.find((item) => item.id === 'demo_aoe').remainingCooldown).toBe(2)
  expect(result.state.teams.player.energy).toBe(before - 50 + 20)
})

it('眩晕跨换场保留，主动轮换不消耗，下次普通攻击恰好取消一次', () => {
  const { state } = start('stun-swap')
  state.teams.player.pets[1].stunCharges = 1
  const swapped = submitPlayerAction(state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(swapped.state.teams.player.pets[1].stunCharges).toBe(1)
  const skipped = submitPlayerAction(swapped.state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(skipped.state.teams.player.pets[1].stunCharges).toBe(0)
  expect(skipped.events.filter((event) => event.kind === 'stun_skip')).toHaveLength(1)
})

it('后备灼烧不跳伤但推进时间，主战最后回合护盾仍吸收', () => {
  const reserveState = start('reserve-burn')
  reserveState.state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  const reserve = reserveState.state.teams.player.pets[2]
  reserve.burn = { damage: 10, turns: 1, sourceSide: 'enemy', sourcePetInstanceId: 'e1' }
  const reserveResult = submitPlayerAction(reserveState.state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5]))
  expect(reserveResult.state.teams.player.pets[2].hp).toBe(reserve.maxHp)
  expect(reserveResult.state.teams.player.pets[2].burn).toBeNull()

  const shieldState = start('last-shield')
  shieldState.state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  const active = shieldState.state.teams.player.pets[1]
  active.shield = { value: 10, turns: 1 }
  active.burn = { damage: 8, turns: 1, sourceSide: 'enemy', sourcePetInstanceId: 'e1' }
  const shieldResult = submitPlayerAction(shieldState.state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5]))
  expect(shieldResult.state.teams.player.pets[1].hp).toBe(active.maxHp)
  expect(shieldResult.state.teams.player.pets[1].shield).toEqual({ value: 0, turns: 0 })
})

it('灵潮只增强执行时护盾，既有护盾不追溯变化', () => {
  const { state } = start('tide')
  state.teams.player.activeIndex = 1
  state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  state.teams.player.pets[0].shield = { value: 7, turns: 2 }
  state.environment.current = { key: 'tide', effect: 'tide', params: {}, startTurn: 1, endTurn: 2 }
  const maxHp = state.teams.player.pets[1].maxHp
  const result = submitPlayerAction(state, { type: 'skill', skillId: 'demo_shield' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(result.state.teams.player.pets[1].shield.value).toBe(Math.round(maxHp * 0.25))
  expect(result.state.teams.player.pets[0].shield.value).toBe(7)
})

it('灼烧在施加回合和下一回合各跳一次，随后移除', () => {
  const { state } = start('burn-two-turns')
  state.intents.enemy = { type: 'basic' }
  const first = submitPlayerAction(state, { type: 'skill', skillId: 'demo_burn' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  const firstPet = first.state.teams.enemy.pets[0]
  const firstHp = firstPet.hp
  const burnDamage = firstPet.burn.damage
  expect(firstPet.burn.turns).toBe(1)
  first.state.intents.enemy = { type: 'basic' }
  const second = submitPlayerAction(first.state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5]))
  const secondPet = second.state.teams.enemy.pets[0]
  expect(secondPet.hp).toBe(firstHp - burnDamage)
  expect(secondPet.burn).toBeNull()
  expect([...first.events, ...second.events].filter((event) => event.kind === 'burn')).toHaveLength(2)
})

it('目标已经行动后附加眩晕，恰好取消下一次普通攻击', () => {
  const { state } = start('stun-after-action')
  state.teams.enemy.activeIndex = 1
  state.teams.player.pets[0].spd = 999
  state.teams.enemy.pets[1].spd = 1
  state.intents.enemy = { type: 'skill', skillId: 'demo_stun' }
  const first = submitPlayerAction(state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.59]))
  expect(first.state.teams.player.pets[0].stunCharges).toBe(1)
  const second = submitPlayerAction(first.state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(second.events.some((event) => event.kind === 'stun_skip' && event.targetPetInstanceId === 'p1')).toBe(true)
  expect(damageEvents(second.events).filter((event) => event.side === 'player')).toEqual([])
})

it('眩晕判定失败仍扣灵力且不附加状态', () => {
  const { state } = start('stun-failed-cost')
  state.teams.player.activeIndex = 1
  state.intents.enemy = { type: 'basic' }
  const result = submitPlayerAction(state, { type: 'skill', skillId: 'demo_stun' }, sandboxConfig, sequenceRng([0.6]))
  expect(result.state.teams.player.energy).toBe(35)
  expect(result.state.teams.enemy.pets[0].stunCharges).toBe(0)
  expect(result.events.some((event) => event.kind === 'stun_resist')).toBe(true)
})

it('AI 强制补位在回合末完成，补位宠不追加攻击', () => {
  const { state } = start('ai-replace')
  state.teams.enemy.pets[0].hp = 1
  const result = submitPlayerAction(state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5, 0]))
  expect(result.state.teams.enemy.activeIndex).toBe(1)
  expect(result.events.some((event) => event.kind === 'replace' && event.targetPetInstanceId === 'e2')).toBe(true)
  expect(damageEvents(result.events).filter((event) => event.side === 'enemy')).toEqual([])
  expect(result.state.phase).toBe('awaiting_player')
})

it('单方全灭立即结束，不执行后续行动、境象或下一回合意图', () => {
  const { state } = start('single-wipe')
  for (const pet of state.teams.enemy.pets.slice(1)) pet.hp = 0
  state.teams.enemy.pets[0].hp = 1
  const result = submitPlayerAction(state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(result.state.result).toEqual({ reason: 'wipe', winner: 'player' })
  expect(damageEvents(result.events).filter((event) => event.side === 'enemy')).toEqual([])
  expect(result.events.at(-1).kind).toBe('battle_end')
  expect(result.state.intents.enemy).toBeNull()
})
