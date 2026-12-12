import { nextRandom } from './random.js'
import { emitEvent } from './events.js'

export function coefficientAgainst(attacker, defender, config, environment = null) {
  if (attacker === 'all' || defender === 'all') return 1
  const pair = environment?.effect === 'resonance' ? environment.params.pair : null
  const coefficient = (attack, defense) => {
    const trigram = config.trigrams.find((item) => item.code === attack)
    if (trigram?.opposite !== defense) return 1
    if (pair && ((pair[0] === attack && pair[1] === defense) || (pair[1] === attack && pair[0] === defense))) {
      return config.rules.environment.resonanceCoefficient
    }
    return config.rules.damage.oppositeCoefficient
  }
  const attacks = attacker.split(',')
  const defenses = defender.split(',')
  return Math.min(...defenses.map((defense) => Math.max(...attacks.map((attack) => coefficient(attack, defense)))))
}

export function markDefeated(state, events, side, target, actionSide) {
  if (target.hp > 0) return

  const team = state.teams[side]
  if (team.pets[team.activeIndex]?.instanceId === target.instanceId) {
    team.activeIndex = null
  }
  const alreadyRecorded = events.some((event) =>
    event.kind === 'ko' && event.targetSide === side && event.targetPetInstanceId === target.instanceId
  )
  if (alreadyRecorded) return

  emitEvent(state, events, {
    side: actionSide,
    kind: 'ko',
    value: 0,
    targetSide: side,
    targetPetInstanceId: target.instanceId,
    message: `${target.name} 倒下了`,
  })
}

export function applyFixedDamage(state, events, { side, targetSide, target, amount, kind }) {
  const absorbed = Math.min(target.shield.value, amount)
  const hpLoss = Math.min(target.hp, amount - absorbed)
  target.shield.value -= absorbed
  target.hp -= hpLoss
  if (absorbed > 0) emitEvent(state, events, { side, kind: 'shield_absorb', value: absorbed, targetSide, targetPetInstanceId: target.instanceId, message: `${target.name} 的护盾吸收了 ${absorbed} 点伤害` })
  emitEvent(state, events, { side, kind, value: hpLoss, targetSide, targetPetInstanceId: target.instanceId, message: `${target.name} 受到 ${hpLoss} 点伤害` })
  markDefeated(state, events, targetSide, target, side)
  return { absorbed, hpLoss }
}

export function applyDamage(state, events, { side, actor, target, power }, config, rng) {
  const targetSide = side === 'player' ? 'enemy' : 'player'
  if (nextRandom(state, rng) < config.rules.damage.missChance) {
    emitEvent(state, events, {
      side,
      kind: 'miss',
      value: 0,
      targetSide,
      targetPetInstanceId: target.instanceId,
      message: `${actor.name} 的行动落空了`,
    })
    return { hit: false, hpLoss: 0 }
  }
  const crit = nextRandom(state, rng) < config.rules.damage.critChance
  const multiplier = crit ? config.rules.damage.critMultiplier : 1
  const attack = actor.baseAtk * (1 + actor.atkBuff.ratio)
  const coefficient = coefficientAgainst(actor.trigram, target.trigram, config, state.environment.current)
  const amount = Math.round(attack * power / 100 * coefficient * 100 / (100 + target.baseDef) * multiplier)
  const result = applyFixedDamage(state, events, { side, targetSide, target, amount, kind: crit ? 'crit' : 'hit' })
  return { hit: true, ...result }
}

export function selectAoeTargets(state, side, targets) {
  const team = state.teams[side === 'player' ? 'enemy' : 'player']
  const active = team.pets[team.activeIndex]
  const reserve = team.pets.find((pet) => pet.hp > 0 && pet.instanceId !== active?.instanceId)
  return [active, reserve].filter((pet) => pet && pet.hp > 0).slice(0, targets)
}

