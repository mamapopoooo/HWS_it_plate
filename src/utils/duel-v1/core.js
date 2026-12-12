import { chooseAiIntent, chooseAiReplacement, legalActions } from './ai.js'
import { applyEnvironmentAtomically, prepareEnvironment } from './environments.js'
import { createInitialState } from './state.js'
import { applySkillEffect, tickBurnsAtomically } from './effects.js'
import { emitEvent } from './events.js'
import { validateDuelV1Config } from './config.js'

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isNonNegativeNumber = (value) => Number.isFinite(value) && value >= 0
const hasNonNegativeFields = (value, fields) => isRecord(value) && fields.every((field) => isNonNegativeNumber(value[field]))

function validateBattleState(state) {
  if (!isRecord(state) || state.schemaVersion !== 1 || !isRecord(state.teams)) return false
  if (!Number.isInteger(state.turn) || state.turn < 1) return false
  for (const field of ['actionCursor', 'eventCursor', 'rngCursor']) {
    if (!Number.isInteger(state[field]) || state[field] < 0) return false
  }
  if (!Array.isArray(state.log) || !isRecord(state.environment) || !isRecord(state.intents)) return false
  if (!['player', 'enemy'].includes(state.tieBreakSide)) return false

  for (const side of ['player', 'enemy']) {
    const team = state.teams[side]
    if (!isRecord(team) || !Array.isArray(team.pets) || team.pets.length !== 3) return false
    if (!isNonNegativeNumber(team.energy)) return false
    if (team.activeIndex !== null && (!Number.isInteger(team.activeIndex) || team.activeIndex < 0 || team.activeIndex >= team.pets.length)) return false

    const instanceIds = new Set()
    for (const pet of team.pets) {
      if (!isRecord(pet) || typeof pet.instanceId !== 'string' || !pet.instanceId.trim() || instanceIds.has(pet.instanceId)) return false
      instanceIds.add(pet.instanceId)
      if (!Number.isFinite(pet.maxHp) || pet.maxHp <= 0 || !isNonNegativeNumber(pet.hp) || pet.hp > pet.maxHp) return false
      for (const field of ['baseAtk', 'baseDef', 'spd']) {
        if (!isNonNegativeNumber(pet[field])) return false
      }
      if (!Array.isArray(pet.skills)) return false
      const skillIds = new Set()
      for (const skill of pet.skills) {
        if (!isRecord(skill) || typeof skill.id !== 'string' || !skill.id.trim() || skillIds.has(skill.id)) return false
        skillIds.add(skill.id)
        if (!hasNonNegativeFields(skill, ['cost', 'cooldown', 'remainingCooldown'])) return false
      }
      if (!hasNonNegativeFields(pet.shield, ['value', 'turns'])) return false
      if (!hasNonNegativeFields(pet.atkBuff, ['ratio', 'turns'])) return false
      if (!isNonNegativeNumber(pet.stunCharges)) return false
      if (pet.burn !== null) {
        if (!hasNonNegativeFields(pet.burn, ['damage', 'turns'])) return false
        if (!['player', 'enemy'].includes(pet.burn.sourceSide)) return false
        if (typeof pet.burn.sourcePetInstanceId !== 'string' || !pet.burn.sourcePetInstanceId) return false
      }
    }
    if (team.activeIndex !== null && team.pets[team.activeIndex].hp <= 0) return false
  }
  return true
}

function validSubmissionPhase(state) {
  if (state.status !== 'active') return true
  const { player, enemy } = state.teams
  if (state.phase === 'awaiting_replacement') {
    // The previous enemy intent has already executed and is not replayed.
    return state.pendingReplacement === 'player' && player.activeIndex === null &&
      player.pets.some(pet => pet.hp > 0) && enemy.activeIndex !== null
  }
  if (state.phase !== 'awaiting_player') return true
  if (state.pendingReplacement !== null || player.activeIndex === null || enemy.activeIndex === null) return false

  const locked = state.intents.enemy
  if (!isRecord(locked)) return false
  return legalActions(state, 'enemy').some(action =>
    action.type === locked.type &&
    (action.type !== 'skill' || action.skillId === locked.skillId) &&
    (action.type !== 'swap' || action.petInstanceId === locked.petInstanceId)
  )
}

export function validatePlayerAction(state, action, config) {
  return preflight(state, action, config, false)
}

