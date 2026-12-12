import tiersSeed from '../../../../docs/seeds/tiers.json'
import trigramsSeed from '../../../../docs/seeds/trigrams.json'
import economySeed from '../../../../docs/seeds/economy.json'
import effectsSeed from '../../../../docs/seeds/skill_effects.json'
import sandbox from '../../../../docs/seeds/duel_v1_sandbox.json'

export const clone = (value) => JSON.parse(JSON.stringify(value))
export const cloneConfig = () => clone(sandboxConfig)
export const sandboxConfig = {
  tiers: tiersSeed.tiers,
  trigrams: trigramsSeed.trigrams,
  economy: economySeed,
  skillEffects: effectsSeed.effects,
  rules: sandbox.rules,
  skills: sandbox.skills,
  pets: sandbox.pets,
  environments: sandbox.environments,
}

const pets = (side) => [0, 1, 2].map((index) => ({
  instanceId: `${side}${index + 1}`,
  templateId: index === 1 ? 'demo_kun' : 'demo_qian',
  level: 1,
  awaken: 0,
}))
export const demoTeams = () => ({ player: { pets: pets('p') }, enemy: { pets: pets('e') } })
export const sequenceRng = (values) => {
  let cursor = 0
  const rng = () => values[Math.min(cursor++, values.length - 1)]
  rng.calls = () => cursor
  return rng
}
