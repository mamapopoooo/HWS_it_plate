import { describe, expect, it } from 'vitest'
import { validateDuelV1Config } from '../config.js'
import { cloneConfig, sandboxConfig } from './fixtures.js'

describe('斗法 V1 隔离配置', () => {
  it('接受明确提案初值且保持学生效果池预算不变', () => {
    expect(validateDuelV1Config(sandboxConfig)).toBe(sandboxConfig)
    expect(sandboxConfig.rules.energy).toEqual({ max: 100, initial: 50, regen: 20 })
    expect(sandboxConfig.skillEffects.find((item) => item.code === 'damage_single').cost).toBe(40)
  })

  it.each(['', '   ', 42])('拒绝定义和引用一致的非法技能 ID %j', (id) => {
    const config = cloneConfig()
    const oldId = config.pets[0].skillIds[0]
    config.skills.find((skill) => skill.id === oldId).id = id
    for (const pet of config.pets) {
      pet.skillIds = pet.skillIds.map((ref) => ref === oldId ? id : ref)
    }
    expect(() => validateDuelV1Config(config)).toThrow('技能 ID 必须为非空字符串')
  })

  it('拒绝数量足够但 key 重复的境象池', () => {
    const config = cloneConfig()
    config.environments[1].key = config.environments[0].key
    expect(() => validateDuelV1Config(config)).toThrow('境象 key 重复')
  })

  it('拒绝槽数合法但引用不存在的技能', () => {
    const config = cloneConfig()
    config.pets[0].skillIds[0] = 'demo_missing'
    expect(() => validateDuelV1Config(config)).toThrow('技能 demo_missing 不存在')
  })

  it.each([0, 1])('境象池只有 %i 个 key 时拒绝配置', (count) => {
    const config = cloneConfig()
    config.environments = config.environments.slice(0, count)
    expect(() => validateDuelV1Config(config)).toThrow('境象池至少需要两个不同 key')
  })

  it('拒绝重复技能、超槽和未审核自定义技能', () => {
    const duplicate = cloneConfig()
    duplicate.pets[0].skillIds[1] = duplicate.pets[0].skillIds[0]
    expect(() => validateDuelV1Config(duplicate)).toThrow('技能 ID 重复')

    const overflow = cloneConfig()
    overflow.pets[0].skillIds = overflow.skills.map((skill) => skill.id)
    expect(() => validateDuelV1Config(overflow)).toThrow('超过品阶技能槽')

    const pending = cloneConfig()
    pending.skills[0].isCustom = true
    pending.skills[0].status = 'pending'
    expect(() => validateDuelV1Config(pending)).toThrow('未审核')
  })

  it.each([
    ['demo_burn', 'turns', 0, '灼烧持续回合'],
    ['demo_aoe', 'targets', 3, '群伤目标数'],
    ['demo_heal', 'ratio', 101, '治疗比例'],
    ['demo_shield', 'ratio', -1, '护盾比例'],
    ['demo_stun', 'chance', 101, '眩晕概率'],
  ])('拒绝 %s 的非法参数 %s', (skillId, key, value, label) => {
    const config = cloneConfig()
    config.skills.find((item) => item.id === skillId).params[key] = value
    expect(() => validateDuelV1Config(config)).toThrow(label)
  })
})