function preflight(state, action, config, submitting) {
  if (!validateBattleState(state) || (submitting && !validSubmissionPhase(state))) return 'STATE_INVALID'
  try {
    validateDuelV1Config(config)
  } catch {
    return 'CONFIG_INVALID'
  }
  if (state.status !== 'active') return 'BATTLE_FINISHED'
  if (!isRecord(action)) return 'INVALID_ACTION'
  const team = state.teams.player
  if (state.phase === 'awaiting_replacement') {
    if (action.type !== 'replace') return 'REPLACEMENT_REQUIRED'
    const target = team.pets.find(pet => pet.instanceId === action.petInstanceId)
    if (!target) return 'PET_NOT_FOUND'
    return target.hp <= 0 ? 'PET_DEFEATED' : null
  }
  if (state.phase !== 'awaiting_player') return 'INVALID_PHASE'
  if (!['basic', 'skill', 'swap'].includes(action.type)) return 'INVALID_ACTION'
  const actor = team.pets[team.activeIndex]
  if (!actor) return 'ACTIVE_PET_UNAVAILABLE'
  if (action.type === 'basic') return null
  if (action.type === 'swap') {
    const target = team.pets.find(pet => pet.instanceId === action.petInstanceId)
    if (!target) return 'PET_NOT_FOUND'
    if (target.instanceId === actor.instanceId) return 'ALREADY_ACTIVE'
    return target.hp <= 0 ? 'PET_DEFEATED' : null
  }
  const skill = actor.skills.find(item => item.id === action.skillId)
  if (!skill) return 'SKILL_NOT_OWNED'
  if (skill.remainingCooldown > 0) return 'SKILL_COOLDOWN'
  return skill.cost > team.energy ? 'ENERGY_INSUFFICIENT' : null
}

export function replacePet(state, events, side, petInstanceId) {
  const team = state.teams[side]
  const index = team.pets.findIndex(pet => pet.instanceId === petInstanceId && pet.hp > 0)
  if (index < 0) throw new Error('斗法 V1 内部错误：非法补位')
  team.activeIndex = index
  emitEvent(state, events, { side, kind: 'replace', value: index, targetSide: side, targetPetInstanceId: petInstanceId, message: '后备宠补位' })
}

export function orderedActions(state) {
  const entries = []
  for (const side of ['player', 'enemy']) {
    const action = state.intents[side]
    if (!action || action.type === 'swap' || action.type === 'unavailable') continue
    const team = state.teams[side]
    const actor = team.pets[team.activeIndex]
    const skill = action.type === 'skill' ? actor.skills.find(item => item.id === action.skillId) : null
    entries.push({ side, action, actor, priority: skill?.effectCode === 'first_strike' ? 1 : 0 })
  }
  const wind = state.environment.current?.effect === 'wind'
  return entries.sort((left, right) => {
    if (left.priority !== right.priority) return right.priority - left.priority
    const speedDifference = right.actor.spd - left.actor.spd
    if (speedDifference) return wind && left.priority === 0 ? -speedDifference : speedDifference
    return Number(right.side === state.tieBreakSide) - Number(left.side === state.tieBreakSide)
  })
}

export function executeAction(state, events, entry, config, rng) {
  const { side, action } = entry
  const team = state.teams[side]
  const actor = team.pets[team.activeIndex]
  if (!actor || actor.hp <= 0 || actor.instanceId !== entry.actor.instanceId) {
    emitEvent(state, events, { side, kind: 'action_cancelled', value: 0, targetSide: side, targetPetInstanceId: entry.actor.instanceId, message: '行动者已倒下或离开主战位置' })
    return
  }
  if (actor.stunCharges > 0) {
    actor.stunCharges = 0
    emitEvent(state, events, { side, kind: 'stun_skip', value: 0, targetSide: side, targetPetInstanceId: actor.instanceId, message: '眩晕取消了本次行动' })
    return
  }
  if (action.type === 'unavailable') {
    emitEvent(state, events, { side, kind: 'action_unavailable', value: 0, targetSide: side, targetPetInstanceId: actor.instanceId, message: action.reason })
    return
  }
  const skill = action.type === 'skill' ? actor.skills.find((item) => item.id === action.skillId) : null
  const targetSide = side === 'player' ? 'enemy' : 'player'
  const opposingTeam = state.teams[targetSide]
  const target = opposingTeam.pets[opposingTeam.activeIndex]
  const selfTargeted = skill && ['heal_pct', 'shield_pct', 'buff_stat'].includes(skill.effectCode)
  if (!selfTargeted && !target) {
    emitEvent(state, events, { side, kind: 'action_cancelled', value: 0, targetSide, message: '敌方主战位置为空，行动取消' })
    return
  }
  if (action.type === 'basic') {
    applySkillEffect(state, events, { side, actor, target, skill: { id: 'basic', effectCode: 'damage_single', params: { power: config.rules.basicAttack.power } } }, config, rng)
    return
  }
  if (!skill) throw new Error('斗法 V1 内部错误：锁定技能不在当前主战宠技能列表')
  team.energy -= skill.cost
  skill.remainingCooldown = skill.cooldown
  applySkillEffect(state, events, { side, actor, target, skill }, config, rng)
}

export function advanceDurations(state, config) {
  for (const side of ['player', 'enemy']) {
    const team = state.teams[side]
    team.energy = Math.min(config.rules.energy.max, team.energy + config.rules.energy.regen)
    for (const pet of team.pets) {
      for (const skill of pet.skills) skill.remainingCooldown = Math.max(0, skill.remainingCooldown - 1)
      if (pet.shield.turns > 0 && --pet.shield.turns === 0) pet.shield.value = 0
      if (pet.atkBuff.turns > 0 && --pet.atkBuff.turns === 0) pet.atkBuff.ratio = 0
      if (pet.burn && --pet.burn.turns <= 0) pet.burn = null
    }
  }
}

