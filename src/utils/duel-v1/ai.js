import { nextRandom } from './random.js'
import { coefficientAgainst } from './effects.js'

export function legalActions(state, side) {
  const team = state.teams[side]
  const actor = team.pets[team.activeIndex]
  if (!actor || actor.hp <= 0) return []

  const actions = [{ type: 'basic' }]
  for (const skill of actor.skills) {
    if (skill.remainingCooldown === 0 && skill.cost <= team.energy) {
      actions.push({ type: 'skill', skillId: skill.id })
    }
  }
  for (const pet of team.pets) {
    if (pet.hp > 0 && pet.instanceId !== actor.instanceId) {
      actions.push({ type: 'swap', petInstanceId: pet.instanceId })
    }
  }
  return actions
}

export function chooseAiIntent(state, config, rng) {
  const legal = legalActions(state, 'enemy')
  if (!legal.length) return { type: 'unavailable', reason: 'no_living_active_pet' }

  const { enemy, player } = state.teams
  const actor = enemy.pets[enemy.activeIndex]
  const target = player.pets[player.activeIndex]
  const attack = actor.baseAtk * (1 + actor.atkBuff.ratio)
  const coefficient = coefficientAgainst(actor.trigram, target.trigram, config, state.environment.current)
  const estimate = power => Math.round(attack * power / 100 * coefficient * 100 / (100 + target.baseDef))
  const durability = target.hp + target.shield.value
  const scored = legal.map(action => {
    if (action.type === 'basic') {
      return { action, score: Math.min(estimate(config.rules.basicAttack.power), durability) }
    }
    if (action.type === 'swap') {
      const reserve = enemy.pets.find(pet => pet.instanceId === action.petInstanceId)
      const environments = [state.environment.current, state.environment.next].filter(Boolean)
      const deltas = environments.map(environment => {
        const before = coefficientAgainst(target.trigram, actor.trigram, config, environment)
        const after = coefficientAgainst(target.trigram, reserve.trigram, config, environment)
        return Math.round((before - after) * 1000)
      })
      const matchup = deltas.length ? Math.max(...deltas) : 0
      const avoidance = environments.some(environment => environment.effect === 'thunder') ? 500 : 0
      return { action, score: matchup + avoidance + Math.round((1 - actor.hp / actor.maxHp) * 100) }
    }
    const skill = actor.skills.find(item => item.id === action.skillId)
    if (skill.effectCode === 'buff_stat') return { action, score: 100 }
    if (skill.effectCode === 'stun') {
      return { action, score: target.stunCharges ? -1000 : 500 }
    }
    if (skill.effectCode === 'heal_pct' || skill.effectCode === 'shield_pct') {
      const { current, next } = state.environment
      const tideBonus = current?.effect === 'tide' || next?.effect === 'tide' ? config.rules.environment.tideBonusPercent : 0
      const amount = Math.round(actor.maxHp * (skill.params.ratio + tideBonus) / 100)
      const score = skill.effectCode === 'heal_pct' ? Math.min(actor.maxHp - actor.hp, amount) * 4 : amount * 2
      return { action, score }
    }
    if (!['damage_single', 'damage_burn', 'damage_aoe', 'first_strike'].includes(skill.effectCode)) {
      throw new Error('尚未支持非伤害技能评分')
    }
    const damage = estimate(skill.params.power)
    const lethalBonus = damage >= durability ? 10000 : 0
    const burnBonus = skill.effectCode === 'damage_burn' ? 15 : 0
    return { action, score: Math.min(damage, durability) + lethalBonus + burnBonus }
  })
  const { action, score } = chooseHighest(scored, state, rng)
  return { ...action, score, targetSide: 'player', targetPosition: 'active' }
}

function chooseHighest(scored, state, rng) {
  const best = Math.max(...scored.map(item => item.score))
  const tied = scored.filter(item => item.score === best)
  return tied.length === 1 ? tied[0] : tied[Math.floor(nextRandom(state, rng) * tied.length)]
}

export function chooseAiReplacement(state, config, rng) {
  const living = state.teams.enemy.pets.filter(pet => pet.hp > 0)
  if (!living.length) return null
  const scored = living.map(pet => ({ pet, score: pet.hp * 1000 + pet.baseDef + pet.spd }))
  return chooseHighest(scored, state, rng).pet
}
