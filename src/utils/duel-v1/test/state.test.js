import { expect, it } from 'vitest'
import { createSeededRandom, restoreSeededRandom } from '../random.js'

it('种子 42 的游标 0 和 2 分别恢复到第一次和第三次抽取', () => {
  const draw = createSeededRandom(42)
  const first = draw()
  draw()
  const third = draw()
  expect(first).toBe(1083814273 / 2 ** 32)
  expect(third).toBe(2479403867 / 2 ** 32)
  expect(restoreSeededRandom(42, 0)()).toBe(first)
  expect(restoreSeededRandom(42, 2)()).toBe(third)
})

it.each([-1, 2 ** 32, 0.5])('拒绝非法种子 %s', (seed) => {
  expect(() => createSeededRandom(seed)).toThrow('uint32')
})

it.each([-1, 0.5, 2 ** 53])('拒绝非法游标 %s', (cursor) => {
  expect(() => restoreSeededRandom(42, cursor)).toThrow('游标')
})

import { createInitialState } from '../state.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

it.each([[0.2, 'player'], [0.9, 'enemy']])('抽样 %s 时由 %s 获得同速优先权', (value, side) => {
  const teams = demoTeams()
  teams.player.pets.reverse()
  teams.player.pets[1].templateId = 'demo_qian'
  const rng = sequenceRng([value])
  const state = createInitialState({ battleId: 'demo', teams, config: sandboxConfig, rng })
  expect(state.teams.player.pets.map((pet) => pet.instanceId)).toEqual(['p3', 'p2', 'p1'])
  expect(state.teams.player.pets.map((pet) => pet.templateId)).toEqual(Array(3).fill('demo_qian'))
  expect(state.teams.enemy.pets.map((pet) => pet.instanceId)).toEqual(['e1', 'e2', 'e3'])
  expect(state.teams.player.activeIndex).toBe(0)
  expect(state.teams.enemy.activeIndex).toBe(0)
  expect(state.tieBreakSide).toBe(side)
  expect(rng.calls()).toBe(1)
  expect(state.rngCursor).toBe(1)
  expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state)
})

it.each([
  [{ instanceId: 'e1' }, '实例 ID 必须不同'],
  [{ level: 0 }, '等级无效'],
  [{ level: sandboxConfig.economy.levelCap + 1 }, '超过等级上限'],
  [{ awaken: 99 }, '超过觉醒上限'],
])('抽样前拒绝非法实例 %j', (change, message) => {
  const teams = demoTeams()
  Object.assign(teams.enemy.pets[2], change)
  const rng = sequenceRng([0.2])
  expect(() => createInitialState({ battleId: 'demo', teams, config: sandboxConfig, rng })).toThrow(message)
  expect(rng.calls()).toBe(0)
})

it.each(['缺失', '纯空白'])('实例 ID %s 时在抽样前拒绝', (kind) => {
  const teams = demoTeams()
  const pet = teams.enemy.pets[2]
  if (kind === '缺失') delete pet.instanceId
  else pet.instanceId = '   '
  const rng = sequenceRng([0.2])
  expect.soft(() => createInitialState({ battleId: 'demo', teams, config: sandboxConfig, rng })).toThrow('实例 ID')
  expect(rng.calls()).toBe(0)
})

it('连续事件记录各自的回合、阶段和动作序号，日志与对外副本隔离', async () => {
  const { emitEvent } = await import('../events.js')
  const state = createInitialState({ battleId: 'demo-events', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  const events = []
  const first = { type: 'demo_start', detail: { pet: 'p1' } }
  const firstRecord = { type: 'demo_start', detail: { pet: 'p1' }, seq: 1, turn: 1, phase: 'round_start', actionSeq: 0 }
  const returned = emitEvent(state, events, first)
  expect(state.eventCursor).toBe(1)
  expect(returned).toEqual(firstRecord)

  state.turn = 2
  state.phase = 'resolving'
  state.actionCursor = 3
  emitEvent(state, events, { type: 'demo_move' })
  const secondRecord = { type: 'demo_move', seq: 2, turn: 2, phase: 'resolving', actionSeq: 3 }
  expect(state.eventCursor).toBe(2)
  expect(events).toEqual([firstRecord, secondRecord])
  events[0].detail.pet = 'changed'
  returned.type = 'changed'
  first.detail.pet = 'changed'
  expect(state.log).toEqual([firstRecord, secondRecord])
})

it('公开状态保留双方和回合，过滤内部字段并隔离嵌套数据', async () => {
  const { getPublicState } = await import('../events.js')
  const state = createInitialState({ battleId: 'demo-public', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.seed = 42
  state.log.push({ type: 'demo_private' })
  state.internalHook = () => 1
  state.turn = 3
  const view = getPublicState(state)
  expect(view.teams).toStrictEqual(state.teams)
  expect(view.turn).toBe(3)
  expect(view.phase).toBe(state.phase)
  expect(view.status).toBe(state.status)
  for (const field of ['seed', 'rngCursor', 'log', 'internalHook']) {
    expect(view).not.toHaveProperty(field)
  }
  expect(JSON.parse(JSON.stringify(view))).toStrictEqual(view)
  const originalHp = state.teams.enemy.pets[1].hp
  view.teams.enemy.pets[1].hp = originalHp - 1
  expect(state.teams.enemy.pets[1].hp).toBe(originalHp)
  expect(state.seed).toBe(42)
  expect(state.log).toHaveLength(1)
})

it.each(['seed', 'rngCursor', 'log'])('公开视图过滤各层的 %s 并保留同层字段', async (key) => {
  const { getPublicState } = await import('../events.js')
  const state = { team: { name: 'demo', [key]: 42, pets: [{ hp: 10, [key]: 7 }] } }
  const original = JSON.parse(JSON.stringify(state))
  const view = getPublicState(state)
  expect(view).toStrictEqual({ team: { name: 'demo', pets: [{ hp: 10 }] } })
  expect(JSON.parse(JSON.stringify(view))).toStrictEqual(view)
  view.team.pets[0].hp = 1
  expect(state).toStrictEqual(original)
})