export function applySkillEffect(state, events, { side, actor, target, skill }, config, rng) {
  if (['damage_single', 'damage_burn', 'first_strike'].includes(skill.effectCode)) {
    const { hit } = applyDamage(state, events, { side, actor, target, power: skill.params.power }, config, rng)
    if (skill.effectCode === 'damage_burn' && hit && target.hp > 0) {
      const attack = actor.baseAtk * (1 + actor.atkBuff.ratio)
      target.burn = {
        damage: Math.round(attack * config.rules.burn.attackSnapshotPercent / 100),
        turns: skill.params.turns,
        sourceSide: side,
        sourcePetInstanceId: actor.instanceId,
      }
      emitEvent(state, events, {
        side, kind: 'burn_apply', value: target.burn.damage,
        targetSide: side === 'player' ? 'enemy' : 'player',
        targetPetInstanceId: target.instanceId, message: `${target.name} 被灼烧`,
      })
    }
    return
  }
  if (skill.effectCode === 'heal_pct') {
    const tideBonus = state.environment.current?.effect === 'tide' ? config.rules.environment.tideBonusPercent : 0
    const amount = Math.round(actor.maxHp * (skill.params.ratio + tideBonus) / 100)
    const healed = Math.min(actor.maxHp - actor.hp, amount)
    actor.hp += healed
    emitEvent(state, events, {
      side, kind: 'heal', value: healed, targetSide: side, targetPetInstanceId: actor.instanceId,
      message: `${actor.name} 恢复 ${healed} 点生命`,
    })
    return
  }
  if (skill.effectCode === 'shield_pct') {
    const tideBonus = state.environment.current?.effect === 'tide' ? config.rules.environment.tideBonusPercent : 0
    const amount = Math.round(actor.maxHp * (skill.params.ratio + tideBonus) / 100)
    actor.shield = { value: Math.max(actor.shield.value, amount), turns: skill.params.turns }
    emitEvent(state, events, {
      side, kind: 'shield_gain', value: actor.shield.value, targetSide: side, targetPetInstanceId: actor.instanceId,
      message: `${actor.name} 获得护盾`,
    })
    return
  }
  if (skill.effectCode === 'buff_stat') {
    const { stat, ratio, turns } = skill.params
    if (stat !== 'atk') throw new Error('斗法 V1 配置错误：V1 只支持攻击增益')
    actor.atkBuff = { ratio: ratio / 100, turns }
    emitEvent(state, events, {
      side, kind: 'buff', value: ratio, targetSide: side,
      targetPetInstanceId: actor.instanceId, message: `${actor.name} 获得攻击增益`,
    })
    return
  }
  if (skill.effectCode === 'stun') {
    const success = nextRandom(state, rng) * 100 < skill.params.chance
    if (success) target.stunCharges = 1
    emitEvent(state, events, {
      side, kind: success ? 'stun' : 'stun_resist', value: success ? 1 : 0,
      targetSide: side === 'player' ? 'enemy' : 'player', targetPetInstanceId: target.instanceId,
      message: success ? `${target.name} 将跳过下一次攻击` : `${target.name} 抵住了眩晕`,
    })
    return
  }
  if (skill.effectCode !== 'damage_aoe') throw new Error(`尚未支持的技能效果：${skill.effectCode}`)
  for (const target of selectAoeTargets(state, side, skill.params.targets)) {
    applyDamage(state, events, { side, actor, target, power: skill.params.power }, config, rng)
  }
}

export function tickBurnsAtomically(state, events) {
  const snapshots = []
  for (const side of ['player', 'enemy']) {
    const team = state.teams[side]
    const target = team.pets[team.activeIndex]
    if (!target?.burn) continue
    const absorbed = Math.min(target.shield.value, target.burn.damage)
    const hpLoss = Math.min(target.hp, target.burn.damage - absorbed)
    snapshots.push({ side, target, source: target.burn.sourceSide, absorbed, hpLoss })
  }
  for (const { target, absorbed, hpLoss } of snapshots) {
    target.shield.value -= absorbed
    target.hp -= hpLoss
  }
  for (const { side, target, source, absorbed, hpLoss } of snapshots) {
    const ownership = { side: source, targetSide: side, targetPetInstanceId: target.instanceId }
    if (absorbed > 0) {
      emitEvent(state, events, { ...ownership, kind: 'shield_absorb', value: absorbed, message: `${target.name} 的护盾吸收灼烧` })
    }
    emitEvent(state, events, { ...ownership, kind: 'burn', value: hpLoss, message: `${target.name} 受到灼烧伤害` })
    markDefeated(state, events, side, target, source)
  }
}
