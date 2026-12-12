import { markDefeated } from './effects.js'
import { nextRandom } from './random.js'
import { emitEvent } from './events.js'

export function forecastEnvironment(state, events, config, rng) {
  const candidates = config.environments.filter(item => item.key !== state.environment.lastKey)
  if (!candidates.length) throw new Error('斗法 V1 配置错误：不连续重复过滤后没有合法境象')
  const index = Math.floor(nextRandom(state, rng) * candidates.length)
  const selected = candidates[index]
  const forecast = JSON.parse(JSON.stringify(selected))
  if (forecast.effect === 'resonance') {
    const pairs = config.trigrams
      .filter(({ code, opposite }) => code < opposite)
      .map(({ code, opposite }) => [code, opposite])
    if (!pairs.length) throw new Error('斗法 V1 配置错误：共鸣没有合法对宫')
    forecast.params.pair = pairs[Math.floor(nextRandom(state, rng) * pairs.length)]
  }
  forecast.startTurn = state.turn + 1
  forecast.endTurn = state.turn + config.rules.environment.activeTurns
  state.environment.next = forecast
  emitEvent(state, events, {
    side: 'system', kind: 'environment_forecast', value: 0,
    environment: JSON.parse(JSON.stringify(forecast)), message: `预告境象：${forecast.name}`,
  })
}

export function prepareEnvironment(state, events, config, rng) {
  const environment = state.environment
  if (environment.current && state.turn > environment.current.endTurn) {
    environment.lastKey = environment.current.key
    emitEvent(state, events, {
      side: 'system', kind: 'environment_end', value: 0,
      environment: JSON.parse(JSON.stringify(environment.current)), message: '境象结束',
    })
    environment.current = null
  }
  if (environment.next?.startTurn === state.turn) {
    environment.current = environment.next
    environment.next = null
    emitEvent(state, events, {
      side: 'system', kind: 'environment_start', value: 0,
      environment: JSON.parse(JSON.stringify(environment.current)), message: `境象生效：${environment.current.name}`,
    })
  }
  const { firstForecastTurn, activeTurns, gapTurns } = config.rules.environment
  const elapsed = state.turn - firstForecastTurn
  if (!environment.next && elapsed >= 0 && elapsed % (activeTurns + gapTurns) === 0) {
    forecastEnvironment(state, events, config, rng)
  }
}

export function applyEnvironmentAtomically(state, events, swapped) {
  const environment = state.environment.current
  if (environment?.effect !== 'thunder') return

  const snapshots = []
  for (const side of ['player', 'enemy']) {
    const team = state.teams[side]
    const target = team.pets[team.activeIndex]
    if (!target || swapped[side]) continue
    const amount = Math.round(target.maxHp * environment.params.maxHpPercent / 100)
    const absorbed = Math.min(target.shield.value, amount)
    snapshots.push({ side, target, absorbed, hpLoss: Math.min(target.hp, amount - absorbed) })
  }
  for (const { target, absorbed, hpLoss } of snapshots) {
    target.shield.value -= absorbed
    target.hp -= hpLoss
  }
  for (const { side, target, absorbed, hpLoss } of snapshots) {
    const ownership = { side: 'system', targetSide: side, targetPetInstanceId: target.instanceId }
    if (absorbed > 0) {
      emitEvent(state, events, { ...ownership, kind: 'shield_absorb', value: absorbed, message: '护盾吸收雷泽伤害' })
    }
    emitEvent(state, events, { ...ownership, kind: 'environment_damage', value: hpLoss, message: '雷泽轰击主战宠' })
    markDefeated(state, events, side, target, 'system')
  }
}
