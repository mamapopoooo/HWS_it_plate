import { statsOf } from '../duel-core.js'
import { nextRandom } from './random.js'
import { validateDuelV1Config } from './config.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const checkTeam = (condition, message) => { if (!condition) throw new Error(`斗法 V1 配置错误：${message}`) }

function createPet(input, config) {
  const template = config.pets.find((item) => item.id === input.templateId)
  checkTeam(template, `宠物模板 ${input.templateId} 不存在`)
  checkTeam(Number.isSafeInteger(input.level) && input.level >= 1, `${input.instanceId} 等级无效`)
  checkTeam(input.level <= config.economy.levelCap, `${input.instanceId} 超过等级上限`)
  checkTeam(Number.isSafeInteger(input.awaken) && input.awaken >= 0, `${input.instanceId} 觉醒无效`)
  const tier = config.tiers.find((item) => item.tier === template.tier)
  checkTeam(input.awaken <= tier.awakenCap, `${input.instanceId} 超过觉醒上限`)
  const stats = statsOf(template.tier, input.level, input.awaken, config)
  const skills = template.skillIds.map((skillId) => {
    const skill = config.skills.find((item) => item.id === skillId)
    return { ...clone(skill), remainingCooldown: 0 }
  })
  return {
    instanceId: input.instanceId,
    templateId: template.id,
    name: template.name,
    pinyin: template.pinyin,
    tier: template.tier,
    trigram: template.trigram,
    level: input.level,
    awaken: input.awaken,
    maxHp: stats.maxHp,
    hp: stats.maxHp,
    baseAtk: stats.atk,
    baseDef: stats.def,
    spd: stats.spd,
    skills,
    shield: { value: 0, turns: 0 },
    atkBuff: { ratio: 0, turns: 0 },
    burn: null,
    stunCharges: 0,
  }
}

function createTeam(input, config) {
  checkTeam(input && Array.isArray(input.pets) && input.pets.length === config.rules.teamSize, '每队必须恰好三只宠物')
  const ids = input.pets.map((pet) => pet?.instanceId)
  checkTeam(ids.every((id) => typeof id === 'string' && id.trim().length > 0), '宠物实例 ID 必须为非空字符串')
  checkTeam(new Set(ids).size === ids.length, '同一队宠物实例 ID 必须不同')
  return {
    activeIndex: 0,
    energy: config.rules.energy.initial,
    pets: input.pets.map((pet) => createPet(pet, config)),
  }
}

export function createInitialState({ battleId, teams, config, rng }) {
  validateDuelV1Config(config)
  checkTeam(typeof battleId === 'string' && battleId.length > 0, '战斗 ID 不能为空')
  const state = {
    schemaVersion: 1,
    battleId,
    turn: 1,
    phase: 'round_start',
    status: 'active',
    winner: null,
    result: null,
    teams: { player: createTeam(teams.player, config), enemy: createTeam(teams.enemy, config) },
    tieBreakSide: 'player',
    environment: { current: null, next: null, lastKey: null },
    intents: { player: null, enemy: null },
    pendingReplacement: null,
    actionCursor: 0,
    eventCursor: 0,
    rngCursor: 0,
    log: [],
  }
  state.tieBreakSide = nextRandom(state, rng) < 0.5 ? 'player' : 'enemy'
  return state
}