function finishBattle(state, events, reason, winner) {
  if (state.status === 'finished') return
  state.status = 'finished'
  state.phase = 'finished'
  state.winner = winner
  state.result = { reason, winner }
  state.pendingReplacement = null
  state.intents.player = null
  state.intents.enemy = null
  emitEvent(state, events, { side: 'system', kind: 'battle_end', value: 0, winner, reason, message: winner ? `${winner} 获胜` : '战斗平局' })
}

export function finishIfWiped(state, events) {
  const playerAlive = state.teams.player.pets.some(pet => pet.hp > 0)
  const enemyAlive = state.teams.enemy.pets.some(pet => pet.hp > 0)
  if (playerAlive && enemyAlive) return false
  finishBattle(state, events, 'wipe', playerAlive ? 'player' : enemyAlive ? 'enemy' : null)
  return true
}

export function finishAtTurnLimit(state, events) {
  const player = state.teams.player
  const enemy = state.teams.enemy
  const playerLiving = player.pets.filter(pet => pet.hp > 0).length
  const enemyLiving = enemy.pets.filter(pet => pet.hp > 0).length
  let winner = null
  if (playerLiving !== enemyLiving) winner = playerLiving > enemyLiving ? 'player' : 'enemy'
  else {
    const hp = (team) => team.pets.reduce((sum, pet) => sum + pet.hp, 0)
    const max = (team) => team.pets.reduce((sum, pet) => sum + pet.maxHp, 0)
    const left = hp(player) * max(enemy)
    const right = hp(enemy) * max(player)
    if (left !== right) winner = left > right ? 'player' : 'enemy'
  }
  finishBattle(state, events, 'turn_limit', winner)
}

function lockAiIntent(state, events, config, rng) {
  state.phase = 'ai_intent'
  state.intents.enemy = chooseAiIntent(state, config, rng)
  emitEvent(state, events, {
    side: 'enemy', kind: 'intent', value: 0, intent: { ...state.intents.enemy }, message: '敌方意图已锁定',
  })
  state.phase = 'awaiting_player'
}

export function startNextTurn(state, events, config, rng) {
  state.turn += 1
  state.pendingReplacement = null
  state.intents.player = null
  state.intents.enemy = null
  state.phase = 'round_start'
  prepareEnvironment(state, events, config, rng)
  lockAiIntent(state, events, config, rng)
}

export function finishReplacementsOrTurn(state, events, config, rng) {
  state.phase = 'replacement'
  const { player, enemy } = state.teams
  if (enemy.activeIndex === null) {
    const replacement = chooseAiReplacement(state, config, rng)
    if (replacement) replacePet(state, events, 'enemy', replacement.instanceId)
  }
  if (player.activeIndex === null && player.pets.some(pet => pet.hp > 0)) {
    state.pendingReplacement = 'player'
    state.phase = 'awaiting_replacement'
    return
  }
  startNextTurn(state, events, config, rng)
}

export function createBattle({ battleId, teams, config, rng }) {
  const state = createInitialState({ battleId, teams, config, rng })
  const events = []
  lockAiIntent(state, events, config, rng)
  return { state, events }
}

function runRound(state, events, config, rng) {
  const swapped = { player: false, enemy: false }
  state.phase = 'swap'
  for (const side of ['player', 'enemy']) {
    const action = state.intents[side]
    if (action?.type !== 'swap') continue
    const index = state.teams[side].pets.findIndex((pet) => pet.instanceId === action.petInstanceId)
    state.teams[side].activeIndex = index
    swapped[side] = true
    emitEvent(state, events, { side, kind: 'swap', value: index, targetSide: side, targetPetInstanceId: action.petInstanceId, message: '主动轮换' })
  }
  for (const entry of orderedActions(state)) {
    state.phase = entry.priority ? 'first_strike' : 'normal_action'
    executeAction(state, events, entry, config, rng)
    if (finishIfWiped(state, events)) return
  }
  state.phase = 'environment'
  applyEnvironmentAtomically(state, events, swapped, config)
  if (finishIfWiped(state, events)) return
  state.phase = 'dot'
  tickBurnsAtomically(state, events)
  if (finishIfWiped(state, events)) return
  if (state.turn >= config.rules.maxTurns) {
    finishAtTurnLimit(state, events)
    return
  }
  state.phase = 'turn_advance'
  advanceDurations(state, config)
  finishReplacementsOrTurn(state, events, config, rng)
}

export function submitPlayerAction(state, action, config, rng) {
  const code = preflight(state, action, config, true)
  if (code) return { ok: false, code, state, events: [] }

  const next = JSON.parse(JSON.stringify(state))
  const events = []
  next.actionCursor += 1
  if (next.phase === 'awaiting_replacement') {
    replacePet(next, events, 'player', action.petInstanceId)
    startNextTurn(next, events, config, rng)
  } else {
    next.intents.player = JSON.parse(JSON.stringify(action))
    runRound(next, events, config, rng)
  }
  return { ok: true, state: next, events }
}
