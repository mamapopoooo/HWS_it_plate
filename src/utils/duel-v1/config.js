const check = (condition, message) => {
  if (!condition) throw new Error(`斗法 V1 配置错误：${message}`)
}
const integer = (value, min, max, label) => check(Number.isSafeInteger(value) && value >= min && value <= max, `${label} 应为 ${min}–${max} 的安全整数`)
const ratio = (value, min, max, label) => check(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max, `${label} 超出 ${min}–${max}`)
const unique = (items, label) => check(new Set(items).size === items.length, `${label}重复`)

export function validateDuelV1Config(config) {
  check(config && typeof config === 'object', '配置必须是对象')
  const { rules } = config
  check(rules.teamSize === 3, 'V1 队伍必须恰好三只')
  integer(rules.maxTurns, 1, 20, '回合上限')
  integer(rules.energy.max, 1, 1000, '灵力上限')
  integer(rules.energy.initial, 0, rules.energy.max, '开局灵力')
  integer(rules.energy.regen, 0, rules.energy.max, '回合灵力恢复')
  integer(rules.basicAttack.power, 1, 200, '普通攻击威力')
  ratio(rules.damage.missChance, 0, 1, '闪避率')
  ratio(rules.damage.critChance, 0, 1, '暴击率')
  ratio(rules.damage.critMultiplier, 1, 3, '暴击倍率')
  ratio(rules.damage.oppositeCoefficient, 1, 2, '对宫系数')
  integer(rules.burn.attackSnapshotPercent, 0, 100, '灼烧快照比例')
  integer(rules.environment.firstForecastTurn, 1, 20, '首次预告回合')
  integer(rules.environment.activeTurns, 1, 5, '境象生效回合')
  integer(rules.environment.gapTurns, 0, 5, '境象间隔')
  integer(rules.environment.tideBonusPercent, 0, 50, '灵潮加成')
  ratio(rules.environment.resonanceCoefficient, rules.damage.oppositeCoefficient, 3, '共鸣系数')

  check(Array.isArray(config.environments) && config.environments.length >= 2, '境象池至少需要两个不同 key')
  unique(config.environments.map((item) => item.key), '境象 key ')
  for (const environment of config.environments) {
    check(typeof environment.key === 'string' && environment.key.length > 0, '境象 key 不能为空')
    check(environment.params && typeof environment.params === 'object', `${environment.key} 缺少参数对象`)
    check(['thunder', 'tide', 'wind', 'resonance'].includes(environment.effect), `未知境象效果 ${environment.effect}`)
    if (environment.effect === 'thunder') integer(environment.params.maxHpPercent, 0, 50, '雷泽伤害比例')
  }

  const effectCodes = new Set(config.skillEffects.map((item) => item.code))
  unique(config.skills.map((item) => item.id), '技能 ID ')
  for (const skill of config.skills) {
    check(typeof skill.id === 'string' && skill.id.trim().length > 0, '技能 ID 必须为非空字符串')
    check(effectCodes.has(skill.effectCode), `${skill.id} 引用了未知效果`)
    integer(skill.cost, 0, rules.energy.max, `${skill.id} 灵力成本`)
    integer(skill.cooldown, 0, 10, `${skill.id} 冷却`)
    check(skill.status === 'active', `${skill.id} 未审核或已停用`)
    check(!skill.isCustom || skill.status === 'active', `${skill.id} 自定义技能未审核`)
    check(skill.params && typeof skill.params === 'object', `${skill.id} 缺少参数对象`)
    if (['damage_single', 'damage_burn', 'damage_aoe', 'first_strike'].includes(skill.effectCode)) {
      integer(skill.params.power, 1, 200, `${skill.id} 技能威力`)
    }
    if (skill.effectCode === 'damage_burn') integer(skill.params.turns, 1, 10, `${skill.id} 灼烧持续回合`)
    if (skill.effectCode === 'damage_aoe') integer(skill.params.targets, 1, 2, `${skill.id} 群伤目标数`)
    if (skill.effectCode === 'heal_pct') integer(skill.params.ratio, 0, 100, `${skill.id} 治疗比例`)
    if (skill.effectCode === 'shield_pct') {
      integer(skill.params.ratio, 0, 100, `${skill.id} 护盾比例`)
      integer(skill.params.turns, 1, 10, `${skill.id} 护盾持续回合`)
    }
    if (skill.effectCode === 'buff_stat') {
      check(skill.params.stat === 'atk', `${skill.id} 只支持攻击增益`)
      integer(skill.params.ratio, 0, 100, `${skill.id} 增益比例`)
      integer(skill.params.turns, 1, 10, `${skill.id} 增益持续回合`)
    }
    if (skill.effectCode === 'stun') integer(skill.params.chance, 0, 100, `${skill.id} 眩晕概率`)
  }

  const skillById = new Map(config.skills.map((item) => [item.id, item]))
  const tierById = new Map(config.tiers.map((item) => [item.tier, item]))
  unique(config.pets.map((item) => item.id), '宠物模板 ID ')
  for (const pet of config.pets) {
    const tier = tierById.get(pet.tier)
    check(tier, `${pet.id} 品阶不存在`)
    unique(pet.skillIds, `${pet.id} 技能 ID `)
    check(pet.skillIds.length <= tier.skillSlots, `${pet.id} 超过品阶技能槽`)
    for (const skillId of pet.skillIds) check(skillById.has(skillId), `${pet.id} 的技能 ${skillId} 不存在`)
  }
  return config
}
