# 墨境斗法 V1 三宠轮换隔离核心实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不替换旧 `duel-core`、不接权威路由、不改页面的前提下，实现可供固定 RNG 测试完整重放的三宠轮换斗法 V1 隔离核心与独立演练配置。

**Architecture:** 新增 `src/utils/duel-v1/` 纯 JavaScript ES Modules，规则核心只接收 plain object、规范化配置和注入 RNG，不依赖 Vue、Express、SQLite 或 DOM。新参数只进入未被生产加载的 `docs/seeds/duel_v1_sandbox.json`；旧 `src/utils/duel-core.js`、`duel.ts`、现有页面和生产 seeds 保持原行为。核心内部保存完整日志和 RNG 游标，公开视图不暴露 seed、RNG 游标或未到公开时点的随机结果。

**Tech Stack:** JavaScript ES Modules、Node.js、Vitest、JSON、TypeScript 声明文件。

---

## 0. 基线、授权与不可逆边界

- 工作区 / 分支：`D:/课件/platform/pet-garden-kimi` / `dev-kimi`，已经是独立 linked worktree，不再创建嵌套 worktree。
- 设计：`docs/superpowers/specs/2026-12-04-duel-v1-three-pet-design.md`。
- 裁决：`docs/总审核结论-20261204.md` 的“KIMI KM09”节。
- 整合基线：`origin/dev-codex-integration-20261113@5759d6da319660f61d51d76c166ba01e92445d71`。
- KIMI 合并后基线：`da32b9d`；实测 36 文件 / 436 条既有测试全部通过，`vue-tsc --noEmit` 零错误。
- 普通攻击 50%、灵力 100/50/20、灼烧快照 15%、雷泽 8%、灵潮 +5 个百分点、共鸣 1.5、20 回合上限仅是隔离演练初值，不是生产平衡批准。
- 不修改 `server/routes/`、`src/api/`、`src/pages/`、`src/components/`、迁移、正式战绩、奖励或现有生产 seeds。
- 38 只正式宠物的技能内容补齐属于后续单独内容任务。本批只用虚构模板证明“按显式技能 ID 解析、拒绝缺失/重复/未审核/超槽”，不得把正式模板缺配置静默回退为全局效果池前 N 项。
- 每个任务按“写失败测试 → 观察预期失败 → 最小实现 → 定向及全量回归 → 提交”执行。不得删旧测试、放宽断言或提高全局超时来掩盖失败。

## 1. 裁决固化后的状态机

每回合只能按以下顺序前进：

1. `round_start`：进入新回合，公开当前境象；在需要预告的回合一次性抽取并公开下一境象及全部参数。
2. `ai_intent`：AI 只读当前公开状态，生成并锁定意图。此阶段独立于玩家指令。
3. `awaiting_player`：接受一个普通攻击、技能或主动轮换指令。
4. `swap`：双方有效主动轮换同时最先完成，固定以 player、enemy 顺序写事件，但结果不互相影响。
5. `first_strike` / `normal_action`：按优先级、速度和整场固定同速优先方排序；风穴只反转普通阶段速度顺序。
6. `environment`：当前境象的回合末效果作为一个双方原子单元结算，然后立即检查双方全灭。
7. `dot`：以同一快照计算双方主战灼烧的护盾吸收与生命损失，再同时应用；随后立即检查双方全灭。
8. `turn_limit`：若刚完成第 20 回合且无人全灭，依次比较存活数、全队生命比例，仍相同则平局；不再推进或补位。
9. `turn_advance`：恢复双方灵力，推进所有主战及后备的冷却、护盾、增益和灼烧持续时间。
10. `replacement`：只为空主战位置且仍有存活后备的一方补位。AI 立即选择；玩家需要选择时进入 `awaiting_replacement`，合法 `replace` 不消耗 RNG。
11. 下一轮：所有补位完成后才生成下一回合 AI 意图。战斗已结束时不得再生成境象、意图或行动事件。

关键例子：

- 玩家主战在普通阶段倒下，敌方主战此时尚未行动：敌方仍可行动；敌方指向已经空出的玩家主战位置的后续攻击取消，不重新选择后备，也不提前补位。
- CD 2 技能在第 1 回合实际执行时设 `remainingCooldown=2`，第 1 回合末变 1，第 2 回合不可用，第 2 回合末变 0，第 3 回合恢复。
- 双方主战均只剩 1 点生命且均有灼烧：先分别算出双方伤害并同时扣除，再以双方全灭判平局；不得因 player 先遍历而直接判 enemy 胜。
- 玩家提交冷却中技能：返回原状态、空事件和原 RNG 游标；不得把下一阶段 AI 意图可能需要的随机数记到这次拒绝上。

## 2. 文件结构与公共契约

```text
docs/seeds/duel_v1_sandbox.json       新增；隔离数值、虚构模板、技能和境象，不被生产导入
src/utils/duel-v1/config.js           配置与队伍契约校验
src/utils/duel-v1/random.js           注入 RNG、种子序列与游标恢复
src/utils/duel-v1/events.js           有序事件、完整日志和公开视图
src/utils/duel-v1/state.js            三宠实例和可序列化内部状态
src/utils/duel-v1/effects.js          伤害、护盾、治疗、增益、灼烧、眩晕
src/utils/duel-v1/environments.js     境象节奏、合法随机池和双方原子效果
src/utils/duel-v1/ai.js               合法行动、收益评分、同分随机和换入选择
src/utils/duel-v1/core.js             指令校验、排序、回合状态机、胜负
src/utils/duel-v1/index.js            纯核心公共出口
src/utils/duel-v1/index.d.ts          浏览器与服务端共享声明
src/utils/duel-v1/test/fixtures.js    虚构三宠队伍、序列 RNG 和快照辅助
src/utils/duel-v1/test/*.test.js      分模块固定 RNG 行为回归
```

公共 API 固定为：

```js
import {
  createBattle,
  submitPlayerAction,
  getPublicState,
  createSeededRandom,
  restoreSeededRandom,
  validateDuelV1Config,
} from './src/utils/duel-v1/index.js'

const created = createBattle({ battleId: 'demo-1', teams, config, rng })
const accepted = submitPlayerAction(created.state, { type: 'basic' }, config, rng)
const rejected = submitPlayerAction(accepted.state, { type: 'skill', skillId: 'bad' }, config, rng)
const publicState = getPublicState(accepted.state)
```

`createBattle` 对配置/组队错误抛出带“斗法 V1 配置错误”前缀的异常，因为战斗根本没有建立。`submitPlayerAction` 对非法指令返回 `{ ok:false, code, state:原对象, events:[] }`，不抛异常、不修改原状态。成功返回 `{ ok:true, state:新对象, events:本次新事件 }`。行动联合类型只有：

```ts
type DuelV1Action =
  | { type: 'basic' }
  | { type: 'skill'; skillId: string }
  | { type: 'swap'; petInstanceId: string }
  | { type: 'replace'; petInstanceId: string }
```

内部状态至少包含：

```ts
interface DuelV1State {
  schemaVersion: 1
  battleId: string
  turn: number
  phase: string
  status: 'active' | 'finished'
  winner: 'player' | 'enemy' | null
  result: null | { reason: 'wipe' | 'turn_limit'; winner: 'player' | 'enemy' | null }
  teams: Record<'player' | 'enemy', DuelV1Team>
  tieBreakSide: 'player' | 'enemy'
  environment: { current: object | null; next: object | null; lastKey: string | null }
  intents: { player: object | null; enemy: object | null }
  pendingReplacement: 'player' | null
  actionCursor: number
  eventCursor: number
  rngCursor: number
  log: DuelV1Event[]
}
```

每个宠物有独立 `instanceId`、`templateId`、`skillIds` 解析后的 `skills`、生命、基础属性、护盾、攻击增益、灼烧和 `stunCharges`。队伍保留固定 `pets` 顺序及 `activeIndex:number|null`。事件 `side` 仍表示行动方；目标事件必须同时写 `targetSide`、`targetPetInstanceId`，护盾获得用 `shield_gain`，护盾吸收用 `shield_absorb`，不再共用含混类型。

### Task 1: 建立隔离配置与严格校验

**Files:**

- Create: `docs/seeds/duel_v1_sandbox.json`
- Create: `src/utils/duel-v1/config.js`
- Create: `src/utils/duel-v1/test/fixtures.js`
- Test: `src/utils/duel-v1/test/config.test.js`

- [ ] **Step 1: 写配置和随机池失败测试**

```js
import { describe, expect, it } from 'vitest'
import { validateDuelV1Config } from '../config.js'
import { cloneConfig, sandboxConfig } from './fixtures.js'

describe('斗法 V1 隔离配置', () => {
  it('接受明确提案初值且保持学生效果池预算不变', () => {
    expect(validateDuelV1Config(sandboxConfig)).toBe(sandboxConfig)
    expect(sandboxConfig.rules.energy).toEqual({ max: 100, initial: 50, regen: 20 })
    expect(sandboxConfig.skillEffects.find((item) => item.code === 'damage_single').cost).toBe(40)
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
    overflow.pets[0].skillIds.push('demo_heal', 'demo_shield', 'demo_buff', 'demo_stun', 'demo_first')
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
```

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/config.test.js`

Expected: 因模块不存在而失败；不能先写实现再运行此测试。

- [ ] **Step 2: 新增完整隔离 JSON**

写入 `docs/seeds/duel_v1_sandbox.json`，顶层只包含 `schemaVersion`、`rules`、`skills`、`pets`、`environments`：

```json
{
  "schemaVersion": 1,
  "rules": {
    "teamSize": 3,
    "maxTurns": 20,
    "energy": { "max": 100, "initial": 50, "regen": 20 },
    "basicAttack": { "power": 50 },
    "damage": { "missChance": 0.08, "critChance": 0.12, "critMultiplier": 1.6, "oppositeCoefficient": 1.3 },
    "burn": { "attackSnapshotPercent": 15 },
    "environment": { "firstForecastTurn": 2, "activeTurns": 2, "gapTurns": 1, "tideBonusPercent": 5, "resonanceCoefficient": 1.5 }
  },
  "skills": [
    { "id": "demo_single", "effectCode": "damage_single", "name": "演练单攻", "cost": 40, "cooldown": 0, "status": "active", "isCustom": false, "params": { "power": 100 } },
    { "id": "demo_burn", "effectCode": "damage_burn", "name": "演练灼烧", "cost": 45, "cooldown": 0, "status": "active", "isCustom": false, "params": { "power": 70, "turns": 2 } },
    { "id": "demo_aoe", "effectCode": "damage_aoe", "name": "演练群伤", "cost": 50, "cooldown": 3, "status": "active", "isCustom": false, "params": { "power": 60, "targets": 2 } },
    { "id": "demo_heal", "effectCode": "heal_pct", "name": "演练治疗", "cost": 30, "cooldown": 2, "status": "active", "isCustom": false, "params": { "ratio": 25 } },
    { "id": "demo_shield", "effectCode": "shield_pct", "name": "演练护盾", "cost": 30, "cooldown": 0, "status": "active", "isCustom": false, "params": { "ratio": 20, "turns": 2 } },
    { "id": "demo_buff", "effectCode": "buff_stat", "name": "演练增益", "cost": 25, "cooldown": 0, "status": "active", "isCustom": false, "params": { "stat": "atk", "ratio": 20, "turns": 2 } },
    { "id": "demo_stun", "effectCode": "stun", "name": "演练眩晕", "cost": 35, "cooldown": 0, "status": "active", "isCustom": false, "params": { "chance": 60 } },
    { "id": "demo_first", "effectCode": "first_strike", "name": "演练先制", "cost": 20, "cooldown": 0, "status": "active", "isCustom": false, "params": { "power": 60 } }
  ],
  "pets": [
    { "id": "demo_qian", "name": "演练乾兽", "pinyin": "yǎn liàn qián shòu", "tier": 3, "trigram": "qian", "skillIds": ["demo_single", "demo_burn", "demo_aoe", "demo_first"] },
    { "id": "demo_kun", "name": "演练坤兽", "pinyin": "yǎn liàn kūn shòu", "tier": 3, "trigram": "kun", "skillIds": ["demo_heal", "demo_shield", "demo_buff", "demo_stun"] }
  ],
  "environments": [
    { "key": "thunder", "name": "雷泽", "effect": "thunder", "params": { "maxHpPercent": 8 } },
    { "key": "tide", "name": "灵潮", "effect": "tide", "params": {} },
    { "key": "wind", "name": "风穴", "effect": "wind", "params": {} },
    { "key": "resonance", "name": "卦象共鸣", "effect": "resonance", "params": {} }
  ]
}
```

`fixtures.js` 完整导出配置、虚构队伍和序列 RNG：

```js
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
```

- [ ] **Step 3: 实现完整范围与引用校验**

```js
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
```

- [ ] **Step 4: 验证并提交配置切片**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/config.test.js src/utils/duel-core.test.js src/utils/duel.test.ts`

Expected: 新配置测试通过，旧 24 条斗法回归保持通过。

Run: `node docs/seeds/_validate.mjs`

Expected: 既有 seeds 一致；新文件名会出现在 JSON 清单，不被生产加载。

```bash
git add docs/seeds/duel_v1_sandbox.json src/utils/duel-v1/config.js src/utils/duel-v1/test/fixtures.js src/utils/duel-v1/test/config.test.js
git commit -m "test(duel-v1): 建立隔离配置与严格校验"
```

### Task 2: 建立可序列化状态、事件和 RNG 游标

**Files:**

- Create: `src/utils/duel-v1/random.js`
- Create: `src/utils/duel-v1/events.js`
- Create: `src/utils/duel-v1/state.js`
- Test: `src/utils/duel-v1/test/state.test.js`

- [ ] **Step 1: 写序列化、实例归属与 RNG 游标失败测试**

```js
import { describe, expect, it } from 'vitest'
import { createSeededRandom, restoreSeededRandom } from '../random.js'
import { createInitialState } from '../state.js'
import { getPublicState } from '../events.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

it('三个不同实例可共享模板且状态可 JSON 往返', () => {
  const teams = demoTeams()
  teams.player.pets[1].templateId = 'demo_qian'
  const state = createInitialState({ battleId: 'json-1', teams, config: sandboxConfig, rng: sequenceRng([0.2]) })
  expect(state.teams.player.activeIndex).toBe(0)
  expect(state.teams.player.pets.map((pet) => pet.instanceId)).toEqual(['p1', 'p2', 'p3'])
  expect(JSON.parse(JSON.stringify(state))).toEqual(state)
})

it('同种子恢复游标后继续产生相同序列', () => {
  const first = createSeededRandom(42)
  const expected = [first(), first(), first()]
  const restored = restoreSeededRandom(42, 2)
  expect(restored()).toBe(expected[2])
})

it('公开状态不包含 seed、RNG 游标或函数', () => {
  const state = createInitialState({ battleId: 'public-1', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.9]) })
  const publicState = getPublicState(state)
  expect(publicState).not.toHaveProperty('rngCursor')
  expect(publicState).not.toHaveProperty('seed')
  expect(JSON.stringify(publicState)).not.toContain('function')
})

it.each([
  [{ level: 0, awaken: 0 }, '等级无效'],
  [{ level: 8, awaken: 0 }, '超过等级上限'],
  [{ level: 1, awaken: 4 }, '超过觉醒上限'],
])('拒绝越界成长值 %j', (growth, message) => {
  const teams = demoTeams()
  Object.assign(teams.player.pets[0], growth)
  expect(() => createInitialState({ battleId: 'growth', teams, config: sandboxConfig, rng: sequenceRng([0.2]) })).toThrow(message)
})
```

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/state.test.js`

Expected: 模块不存在而失败。

- [ ] **Step 2: 实现随机数、事件和状态构造**

`random.js` 完整内容：

```js
export function nextRandom(state, rng) {
  const value = rng()
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
    throw new Error('斗法 V1 RNG 必须返回 [0, 1) 的有限数值')
  }
  state.rngCursor += 1
  return value
}

export function createSeededRandom(seed) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('斗法 V1 seed 必须为 uint32')
  let current = seed >>> 0
  return () => {
    current = (Math.imul(current, 1664525) + 1013904223) >>> 0
    return current / 4294967296
  }
}

export function restoreSeededRandom(seed, cursor) {
  const rng = createSeededRandom(seed)
  if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('斗法 V1 RNG 游标无效')
  for (let index = 0; index < cursor; index += 1) rng()
  return rng
}
```

`events.js` 完整内容：

```js
const clone = (value) => JSON.parse(JSON.stringify(value))

export function emitEvent(state, events, event) {
  const complete = {
    seq: state.eventCursor + 1,
    turn: state.turn,
    phase: state.phase,
    actionSeq: state.actionCursor,
    ...event,
  }
  state.eventCursor = complete.seq
  state.log.push(complete)
  events.push(clone(complete))
  return complete
}

export function getPublicState(state) {
  const result = clone(state)
  delete result.rngCursor
  delete result.log
  return result
}
```

`state.js` 使用旧核心只读公式，不复用其技能截取逻辑：

```js
import { statsOf } from '../../duel-core.js'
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
  checkTeam(new Set(input.pets.map((pet) => pet.instanceId)).size === input.pets.length, '同一队宠物实例 ID 必须不同')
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

export const activePet = (state, side) => {
  const team = state.teams[side]
  return team.activeIndex === null ? null : team.pets[team.activeIndex]
}
export const otherSide = (side) => side === 'player' ? 'enemy' : 'player'
export const livingPets = (team) => team.pets.filter((pet) => pet.hp > 0)
```

`createInitialState` 的 RNG 游标只能由 `nextRandom` 递增；先构造完整 `state`，再抽取整场固定的同速优先方，不得另设第二套游标或在恢复时重复抽取。

- [ ] **Step 3: 验证并提交状态切片**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/state.test.js src/utils/duel-v1/test/config.test.js`

Expected: 全部通过；状态中无函数、类实例或数据库句柄。

```bash
git add src/utils/duel-v1/random.js src/utils/duel-v1/events.js src/utils/duel-v1/state.js src/utils/duel-v1/test/state.test.js
git commit -m "feat(duel-v1): 建立可序列化三宠状态与随机游标"
```

### Task 3: 实现显式技能效果与固定 RNG 顺序

**Files:**

- Create: `src/utils/duel-v1/effects.js`
- Test: `src/utils/duel-v1/test/effects.test.js`

- [ ] **Step 1: 写伤害、群伤、护盾、增益、灼烧和眩晕失败测试**

```js
import { describe, expect, it } from 'vitest'
import { applyDamage, applySkillEffect, coefficientAgainst, tickBurnsAtomically } from '../effects.js'
import { createInitialState } from '../state.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

const makeState = () => createInitialState({ battleId: 'effects', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })

it('单体先闪避，只有命中才抽暴击', () => {
  const state = makeState()
  const actor = state.teams.player.pets[0]
  const target = state.teams.enemy.pets[0]
  const events = []
  expect(applyDamage(state, events, { side: 'player', actor, target, power: 100 }, sandboxConfig, sequenceRng([0.07])).hit).toBe(false)
  expect(target.hp).toBe(target.maxHp)
  expect(events.map((event) => event.kind)).toEqual(['miss'])
})

it('群伤只选择主战和第一只存活后备，不重复实例', () => {
  const state = makeState()
  state.teams.enemy.pets[1].hp = 0
  const actor = state.teams.player.pets[0]
  const skill = actor.skills.find((item) => item.id === 'demo_aoe')
  const events = []
  applySkillEffect(state, events, { side: 'player', actor, skill }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5, 0.5]))
  expect(events.filter((event) => ['hit', 'crit', 'miss'].includes(event.kind)).map((event) => event.targetPetInstanceId)).toEqual(['e1', 'e3'])
})

it('群伤只剩一个存活目标时不重复攻击主战', () => {
  const state = makeState()
  state.teams.enemy.pets[1].hp = 0
  state.teams.enemy.pets[2].hp = 0
  const actor = state.teams.player.pets[0]
  const skill = actor.skills.find((item) => item.id === 'demo_aoe')
  const events = []
  const rng = sequenceRng([0.5, 0.5])
  applySkillEffect(state, events, { side: 'player', actor, skill }, sandboxConfig, rng)
  expect(events.filter((event) => ['hit', 'crit', 'miss'].includes(event.kind)).map((event) => event.targetPetInstanceId)).toEqual(['e1'])
  expect(rng.calls()).toBe(2)
})

it('灵潮治疗增加五个百分点且不追溯既有生命', () => {
  const state = makeState()
  const actor = state.teams.player.pets[1]
  actor.hp = 50
  state.environment.current = { effect: 'tide' }
  const skill = actor.skills.find((item) => item.id === 'demo_heal')
  applySkillEffect(state, [], { side: 'player', actor, skill }, sandboxConfig, sequenceRng([0.5]))
  expect(actor.hp).toBe(80)
  state.environment.current = null
  applySkillEffect(state, [], { side: 'player', actor, skill }, sandboxConfig, sequenceRng([0.5]))
  expect(actor.hp).toBe(100)
})

it('重复护盾取较高值并刷新，增益不叠倍率', () => {
  const state = makeState()
  const actor = state.teams.player.pets[1]
  actor.shield = { value: 999, turns: 1 }
  applySkillEffect(state, [], { side: 'player', actor, skill: actor.skills.find((item) => item.id === 'demo_shield') }, sandboxConfig, sequenceRng([0.5]))
  expect(actor.shield.value).toBe(999)
  expect(actor.shield.turns).toBe(2)
  const buff = actor.skills.find((item) => item.id === 'demo_buff')
  applySkillEffect(state, [], { side: 'player', actor, skill: buff }, sandboxConfig, sequenceRng([0.5]))
  applySkillEffect(state, [], { side: 'player', actor, skill: buff }, sandboxConfig, sequenceRng([0.5]))
  expect(actor.atkBuff).toEqual({ ratio: 0.2, turns: 2 })
})

it('灼烧快照包含命中时增益，双方 DOT 同时应用并允许双灭', () => {
  const state = makeState()
  const player = state.teams.player.pets[0]
  const enemy = state.teams.enemy.pets[0]
  player.hp = 1
  enemy.hp = 1
  player.burn = { damage: 1, turns: 2, sourceSide: 'enemy', sourcePetInstanceId: 'e1' }
  enemy.burn = { damage: 1, turns: 2, sourceSide: 'player', sourcePetInstanceId: 'p1' }
  tickBurnsAtomically(state, [])
  expect([player.hp, enemy.hp]).toEqual([0, 0])
})

it('眩晕只抽一次且最多保留一次行动跳过', () => {
  const state = makeState()
  const actor = state.teams.player.pets[1]
  const target = state.teams.enemy.pets[0]
  const skill = actor.skills.find((item) => item.id === 'demo_stun')
  const rng = sequenceRng([0.59, 0.59])
  applySkillEffect(state, [], { side: 'player', actor, target, skill }, sandboxConfig, rng)
  applySkillEffect(state, [], { side: 'player', actor, target, skill }, sandboxConfig, rng)
  expect(target.stunCharges).toBe(1)
  expect(rng.calls()).toBe(2)
})

it('灼烧重复施加覆盖来源、快照和回合，来源倒下不移除', () => {
  const state = makeState()
  const actor = state.teams.player.pets[0]
  const target = state.teams.enemy.pets[0]
  const skill = actor.skills.find((item) => item.id === 'demo_burn')
  applySkillEffect(state, [], { side: 'player', actor, target, skill }, sandboxConfig, sequenceRng([0.5, 0.5]))
  actor.baseAtk *= 2
  applySkillEffect(state, [], { side: 'player', actor, target, skill }, sandboxConfig, sequenceRng([0.5, 0.5]))
  const snapshot = target.burn.damage
  actor.hp = 0
  expect(target.burn).toMatchObject({ turns: 2, sourcePetInstanceId: 'p1' })
  expect(target.burn.damage).toBe(snapshot)
  expect(target.burn.damage).toBeGreaterThan(0)
})

it('共鸣只替换指定对宫，多卦仍按防守方最优聚合', () => {
  const environment = { effect: 'resonance', params: { pair: ['qian', 'kun'] } }
  expect(coefficientAgainst('qian', 'kun', sandboxConfig, environment)).toBe(1.5)
  expect(coefficientAgainst('li', 'kan', sandboxConfig, environment)).toBe(1.3)
  expect(coefficientAgainst('qian,li', 'kun,zhen', sandboxConfig, environment)).toBe(1)
  expect(coefficientAgainst('zhen,dui', 'xun', sandboxConfig, environment)).toBe(1.3)
})
```

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/effects.test.js`

Expected: 模块不存在而失败。

- [ ] **Step 2: 实现目标字段、属性系数和原子伤害**

`effects.js` 导出以下完整基础函数；所有事件通过 `emitEvent`，禁止直接写无序号事件：

```js
import { emitEvent } from './events.js'
import { activePet, otherSide } from './state.js'
import { nextRandom } from './random.js'

export const effectiveAttack = (pet) => pet.baseAtk * (1 + pet.atkBuff.ratio)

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
  if (team.activeIndex !== null && team.pets[team.activeIndex].instanceId === target.instanceId) team.activeIndex = null
  if (!events.some((event) => event.kind === 'ko' && event.targetPetInstanceId === target.instanceId)) {
    emitEvent(state, events, { side: actionSide, kind: 'ko', value: 0, targetSide: side, targetPetInstanceId: target.instanceId, message: `${target.name} 倒下了` })
  }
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
  const targetSide = otherSide(side)
  if (nextRandom(state, rng) < config.rules.damage.missChance) {
    emitEvent(state, events, { side, kind: 'miss', value: 0, targetSide, targetPetInstanceId: target.instanceId, message: `${actor.name} 的行动落空了` })
    return { hit: false, hpLoss: 0 }
  }
  const crit = nextRandom(state, rng) < config.rules.damage.critChance
  const coefficient = coefficientAgainst(actor.trigram, target.trigram, config, state.environment.current)
  const raw = Math.round(effectiveAttack(actor) * power / 100 * coefficient * 100 / (100 + target.baseDef) * (crit ? config.rules.damage.critMultiplier : 1))
  const result = applyFixedDamage(state, events, { side, targetSide, target, amount: raw, kind: crit ? 'crit' : 'hit' })
  return { hit: true, ...result }
}

export function selectAoeTargets(state, side, targets) {
  const enemySide = otherSide(side)
  const team = state.teams[enemySide]
  const active = activePet(state, enemySide)
  const reserve = team.pets.find((pet) => pet.hp > 0 && pet.instanceId !== active?.instanceId)
  return [active, reserve].filter(Boolean).slice(0, targets)
}
```

- [ ] **Step 3: 实现全部八类效果和双方灼烧快照**

```js
export function applySkillEffect(state, events, { side, actor, target, skill }, config, rng) {
  const targetSide = otherSide(side)
  const effect = skill.effectCode
  if (['damage_single', 'damage_burn', 'first_strike'].includes(effect)) {
    const result = applyDamage(state, events, { side, actor, target, power: skill.params.power }, config, rng)
    if (effect === 'damage_burn' && result.hit && target.hp > 0) {
      target.burn = { damage: Math.round(effectiveAttack(actor) * config.rules.burn.attackSnapshotPercent / 100), turns: skill.params.turns, sourceSide: side, sourcePetInstanceId: actor.instanceId }
      emitEvent(state, events, { side, kind: 'burn_apply', value: target.burn.damage, targetSide, targetPetInstanceId: target.instanceId, message: `${target.name} 获得灼烧` })
    }
    return
  }
  if (effect === 'damage_aoe') {
    for (const item of selectAoeTargets(state, side, skill.params.targets)) {
      applyDamage(state, events, { side, actor, target: item, power: skill.params.power }, config, rng)
    }
    return
  }
  if (effect === 'heal_pct') {
    const tide = state.environment.current?.effect === 'tide' ? config.rules.environment.tideBonusPercent : 0
    const healed = Math.min(actor.maxHp - actor.hp, Math.round(actor.maxHp * (skill.params.ratio + tide) / 100))
    actor.hp += healed
    emitEvent(state, events, { side, kind: 'heal', value: healed, targetSide: side, targetPetInstanceId: actor.instanceId, message: `${actor.name} 恢复 ${healed} 点生命` })
    return
  }
  if (effect === 'shield_pct') {
    const tide = state.environment.current?.effect === 'tide' ? config.rules.environment.tideBonusPercent : 0
    const amount = Math.round(actor.maxHp * (skill.params.ratio + tide) / 100)
    actor.shield = { value: Math.max(actor.shield.value, amount), turns: skill.params.turns }
    emitEvent(state, events, { side, kind: 'shield_gain', value: actor.shield.value, targetSide: side, targetPetInstanceId: actor.instanceId, message: `${actor.name} 获得护盾` })
    return
  }
  if (effect === 'buff_stat') {
    if (skill.params.stat !== 'atk') throw new Error('斗法 V1 配置错误：V1 只支持攻击增益')
    actor.atkBuff = { ratio: skill.params.ratio / 100, turns: skill.params.turns }
    emitEvent(state, events, { side, kind: 'buff', value: skill.params.ratio, targetSide: side, targetPetInstanceId: actor.instanceId, message: `${actor.name} 获得攻击增益` })
    return
  }
  if (effect === 'stun') {
    const success = nextRandom(state, rng) * 100 < skill.params.chance
    if (success) target.stunCharges = 1
    emitEvent(state, events, { side, kind: success ? 'stun' : 'stun_resist', value: success ? 1 : 0, targetSide, targetPetInstanceId: target.instanceId, message: success ? `${target.name} 将跳过下一次攻击` : `${target.name} 稳住了身形` })
    return
  }
  throw new Error(`斗法 V1 配置错误：未知技能效果 ${effect}`)
}

export function tickBurnsAtomically(state, events) {
  const snapshots = ['player', 'enemy'].map((side) => {
    const target = activePet(state, side)
    if (!target?.burn) return null
    const amount = target.burn.damage
    const absorbed = Math.min(target.shield.value, amount)
    const hpLoss = Math.min(target.hp, amount - absorbed)
    return { side, target, amount, absorbed, hpLoss }
  })
  for (const snapshot of snapshots) {
    if (!snapshot) continue
    snapshot.target.shield.value -= snapshot.absorbed
    snapshot.target.hp -= snapshot.hpLoss
  }
  for (const snapshot of snapshots) {
    if (!snapshot) continue
    const source = snapshot.target.burn.sourceSide
    if (snapshot.absorbed > 0) emitEvent(state, events, { side: source, kind: 'shield_absorb', value: snapshot.absorbed, targetSide: snapshot.side, targetPetInstanceId: snapshot.target.instanceId, message: `${snapshot.target.name} 的护盾吸收灼烧` })
    emitEvent(state, events, { side: source, kind: 'burn', value: snapshot.hpLoss, targetSide: snapshot.side, targetPetInstanceId: snapshot.target.instanceId, message: `${snapshot.target.name} 受到灼烧伤害` })
    markDefeated(state, events, snapshot.side, snapshot.target, source)
  }
}
```

`tickBurnsAtomically` 只负责同一阶段计算和应用；全灭检查由核心在此函数返回后立即执行，避免效果模块抢先判胜。

- [ ] **Step 4: 验证固定调用顺序并提交**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/effects.test.js src/utils/duel-v1/test/state.test.js src/utils/duel-v1/test/config.test.js`

Expected: 全部通过；群伤 RNG 顺序由事件与序列游标共同证明，后备已倒下时选择下一只且不重复。

```bash
git add src/utils/duel-v1/effects.js src/utils/duel-v1/test/effects.test.js
git commit -m "feat(duel-v1): 实现显式技能效果与原子持续伤害"
```

### Task 4: 实现境象预告、合法随机池与原子环境效果

**Files:**

- Create: `src/utils/duel-v1/environments.js`
- Test: `src/utils/duel-v1/test/environments.test.js`

- [ ] **Step 1: 写节奏、不连续重复和雷泽双灭失败测试**

```js
import { describe, expect, it } from 'vitest'
import { prepareEnvironment, applyEnvironmentAtomically } from '../environments.js'
import { createInitialState } from '../state.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

it('第2回合预告，第3至4回合生效，第5回合间隔并预告', () => {
  const state = createInitialState({ battleId: 'env', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  const rng = sequenceRng([0, 0, 0])
  prepareEnvironment(state, [], sandboxConfig, rng)
  for (const turn of [2, 3, 4, 5]) {
    state.turn = turn
    prepareEnvironment(state, [], sandboxConfig, rng)
  }
  expect(state.environment.next.startTurn).toBe(6)
  expect(state.environment.next.endTurn).toBe(7)
  expect(state.environment.current).toBeNull()
  expect(state.environment.lastKey).not.toBeNull()
})

it('不连续重复通过过滤合法池一次抽取，不重抽', () => {
  const state = createInitialState({ battleId: 'pool', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.turn = 5
  state.environment.lastKey = 'thunder'
  prepareEnvironment(state, [], sandboxConfig, sequenceRng([0]))
  expect(state.environment.next.key).toBe('tide')
})

it('雷泽先算双方伤害再同时应用，允许双方全灭', () => {
  const state = createInitialState({ battleId: 'thunder', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.environment.current = { key: 'thunder', effect: 'thunder', params: { maxHpPercent: 100 }, startTurn: 3, endTurn: 4 }
  for (const side of ['player', 'enemy']) {
    const pet = state.teams[side].pets[0]
    pet.hp = 1
    pet.maxHp = 1
  }
  applyEnvironmentAtomically(state, [], { player: false, enemy: false }, sandboxConfig)
  expect(state.teams.player.pets[0].hp).toBe(0)
  expect(state.teams.enemy.pets[0].hp).toBe(0)
})

it('雷泽跳过主动轮换方和空主战位置，护盾仍先吸收', () => {
  const state = createInitialState({ battleId: 'thunder-target', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.environment.current = { key: 'thunder', effect: 'thunder', params: { maxHpPercent: 8 }, startTurn: 3, endTurn: 4 }
  state.teams.player.pets[0].shield = { value: 10, turns: 1 }
  state.teams.enemy.activeIndex = null
  const events = []
  applyEnvironmentAtomically(state, events, { player: false, enemy: false }, sandboxConfig)
  expect(state.teams.player.pets[0].hp).toBe(state.teams.player.pets[0].maxHp)
  expect(state.teams.player.pets[0].shield.value).toBe(2)
  expect(events.filter((event) => event.kind === 'environment_damage')).toHaveLength(1)
  const hp = state.teams.player.pets[0].hp
  applyEnvironmentAtomically(state, [], { player: true, enemy: false }, sandboxConfig)
  expect(state.teams.player.pets[0].hp).toBe(hp)
})

it('共鸣对宫在预告时固定，生效阶段不重抽', () => {
  const state = createInitialState({ battleId: 'forecast-params', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.turn = 2
  const config = { ...sandboxConfig, environments: [{ key: 'resonance', name: '卦象共鸣', effect: 'resonance', params: {} }, { key: 'tide', name: '灵潮', effect: 'tide', params: {} }] }
  const rng = sequenceRng([0, 0.75])
  prepareEnvironment(state, [], config, rng)
  const forecast = JSON.parse(JSON.stringify(state.environment.next))
  expect(forecast.params.pair).toEqual(['gen', 'dui'])
  state.turn = 3
  prepareEnvironment(state, [], config, sequenceRng([0.99]))
  expect(state.environment.current).toEqual(forecast)
})
```

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/environments.test.js`

Expected: 模块不存在而失败。

- [ ] **Step 2: 实现境象调度与无重抽选择**

```js
import { emitEvent } from './events.js'
import { activePet } from './state.js'
import { nextRandom } from './random.js'

const copy = (value) => JSON.parse(JSON.stringify(value))

function oppositePairs(config) {
  const pairs = []
  for (const trigram of config.trigrams) {
    if (trigram.code < trigram.opposite) pairs.push([trigram.code, trigram.opposite])
  }
  if (!pairs.length) throw new Error('斗法 V1 配置错误：共鸣没有合法对宫')
  return pairs
}

export function forecastEnvironment(state, events, config, rng) {
  const candidates = config.environments.filter((item) => item.key !== state.environment.lastKey)
  if (!candidates.length) throw new Error('斗法 V1 配置错误：不连续重复过滤后没有合法境象')
  const selected = copy(candidates[Math.floor(nextRandom(state, rng) * candidates.length)])
  if (selected.effect === 'resonance') {
    const pairs = oppositePairs(config)
    selected.params.pair = pairs[Math.floor(nextRandom(state, rng) * pairs.length)]
  }
  selected.startTurn = state.turn + 1
  selected.endTurn = state.turn + config.rules.environment.activeTurns
  state.environment.next = selected
  emitEvent(state, events, { side: 'system', kind: 'environment_forecast', value: 0, environment: copy(selected), message: `预告境象：${selected.name}` })
}

export function prepareEnvironment(state, events, config, rng) {
  const rules = config.rules.environment
  if (state.environment.current && state.turn > state.environment.current.endTurn) {
    state.environment.lastKey = state.environment.current.key
    emitEvent(state, events, { side: 'system', kind: 'environment_end', value: 0, environment: copy(state.environment.current), message: '境象结束' })
    state.environment.current = null
  }
  if (state.environment.next && state.environment.next.startTurn === state.turn) {
    state.environment.current = state.environment.next
    state.environment.next = null
    emitEvent(state, events, { side: 'system', kind: 'environment_start', value: 0, environment: copy(state.environment.current), message: `境象生效：${state.environment.current.name}` })
  }
  const cycle = rules.activeTurns + rules.gapTurns
  const shouldForecast = state.turn === rules.firstForecastTurn || (state.turn > rules.firstForecastTurn && (state.turn - rules.firstForecastTurn) % cycle === 0)
  if (shouldForecast && !state.environment.next) forecastEnvironment(state, events, config, rng)
}

export function applyEnvironmentAtomically(state, events, swapped, config) {
  const environment = state.environment.current
  if (environment?.effect !== 'thunder') return
  const snapshots = ['player', 'enemy'].flatMap((side) => {
    const target = activePet(state, side)
    if (!target || swapped[side]) return []
    const amount = Math.round(target.maxHp * environment.params.maxHpPercent / 100)
    return [{ side, target, absorbed: Math.min(target.shield.value, amount), hpLoss: Math.min(target.hp, amount - Math.min(target.shield.value, amount)) }]
  })
  for (const item of snapshots) {
    item.target.shield.value -= item.absorbed
    item.target.hp -= item.hpLoss
  }
  for (const item of snapshots) {
    if (item.absorbed) emitEvent(state, events, { side: 'system', kind: 'shield_absorb', value: item.absorbed, targetSide: item.side, targetPetInstanceId: item.target.instanceId, message: '护盾吸收雷泽伤害' })
    emitEvent(state, events, { side: 'system', kind: 'environment_damage', value: item.hpLoss, targetSide: item.side, targetPetInstanceId: item.target.instanceId, message: '雷泽轰击主战宠' })
    if (item.target.hp === 0) {
      state.teams[item.side].activeIndex = null
      emitEvent(state, events, { side: 'system', kind: 'ko', value: 0, targetSide: item.side, targetPetInstanceId: item.target.instanceId, message: `${item.target.name} 倒下了` })
    }
  }
}
```

- [ ] **Step 3: 验证并提交境象模块**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/environments.test.js src/utils/duel-v1/test/effects.test.js`

Expected: 全部通过；主动轮换规避、空主战位置、护盾吸收、预告参数固定均由上述断言覆盖，灵潮执行时比例留待核心回合测试。

```bash
git add src/utils/duel-v1/environments.js src/utils/duel-v1/test/environments.test.js
git commit -m "feat(duel-v1): 实现公开境象节奏与原子雷泽"
```

### Task 5: 实现可解释 AI 意图和补位选择

**Files:**

- Create: `src/utils/duel-v1/ai.js`
- Test: `src/utils/duel-v1/test/ai.test.js`

- [ ] **Step 1: 写信息边界、合法行动、同分 RNG 和控制避免浪费测试**

```js
import { describe, expect, it } from 'vitest'
import { chooseAiIntent, legalActions } from '../ai.js'
import { createInitialState } from '../state.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

it('AI 只使用公开状态，在玩家指令前独立锁定', () => {
  const state = createInitialState({ battleId: 'ai', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  const first = chooseAiIntent(state, sandboxConfig, sequenceRng([0.5]))
  state.intents.player = { type: 'swap', petInstanceId: 'p2' }
  const second = chooseAiIntent(state, sandboxConfig, sequenceRng([0.5]))
  expect(second).toEqual(first)
})

it('灵力不足和冷却技能不进入合法行动，普通攻击始终保留', () => {
  const state = createInitialState({ battleId: 'legal', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.teams.enemy.energy = 0
  for (const skill of state.teams.enemy.pets[0].skills) skill.remainingCooldown = 1
  expect(legalActions(state, 'enemy', sandboxConfig)).toContainEqual({ type: 'basic' })
  expect(legalActions(state, 'enemy', sandboxConfig).some((action) => action.type === 'skill')).toBe(false)
})

it('唯一最高分不消耗 RNG，同分才调用一次', () => {
  const state = createInitialState({ battleId: 'tie', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  const enemy = state.teams.enemy
  enemy.energy = 0
  for (const skill of enemy.pets[0].skills) skill.remainingCooldown = 1
  enemy.pets[1].hp = 0
  enemy.pets[2].hp = 0
  const unique = sequenceRng([0.99])
  expect(chooseAiIntent(state, sandboxConfig, unique)).toMatchObject({ type: 'basic' })
  expect(unique.calls()).toBe(0)

  enemy.pets[0].hp = 1
  enemy.pets[0].trigram = 'kun'
  enemy.pets[1].hp = enemy.pets[1].maxHp
  enemy.pets[2].hp = enemy.pets[2].maxHp
  enemy.pets[1].trigram = 'qian'
  enemy.pets[2].trigram = 'qian'
  const tied = sequenceRng([0.99])
  expect(chooseAiIntent(state, sandboxConfig, tied)).toMatchObject({ type: 'swap', petInstanceId: 'e3' })
  expect(tied.calls()).toBe(1)
})

it('目标已有眩晕时不重复选择控制', () => {
  const state = createInitialState({ battleId: 'stun-ai', teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  state.teams.enemy.activeIndex = 1
  state.teams.player.pets[0].stunCharges = 1
  const intent = chooseAiIntent(state, sandboxConfig, sequenceRng([0.1]))
  expect(intent.skillId).not.toBe('demo_stun')
})
```

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/ai.test.js`

Expected: 模块不存在而失败；测试构造的意图尚未写入 state，证明生成过程不读取玩家后续输入。

- [ ] **Step 2: 实现稳定候选顺序、整数评分和一次同分选择**

```js
import { activePet, otherSide } from './state.js'
import { coefficientAgainst, effectiveAttack } from './effects.js'
import { nextRandom } from './random.js'

export function legalActions(state, side, config) {
  const team = state.teams[side]
  const actor = activePet(state, side)
  if (!actor || actor.hp <= 0) return []
  const actions = [{ type: 'basic' }]
  for (const skill of actor.skills) {
    if (skill.remainingCooldown === 0 && skill.cost <= team.energy) actions.push({ type: 'skill', skillId: skill.id })
  }
  for (const pet of team.pets) {
    if (pet.hp > 0 && pet.instanceId !== actor.instanceId) actions.push({ type: 'swap', petInstanceId: pet.instanceId })
  }
  return actions
}

function estimateDamage(actor, target, power, config, environment) {
  const coefficient = coefficientAgainst(actor.trigram, target.trigram, config, environment)
  return Math.round(effectiveAttack(actor) * power / 100 * coefficient * 100 / (100 + target.baseDef))
}

function scoreAction(state, side, action, config) {
  const actor = activePet(state, side)
  const target = activePet(state, otherSide(side))
  if (action.type === 'basic') return Math.min(estimateDamage(actor, target, config.rules.basicAttack.power, config, state.environment.current), target.hp + target.shield.value)
  if (action.type === 'swap') {
    const next = state.teams[side].pets.find((pet) => pet.instanceId === action.petInstanceId)
    const environments = [state.environment.current, state.environment.next].filter(Boolean)
    const deltas = environments.length ? environments.map((environment) => {
      const before = coefficientAgainst(target.trigram, actor.trigram, config, environment)
      const after = coefficientAgainst(target.trigram, next.trigram, config, environment)
      return Math.round((before - after) * 1000)
    }) : [0]
    const thunderAvoidance = environments.some((environment) => environment.effect === 'thunder') ? 500 : 0
    return Math.max(...deltas) + thunderAvoidance + Math.round((1 - actor.hp / actor.maxHp) * 100)
  }
  const skill = actor.skills.find((item) => item.id === action.skillId)
  if (['damage_single', 'damage_burn', 'damage_aoe', 'first_strike'].includes(skill.effectCode)) {
    const damage = estimateDamage(actor, target, skill.params.power, config, state.environment.current)
    const lethal = damage >= target.hp + target.shield.value ? 10000 : 0
    return Math.min(damage, target.hp + target.shield.value) + lethal + (skill.effectCode === 'damage_burn' ? 15 : 0)
  }
  if (skill.effectCode === 'stun') return target.stunCharges ? -1000 : 500
  const tideBonus = [state.environment.current, state.environment.next].some((environment) => environment?.effect === 'tide') ? config.rules.environment.tideBonusPercent : 0
  if (skill.effectCode === 'heal_pct') return Math.min(actor.maxHp - actor.hp, Math.round(actor.maxHp * (skill.params.ratio + tideBonus) / 100)) * 4
  if (skill.effectCode === 'shield_pct') return Math.round(actor.maxHp * (skill.params.ratio + tideBonus) / 100) * 2
  return 100
}

export function chooseAiIntent(state, config, rng) {
  const legal = legalActions(state, 'enemy', config)
  if (!legal.length) return { type: 'unavailable', reason: 'no_living_active_pet' }
  const scored = legal.map((action, index) => ({ action, index, score: scoreAction(state, 'enemy', action, config) }))
  const best = Math.max(...scored.map((item) => item.score))
  const tied = scored.filter((item) => item.score === best)
  const selected = tied.length === 1 ? tied[0] : tied[Math.floor(nextRandom(state, rng) * tied.length)]
  return { ...selected.action, score: selected.score, targetSide: 'player', targetPosition: 'active' }
}

export function chooseAiReplacement(state, config, rng) {
  const candidates = state.teams.enemy.pets.filter((pet) => pet.hp > 0)
  if (!candidates.length) return null
  const scored = candidates.map((pet, index) => ({ pet, index, score: pet.hp * 1000 + pet.baseDef + pet.spd }))
  const best = Math.max(...scored.map((item) => item.score))
  const tied = scored.filter((item) => item.score === best)
  return tied.length === 1 ? tied[0].pet : tied[Math.floor(nextRandom(state, rng) * tied.length)].pet
}
```

- [ ] **Step 3: 验证并提交 AI 模块**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/ai.test.js src/utils/duel-v1/test/effects.test.js`

Expected: 全部通过。AI 不得修改生命、冷却、灵力或玩家意图；唯一最高分不调用 RNG，同分仅一次调用。

```bash
git add src/utils/duel-v1/ai.js src/utils/duel-v1/test/ai.test.js
git commit -m "feat(duel-v1): 实现公开且可解释的 AI 意图"
```

### Task 6: 接入指令校验、行动排序、资源和回合末补位

**Files:**

- Create: `src/utils/duel-v1/core.js`
- Create: `src/utils/duel-v1/index.js`
- Create: `src/utils/duel-v1/index.d.ts`
- Test: `src/utils/duel-v1/test/core.test.js`
- Test: `src/utils/duel-v1/test/replay.test.js`
- Test: `src/utils/duel-v1/test/matrix.test.js`

- [ ] **Step 1: 写轮换目标、取消行动、冷却、零消耗错误和延迟补位失败测试**

```js
import { describe, expect, it } from 'vitest'
import { createBattle, submitPlayerAction } from '../core.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

const start = (battleId = 'core') => {
  const created = createBattle({ battleId, teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  created.state.intents.enemy = { type: 'basic' }
  return created
}

it('主动轮换最先执行且消耗行动，单体攻击命中换入的新主战', () => {
  const { state } = start()
  state.teams.player.pets[1].trigram = 'kun'
  const result = submitPlayerAction(state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5]))
  expect(result.ok).toBe(true)
  expect(result.state.teams.player.activeIndex).toBe(1)
  const damage = result.events.find((event) => ['hit', 'crit'].includes(event.kind) && event.side === 'enemy')
  expect(damage.targetPetInstanceId).toBe('p2')
  expect(result.events.filter((event) => event.side === 'player' && ['hit', 'crit'].includes(event.kind))).toEqual([])
})

it('主战提前倒下后，其未执行行动取消且不提前补位', () => {
  const { state } = start()
  state.teams.player.pets[0].hp = 1
  state.teams.player.pets[0].spd = 1
  state.teams.enemy.pets[0].spd = 999
  const result = submitPlayerAction(state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(result.events.some((event) => event.kind === 'action_cancelled' && event.targetPetInstanceId === 'p1')).toBe(true)
  expect(result.state.phase).toBe('awaiting_replacement')
  expect(result.state.teams.player.activeIndex).toBeNull()
  expect(result.events.some((event) => event.kind === 'replace' && event.targetSide === 'player')).toBe(false)
  const replaced = submitPlayerAction(result.state, { type: 'replace', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5]))
  expect(replaced.ok).toBe(true)
  expect(replaced.state.teams.player.activeIndex).toBe(1)
  expect(replaced.state.phase).toBe('awaiting_player')
  expect(replaced.state.turn).toBe(2)
  expect(replaced.events.filter((event) => ['hit', 'crit', 'miss'].includes(event.kind))).toEqual([])
})

it('CD2 在使用回合末推进一次，第二回合拒绝且第三回合恢复', () => {
  const { state } = start()
  state.teams.player.activeIndex = 1
  const first = submitPlayerAction(state, { type: 'skill', skillId: 'demo_heal' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  expect(first.state.teams.player.pets[1].skills.find((item) => item.id === 'demo_heal').remainingCooldown).toBe(1)
  const rejectedRng = sequenceRng([0.5])
  const rejected = submitPlayerAction(first.state, { type: 'skill', skillId: 'demo_heal' }, sandboxConfig, rejectedRng)
  expect(rejected).toMatchObject({ ok: false, code: 'SKILL_COOLDOWN', state: first.state })
  expect(rejectedRng.calls()).toBe(0)
  const second = submitPlayerAction(first.state, { type: 'basic' }, sandboxConfig, sequenceRng([0.5, 0.5, 0.5, 0.5]))
  expect(second.state.turn).toBe(3)
  expect(second.state.teams.player.pets[1].skills.find((item) => item.id === 'demo_heal').remainingCooldown).toBe(0)
})

it('非法指令保持原状态、事件序号和 RNG 调用数不变', () => {
  const { state } = start()
  const before = JSON.stringify(state)
  const rng = sequenceRng([0.5])
  const result = submitPlayerAction(state, { type: 'skill', skillId: 'not-owned' }, sandboxConfig, rng)
  expect(result).toMatchObject({ ok: false, code: 'SKILL_NOT_OWNED', state, events: [] })
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(0)
})

it('灵力不足和已倒下换入目标均在执行前拒绝', () => {
  const energyState = start('no-energy').state
  energyState.teams.player.energy = 0
  const energyRng = sequenceRng([0.5])
  expect(submitPlayerAction(energyState, { type: 'skill', skillId: 'demo_single' }, sandboxConfig, energyRng)).toMatchObject({ ok: false, code: 'ENERGY_INSUFFICIENT', state: energyState, events: [] })
  expect(energyRng.calls()).toBe(0)

  const deadState = start('dead-swap').state
  deadState.teams.player.pets[1].hp = 0
  const deadRng = sequenceRng([0.5])
  expect(submitPlayerAction(deadState, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, deadRng)).toMatchObject({ ok: false, code: 'PET_DEFEATED', state: deadState, events: [] })
  expect(deadRng.calls()).toBe(0)
})

it('状态版本不符时拒绝，不进入配置计算或随机阶段', () => {
  const { state } = start('bad-schema')
  state.schemaVersion = 2
  const before = JSON.stringify(state)
  const rng = sequenceRng([0.5])
  expect(submitPlayerAction(state, { type: 'basic' }, sandboxConfig, rng)).toMatchObject({ ok: false, code: 'STATE_INVALID', state, events: [] })
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(0)
})

const expectStateInvalid = (battleId, action, mutate) => {
  const { state } = start(battleId)
  mutate(state)
  const before = JSON.stringify(state)
  const rng = sequenceRng([0.5])
  let result
  expect(() => {
    result = submitPlayerAction(state, action, sandboxConfig, rng)
  }).not.toThrow()
  expect(result).toMatchObject({ ok: false, code: 'STATE_INVALID', events: [] })
  expect(result.state).toBe(state)
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(0)
}

it('补位阶段缺失 pets 数组时返回 STATE_INVALID 而不是抛出 TypeError', () => {
  expectStateInvalid('missing-pets', { type: 'replace', petInstanceId: 'p2' }, (state) => {
    state.phase = 'awaiting_replacement'
    state.teams.player.activeIndex = null
    delete state.teams.player.pets
  })
})

it('恢复状态缺少技能数组时在任何 activePet 或技能访问前拒绝', () => {
  expectStateInvalid('missing-skills', { type: 'basic' }, (state) => {
    delete state.teams.player.pets[0].skills
  })
})

it('恢复状态存在重复宠物实例 ID 时拒绝且零 RNG', () => {
  expectStateInvalid('duplicate-pet', { type: 'basic' }, (state) => {
    state.teams.player.pets[1].instanceId = state.teams.player.pets[0].instanceId
  })
})

it('恢复状态的主战索引越界、为小数或类型错误时拒绝', () => {
  for (const activeIndex of [-1, 3, 1.5, '0']) {
    expectStateInvalid(`bad-active-${String(activeIndex)}`, { type: 'basic' }, (state) => {
      state.teams.player.activeIndex = activeIndex
    })
  }
})

it('恢复状态的 hp、energy 或技能冷却为非数值时拒绝', () => {
  expectStateInvalid('bad-hp', { type: 'basic' }, (state) => {
    state.teams.player.pets[0].hp = '1'
  })
  expectStateInvalid('bad-energy', { type: 'basic' }, (state) => {
    state.teams.player.energy = Number.NaN
  })
  expectStateInvalid('bad-cooldown', { type: 'basic' }, (state) => {
    state.teams.player.pets[0].skills[0].remainingCooldown = Number.POSITIVE_INFINITY
  })
})

it('眩晕取消技能时不扣灵力、不进入冷却', () => {
  const { state } = start()
  state.teams.player.pets[0].stunCharges = 1
  const result = submitPlayerAction(state, { type: 'skill', skillId: 'demo_single' }, sandboxConfig, sequenceRng([0.5]))
  const pet = result.state.teams.player.pets[0]
  expect(pet.stunCharges).toBe(0)
  expect(pet.skills.find((item) => item.id === 'demo_single').remainingCooldown).toBe(0)
  expect(result.state.teams.player.energy).toBe(70)
})
```

- [ ] **Step 2: 在实现核心前写胜负、序列化恢复与完整重放失败测试**

`replay.test.js` 完整测试：

```js
import { expect, it } from 'vitest'
import { createBattle, submitPlayerAction } from '../core.js'
import { createSeededRandom, restoreSeededRandom } from '../random.js'
import { getPublicState } from '../events.js'
import { demoTeams, sandboxConfig, sequenceRng } from './fixtures.js'

const controlled = (battleId) => {
  const created = createBattle({ battleId, teams: demoTeams(), config: sandboxConfig, rng: sequenceRng([0.2]) })
  created.state.intents.enemy = { type: 'basic' }
  return created
}

it('同一灼烧原子阶段双方全灭判平局', () => {
  const { state } = controlled('draw')
  for (const side of ['player', 'enemy']) {
    const team = state.teams[side]
    for (const pet of team.pets.slice(1)) pet.hp = 0
    const pet = team.pets[0]
    pet.hp = 1
    pet.burn = { damage: 1, turns: 1, sourceSide: side === 'player' ? 'enemy' : 'player', sourcePetInstanceId: side === 'player' ? 'e1' : 'p1' }
  }
  const result = submitPlayerAction(state, { type: 'basic' }, sandboxConfig, sequenceRng([0.07, 0.07]))
  expect(result.state.status).toBe('finished')
  expect(result.state.winner).toBeNull()
  expect(result.state.result).toEqual({ reason: 'wipe', winner: null })
  expect(result.events.at(-1)).toMatchObject({ kind: 'battle_end', reason: 'wipe', winner: null })
})

it('20 回合先比较存活数，且不推进到第 21 回合', () => {
  const { state } = controlled('limit-living')
  state.turn = 20
  state.teams.enemy.pets[1].hp = 0
  state.teams.enemy.pets[2].hp = 0
  const result = submitPlayerAction(state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.07]))
  expect(result.state.turn).toBe(20)
  expect(result.state.result).toEqual({ reason: 'turn_limit', winner: 'player' })
  expect(result.events.some((event) => event.kind === 'replace')).toBe(false)
})

it('存活数相同时用整数交叉相乘比较生命比例', () => {
  const first = controlled('limit-ratio')
  first.state.turn = 20
  first.state.teams.player.pets[0].hp = 1
  first.state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  const ratio = submitPlayerAction(first.state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5]))
  expect(ratio.state.result).toEqual({ reason: 'turn_limit', winner: 'enemy' })

  const second = controlled('limit-draw')
  second.state.turn = 20
  second.state.intents.enemy = { type: 'swap', petInstanceId: 'e2' }
  second.state.teams.player.energy = 0
  second.state.teams.enemy.energy = 100
  second.state.teams.player.pets[0].shield = { value: 999, turns: 2 }
  const draw = submitPlayerAction(second.state, { type: 'swap', petInstanceId: 'p2' }, sandboxConfig, sequenceRng([0.5]))
  expect(draw.state.result).toEqual({ reason: 'turn_limit', winner: null })
})

it('JSON 恢复后按游标重建 RNG，后续状态和事件与连续运行一致', () => {
  const play = (restore) => {
    const seed = 20261204
    let rng = createSeededRandom(seed)
    let { state } = createBattle({ battleId: 'replay', teams: demoTeams(), config: sandboxConfig, rng })
    const allEvents = []
    for (const action of [{ type: 'basic' }, { type: 'swap', petInstanceId: 'p2' }, { type: 'basic' }]) {
      if (restore) {
        state = JSON.parse(JSON.stringify(state))
        rng = restoreSeededRandom(seed, state.rngCursor)
      }
      const result = submitPlayerAction(state, action, sandboxConfig, rng)
      expect(result.ok).toBe(true)
      state = result.state
      allEvents.push(...result.events)
    }
    expect(allEvents.every((event, index) => index === 0 || event.seq === allEvents[index - 1].seq + 1)).toBe(true)
    return { state, allEvents }
  }
  expect(play(true)).toEqual(play(false))
})

it('已结束指令和公开状态读取均不消耗 RNG 或修改状态', () => {
  const { state } = controlled('finished')
  state.status = 'finished'
  const before = JSON.stringify(state)
  const rng = sequenceRng([0.5])
  expect(submitPlayerAction(state, { type: 'basic' }, sandboxConfig, rng).code).toBe('BATTLE_FINISHED')
  expect(JSON.stringify(getPublicState(state))).not.toContain('rngCursor')
  expect(JSON.stringify(state)).toBe(before)
  expect(rng.calls()).toBe(0)
})
```

- [ ] **Step 3: 在实现核心前写行动顺序、资源和状态边界失败测试**

`matrix.test.js` 完整测试：

```js
import { expect, it } from 'vitest'
import { createBattle, submitPlayerAction } from '../core.js'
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
  state.intents.enemy = { type: 'unavailable', reason: '固定测试：不行动' }
  const first = submitPlayerAction(state, { type: 'skill', skillId: 'demo_burn' }, sandboxConfig, sequenceRng([0.5, 0.5]))
  const firstPet = first.state.teams.enemy.pets[0]
  const firstHp = firstPet.hp
  const burnDamage = firstPet.burn.damage
  expect(firstPet.burn.turns).toBe(1)
  first.state.intents.enemy = { type: 'unavailable', reason: '固定测试：不行动' }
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
  state.intents.enemy = { type: 'unavailable', reason: '固定测试：不行动' }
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
```

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/core.test.js src/utils/duel-v1/test/replay.test.js src/utils/duel-v1/test/matrix.test.js`

Expected: 因 `core.js` 不存在而失败；三组测试都在任何核心实现之前落盘。

- [ ] **Step 4: 实现指令预检和错误原子性**

```js
import { createInitialState, activePet, otherSide, livingPets } from './state.js'
import { chooseAiIntent, chooseAiReplacement } from './ai.js'
import { emitEvent, getPublicState } from './events.js'
import { applySkillEffect, tickBurnsAtomically } from './effects.js'
import { prepareEnvironment, applyEnvironmentAtomically } from './environments.js'
import { validateDuelV1Config } from './config.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const reject = (state, code) => ({ ok: false, code, state, events: [] })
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
      if (!isRecord(pet) || typeof pet.instanceId !== 'string' || !pet.instanceId || instanceIds.has(pet.instanceId)) return false
      instanceIds.add(pet.instanceId)
      if (!Number.isFinite(pet.maxHp) || pet.maxHp <= 0 || !isNonNegativeNumber(pet.hp) || pet.hp > pet.maxHp) return false
      for (const field of ['baseAtk', 'baseDef', 'spd']) {
        if (!isNonNegativeNumber(pet[field])) return false
      }
      if (!Array.isArray(pet.skills)) return false
      const skillIds = new Set()
      for (const skill of pet.skills) {
        if (!isRecord(skill) || typeof skill.id !== 'string' || !skill.id || skillIds.has(skill.id)) return false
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

export function validatePlayerAction(state, action, config) {
  if (!validateBattleState(state)) return 'STATE_INVALID'
  try {
    validateDuelV1Config(config)
  } catch {
    return 'CONFIG_INVALID'
  }
  if (state.status !== 'active') return 'BATTLE_FINISHED'
  if (!action || typeof action !== 'object') return 'INVALID_ACTION'
  if (state.phase === 'awaiting_replacement') {
    if (action.type !== 'replace') return 'REPLACEMENT_REQUIRED'
    const pet = state.teams.player.pets.find((item) => item.instanceId === action.petInstanceId)
    if (!pet) return 'PET_NOT_FOUND'
    if (pet.hp <= 0) return 'PET_DEFEATED'
    return null
  }
  if (state.phase !== 'awaiting_player') return 'INVALID_PHASE'
  if (!['basic', 'skill', 'swap'].includes(action.type)) return 'INVALID_ACTION'
  const actor = activePet(state, 'player')
  if (!actor || actor.hp <= 0) return 'ACTIVE_PET_UNAVAILABLE'
  if (action.type === 'skill') {
    const skill = actor.skills.find((item) => item.id === action.skillId)
    if (!skill) return 'SKILL_NOT_OWNED'
    if (skill.remainingCooldown > 0) return 'SKILL_COOLDOWN'
    if (skill.cost > state.teams.player.energy) return 'ENERGY_INSUFFICIENT'
  }
  if (action.type === 'swap') {
    const target = state.teams.player.pets.find((item) => item.instanceId === action.petInstanceId)
    if (!target) return 'PET_NOT_FOUND'
    if (target.instanceId === actor.instanceId) return 'ALREADY_ACTIVE'
    if (target.hp <= 0) return 'PET_DEFEATED'
  }
  return null
}

export function submitPlayerAction(state, action, config, rng) {
  const error = validatePlayerAction(state, action, config)
  if (error) return reject(state, error)
  const next = clone(state)
  const events = []
  if (next.phase === 'awaiting_replacement') {
    next.actionCursor += 1
    replacePet(next, events, 'player', action.petInstanceId)
    next.pendingReplacement = null
    startNextTurn(next, events, config, rng)
    return { ok: true, state: next, events }
  }
  next.intents.player = clone(action)
  next.actionCursor += 1
  runRound(next, events, config, rng)
  return { ok: true, state: next, events }
}
```

所有预检必须在 `clone` 和任何 RNG 调用之前完成。`validateBattleState` 是 `validatePlayerAction` 的第一步，必须先于 `pets.find`、`activePet`、技能查找和数值比较完成双方三宠数组、唯一实例、主战索引、生命/灵力/冷却及后续回合所需状态结构的校验；配置合法不能代替恢复状态合法。任何残缺、重复实例、非法索引或非数值状态都返回 `STATE_INVALID`，不得抛出 `TypeError`，并保持原对象、空事件和零 RNG。AI 意图已在 `createBattle` 或上一回合补位后生成；本函数不得为无效玩家输入调用 AI。

- [ ] **Step 5: 实现完整回合执行、成本、排序、原子胜负与结束推进**

```js
function replacePet(state, events, side, petInstanceId) {
  const index = state.teams[side].pets.findIndex((pet) => pet.instanceId === petInstanceId && pet.hp > 0)
  if (index < 0) throw new Error('斗法 V1 内部错误：非法补位')
  state.teams[side].activeIndex = index
  emitEvent(state, events, { side, kind: 'replace', value: index, targetSide: side, targetPetInstanceId: petInstanceId, message: '后备宠补位' })
}

function orderedActions(state, config) {
  const wind = state.environment.current?.effect === 'wind'
  return ['player', 'enemy'].flatMap((side) => {
    const action = state.intents[side]
    if (!action || action.type === 'swap' || action.type === 'unavailable') return []
    const actor = activePet(state, side)
    const skill = action.type === 'skill' ? actor.skills.find((item) => item.id === action.skillId) : null
    return [{ side, action, actor, priority: skill?.effectCode === 'first_strike' ? 1 : 0 }]
  }).sort((left, right) => {
    if (left.priority !== right.priority) return right.priority - left.priority
    if (left.actor.spd !== right.actor.spd) {
      const reverse = wind && left.priority === 0
      return reverse ? left.actor.spd - right.actor.spd : right.actor.spd - left.actor.spd
    }
    if (left.side === right.side) return 0
    return left.side === state.tieBreakSide ? -1 : 1
  })
}

function executeAction(state, events, entry, config, rng) {
  const { side, action } = entry
  const actor = activePet(state, side)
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
  const target = activePet(state, otherSide(side))
  const selfTargeted = skill && ['heal_pct', 'shield_pct', 'buff_stat'].includes(skill.effectCode)
  if (!selfTargeted && !target) {
    emitEvent(state, events, { side, kind: 'action_cancelled', value: 0, targetSide: otherSide(side), message: '敌方主战位置为空，行动取消' })
    return
  }
  if (action.type === 'basic') {
    applySkillEffect(state, events, { side, actor, target, skill: { id: 'basic', effectCode: 'damage_single', params: { power: config.rules.basicAttack.power } } }, config, rng)
    return
  }
  if (!skill) throw new Error('斗法 V1 内部错误：锁定技能不在当前主战宠技能列表')
  state.teams[side].energy -= skill.cost
  skill.remainingCooldown = skill.cooldown
  applySkillEffect(state, events, { side, actor, target, skill }, config, rng)
}

function advanceDurations(state, config) {
  for (const side of ['player', 'enemy']) {
    const team = state.teams[side]
    team.energy = Math.min(config.rules.energy.max, team.energy + config.rules.energy.regen)
    for (const pet of team.pets) {
      for (const skill of pet.skills) skill.remainingCooldown = Math.max(0, skill.remainingCooldown - 1)
      if (pet.shield.turns > 0 && --pet.shield.turns === 0) pet.shield.value = 0
      if (pet.atkBuff.turns > 0 && --pet.atkBuff.turns === 0) pet.atkBuff.ratio = 0
      if (pet.burn && --pet.burn.turns === 0) pet.burn = null
    }
  }
}

function finishBattle(state, events, reason, winner) {
  state.status = 'finished'
  state.phase = 'finished'
  state.winner = winner
  state.result = { reason, winner }
  state.pendingReplacement = null
  state.intents.player = null
  state.intents.enemy = null
  emitEvent(state, events, { side: 'system', kind: 'battle_end', value: 0, winner, reason, message: winner ? `${winner} 获胜` : '战斗平局' })
}

function finishIfWiped(state, events) {
  const playerAlive = livingPets(state.teams.player).length > 0
  const enemyAlive = livingPets(state.teams.enemy).length > 0
  if (playerAlive && enemyAlive) return false
  finishBattle(state, events, 'wipe', playerAlive ? 'player' : enemyAlive ? 'enemy' : null)
  return true
}

function finishAtTurnLimit(state, events) {
  const player = state.teams.player
  const enemy = state.teams.enemy
  const playerLiving = livingPets(player).length
  const enemyLiving = livingPets(enemy).length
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
  for (const entry of orderedActions(state, config)) {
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
```

普通攻击必须走同一伤害函数，不能另写闪避/暴击公式。实际执行技能才扣灵力/冷却，因此 miss、控制失败仍消耗，倒下、眩晕和空目标取消均不消耗。全灭检查只在完整技能、境象或双方 DOT 原子单元之后执行；20 回合封顶不再推进持续时间或补位。

- [ ] **Step 6: 实现补位门、下一回合、公共出口与完整类型声明**

```js
function startNextTurn(state, events, config, rng) {
  state.turn += 1
  state.intents.player = null
  state.intents.enemy = null
  state.phase = 'round_start'
  prepareEnvironment(state, events, config, rng)
  lockAiIntent(state, events, config, rng)
}

function lockAiIntent(state, events, config, rng) {
  state.phase = 'ai_intent'
  state.intents.enemy = chooseAiIntent(state, config, rng)
  emitEvent(state, events, { side: 'enemy', kind: 'intent', value: 0, intent: clone(state.intents.enemy), message: '敌方意图已锁定' })
  state.phase = 'awaiting_player'
}

function finishReplacementsOrTurn(state, events, config, rng) {
  state.phase = 'replacement'
  for (const side of ['enemy']) {
    if (state.teams[side].activeIndex === null && livingPets(state.teams[side]).length) {
      const pet = chooseAiReplacement(state, config, rng)
      replacePet(state, events, side, pet.instanceId)
    }
  }
  if (state.teams.player.activeIndex === null && livingPets(state.teams.player).length) {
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

export { getPublicState }
```

`index.js` 完整内容：

```js
export { createBattle, submitPlayerAction, getPublicState } from './core.js'
export { createSeededRandom, restoreSeededRandom } from './random.js'
export { validateDuelV1Config } from './config.js'
```

`index.d.ts` 完整内容：

```ts
export type DuelV1Side = 'player' | 'enemy'
export type DuelV1Rng = () => number
export type DuelV1Action =
  | { type: 'basic' }
  | { type: 'skill'; skillId: string }
  | { type: 'swap'; petInstanceId: string }
  | { type: 'replace'; petInstanceId: string }

export type DuelV1ErrorCode =
  | 'STATE_INVALID'
  | 'CONFIG_INVALID'
  | 'BATTLE_FINISHED'
  | 'INVALID_ACTION'
  | 'INVALID_PHASE'
  | 'REPLACEMENT_REQUIRED'
  | 'ACTIVE_PET_UNAVAILABLE'
  | 'SKILL_NOT_OWNED'
  | 'SKILL_COOLDOWN'
  | 'ENERGY_INSUFFICIENT'
  | 'PET_NOT_FOUND'
  | 'PET_DEFEATED'
  | 'ALREADY_ACTIVE'

export interface DuelV1Skill {
  id: string
  effectCode: string
  name: string
  cost: number
  cooldown: number
  status: string
  isCustom: boolean
  params: Record<string, number | string | string[]>
  remainingCooldown: number
}

export interface DuelV1Pet {
  instanceId: string
  templateId: string
  name: string
  pinyin: string
  tier: number
  trigram: string
  level: number
  awaken: number
  maxHp: number
  hp: number
  baseAtk: number
  baseDef: number
  spd: number
  skills: DuelV1Skill[]
  shield: { value: number; turns: number }
  atkBuff: { ratio: number; turns: number }
  burn: null | { damage: number; turns: number; sourceSide: DuelV1Side; sourcePetInstanceId: string }
  stunCharges: number
}

export interface DuelV1Team {
  activeIndex: number | null
  energy: number
  pets: [DuelV1Pet, DuelV1Pet, DuelV1Pet]
}

export interface DuelV1Environment {
  key: string
  name: string
  effect: 'thunder' | 'tide' | 'wind' | 'resonance'
  params: Record<string, number | string | string[]>
  startTurn?: number
  endTurn?: number
}

export type DuelV1Intent = (
  | Exclude<DuelV1Action, { type: 'replace' }>
  | { type: 'unavailable'; reason: string }
) & { score?: number; targetSide?: DuelV1Side; targetPosition?: 'active' }

export interface DuelV1Event {
  seq: number
  turn: number
  phase: string
  actionSeq: number
  side: DuelV1Side | 'system'
  kind: string
  value: number
  targetSide?: DuelV1Side
  targetPetInstanceId?: string
  message: string
  environment?: DuelV1Environment
  intent?: DuelV1Intent
  winner?: DuelV1Side | null
  reason?: string
}

export interface DuelV1State {
  schemaVersion: 1
  battleId: string
  turn: number
  phase: 'round_start' | 'ai_intent' | 'awaiting_player' | 'swap' | 'first_strike' | 'normal_action' | 'environment' | 'dot' | 'turn_advance' | 'replacement' | 'awaiting_replacement' | 'finished'
  status: 'active' | 'finished'
  winner: DuelV1Side | null
  result: null | { reason: 'wipe' | 'turn_limit'; winner: DuelV1Side | null }
  teams: Record<DuelV1Side, DuelV1Team>
  tieBreakSide: DuelV1Side
  environment: { current: DuelV1Environment | null; next: DuelV1Environment | null; lastKey: string | null }
  intents: { player: DuelV1Intent | null; enemy: DuelV1Intent | null }
  pendingReplacement: 'player' | null
  actionCursor: number
  eventCursor: number
  rngCursor: number
  log: DuelV1Event[]
}

export type DuelV1PublicState = Omit<DuelV1State, 'rngCursor' | 'log'>

export interface DuelV1Config {
  tiers: Array<{ tier: number; powerCoef: number; skillSlots: number; awakenCap: number }>
  trigrams: Array<{ code: string; opposite: string }>
  economy: { levelCoef: number; levelCap: number; awakenBonus: number[] }
  skillEffects: Array<{ code: string }>
  rules: {
    teamSize: 3
    maxTurns: number
    energy: { max: number; initial: number; regen: number }
    basicAttack: { power: number }
    damage: { missChance: number; critChance: number; critMultiplier: number; oppositeCoefficient: number }
    burn: { attackSnapshotPercent: number }
    environment: { firstForecastTurn: number; activeTurns: number; gapTurns: number; tideBonusPercent: number; resonanceCoefficient: number }
  }
  skills: Array<Omit<DuelV1Skill, 'remainingCooldown'>>
  pets: Array<{ id: string; name: string; pinyin: string; tier: number; trigram: string; skillIds: string[] }>
  environments: DuelV1Environment[]
}

export interface DuelV1TeamInput {
  pets: Array<{ instanceId: string; templateId: string; level: number; awaken: number }>
}

export declare function validateDuelV1Config(config: DuelV1Config): DuelV1Config
export declare function createSeededRandom(seed: number): DuelV1Rng
export declare function restoreSeededRandom(seed: number, cursor: number): DuelV1Rng
export declare function createBattle(input: {
  battleId: string
  teams: Record<DuelV1Side, DuelV1TeamInput>
  config: DuelV1Config
  rng: DuelV1Rng
}): { state: DuelV1State; events: DuelV1Event[] }
export declare function submitPlayerAction(
  state: DuelV1State,
  action: DuelV1Action,
  config: DuelV1Config,
  rng: DuelV1Rng,
): { ok: true; state: DuelV1State; events: DuelV1Event[] } | { ok: false; code: DuelV1ErrorCode; state: DuelV1State; events: [] }
export declare function getPublicState(state: DuelV1State): DuelV1PublicState
```

声明中的 `rngCursor` 只存在于服务端/演练内部 `DuelV1State`；`DuelV1PublicState` 明确移除它和完整日志。RNG 函数不进入状态，公开 API 也不接收客户端 seed 或胜方。

- [ ] **Step 7: 运行核心回归并提交**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test src/utils/duel-core.test.js src/utils/duel.test.ts`

Expected: 新核心定向测试和旧斗法回归全部通过。若测试揭示同速、CD 或事件顺序错误，先固定单一行为，不顺手调整提案数值。

```bash
git add src/utils/duel-v1/core.js src/utils/duel-v1/index.js src/utils/duel-v1/index.d.ts src/utils/duel-v1/test/core.test.js src/utils/duel-v1/test/replay.test.js src/utils/duel-v1/test/matrix.test.js
git commit -m "feat(duel-v1): 接入三宠回合状态机与可重放胜负"
```

### Task 7: 复核完整重放、事件顺序与公共信息边界

**Files:**

- Read: `src/utils/duel-v1/core.js`
- Read: `src/utils/duel-v1/index.d.ts`
- Test: `src/utils/duel-v1/test/replay.test.js`
- Test: `src/utils/duel-v1/test/matrix.test.js`

- [ ] **Step 1: 重跑 Task 6 已前置的重放与矩阵测试**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/replay.test.js src/utils/duel-v1/test/matrix.test.js src/utils/duel-v1/test/core.test.js`

Expected: 全部通过。本任务不再新增行为或补写实现；若失败，回到 Task 6 对应单条测试定位，不修改断言迁就实现。

- [ ] **Step 2: 对照日志检查公开与内部状态分离**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test/state.test.js src/utils/duel-v1/test/replay.test.js`

Expected: `getPublicState` 不返回 `rngCursor` 或 `log`，状态与事件 JSON 往返一致；非法指令、已结束指令和只读查询均不推进随机游标。相同配置、seed 和指令的连续运行与逐指令恢复结果完全相同。

- [ ] **Step 3: 审查旧核心零漂移**

```bash
git diff da32b9d -- src/utils/duel-core.js src/utils/duel.ts src/utils/duel-core.test.js src/utils/duel.test.ts
```

Expected: 输出为空；旧核心 7 条与旧浏览器适配 17 条测试继续通过，没有通过改旧测试接入新语义。

### Task 8: 文档同步和整体验证

**Files:**

- Modify: `docs/00-总纲-架构基线与内容扩展规范.md`
- Modify: `docs/品阶体系改造-各Agent同步清单.md`
- Modify: `docs/构建反馈区/KIMI/REPORT.md`

- [ ] **Step 1: 对照第 17 节验收矩阵运行已前置测试**

Run: `node node_modules/vitest/vitest.mjs run src/utils/duel-v1/test`

Expected: 配置、状态、八类技能、境象、AI、核心、重放与矩阵测试全部通过。逐项核对具体目标 ID、RNG 次数/游标、事件序号和最终状态；若发现未覆盖项，先回到对应实现任务补红灯测试，不在全量门禁阶段直接补生产代码。

- [ ] **Step 2: 同步总纲与清单的隔离状态**

只在两份文档顶部增加一条 2026-12-04 说明并链接设计、裁决和本计划，正文明确：

```md
三宠轮换、公开意图、境象与相关新数值目前仅为 KM-09 隔离演练核心，不替代现行单宠斗法、生产 seeds、权威路由或奖励规则。正式 38 宠技能内容、页面与路由启用须另批；本核心显式技能 ID、错误原子性、双方 DOT/境象原子快照和 RNG 重放作为后续接入约束。
```

不得把“隔离演练初值”写成“当前生效生产数值”，不得顺手改经济、品阶、抽卡或积分段落。

- [ ] **Step 3: 执行全量门禁**

Run: `node node_modules/vitest/vitest.mjs run`

Expected: 36 个既有文件 / 436 条既有测试以及本批新增文件和测试全部通过；最终总数按实际输出记录，不预先虚构。

Run: `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit`

Expected: 0 输出、0 错误。

Run: `node docs/seeds/_validate.mjs`

Expected: 通过；既有 seeds 校验保持绿色。新增隔离 JSON 的解析和深度约束由 Task 1 的配置测试负责，不能把它描述成旧 `_validate.mjs` 已自动覆盖。

Run: `node node_modules/vite/bin/vite.js build`

Expected: 构建通过；新核心未被页面引用，不进入首屏包。

Run: `node scripts/verify-build.mjs`

Expected: 通过并记录实际产物数量、首屏/懒加载 JS、CSS 和页面分包；既有告警如实保留，不顺手修改无关配置。

- [ ] **Step 4: 更新 REPORT 并审查提交范围**

REPORT 必须分别记录：整合基线、每个 TDD 切片、实际门禁、修改文件、旧核心回归、隔离数值边界，以及未实现的路由/页面/迁移/正式战绩/奖励/生产。运行：

```bash
git diff --check
git diff --cached --check
git status --short
git diff --stat
git diff -- src/utils/duel-core.js src/utils/duel.ts docs/seeds/pets.json docs/seeds/skill_effects.json docs/seeds/economy.json
```

Expected: 无空白错误；最后一条 diff 为空，证明旧核心与生产斗法 seeds 未被替换。

```bash
git add docs/seeds/duel_v1_sandbox.json src/utils/duel-v1 docs/00-总纲-架构基线与内容扩展规范.md docs/品阶体系改造-各Agent同步清单.md docs/构建反馈区/KIMI/REPORT.md docs/superpowers/plans/2026-12-04-duel-v1-three-pet.md
git commit -m "feat(duel-v1): 完成三宠轮换隔离核心与回归"
git push origin dev-kimi
```

提交后重新核对 `HEAD` 与 `origin/dev-kimi` 一致，并在 REPORT 记录完整 SHA。不得推送 main、dev 或整合分支，不部署，不开启积分同步。

## 3. 规格覆盖自审

| 规格要求 | 对应任务 |
|---|---|
| 三宠不同实例、同模板不同实例、固定队伍顺序 | Task 2、Task 6 |
| 显式技能 ID、缺失/重复/未审核/超槽拒绝 | Task 1、Task 2 |
| 主动轮换、位置目标、倒下取消、回合末补位 | Task 6 |
| 灵力、普通攻击、CD 示例、非法零消耗 | Task 1、Task 6、Task 7 |
| 单体、灼烧、群伤、治疗、护盾、增益、眩晕、先制 | Task 3、Task 6 |
| 双方 DOT 与雷泽原子快照、双灭平局 | Task 3、Task 4、Task 6 |
| 境象节奏、不连续重复、零/单池拒绝、预告参数固定 | Task 1、Task 4 |
| 灵潮、风穴、共鸣与多卦聚合 | Task 3、Task 4、Task 6 |
| AI 预告前锁定、合法行动、可解释评分、同分 RNG | Task 5、Task 6 |
| 全灭、20 回合、存活数、生命比例、整数比较 | Task 6、Task 7 |
| plain object、恢复状态必要结构、重复实例/非法索引/非数值拒绝、事件目标、公开视图、序列化与完整重放 | Task 2、Task 6、Task 7 |
| 总纲/清单同步、旧核心保持、完整门禁 | Task 8 |
| 正式 38 宠技能内容、页面、权威路由、迁移和奖励 | 明确留给后续分别批准，不在本实施范围 |

本计划没有授权生产启用；完成全部任务也只表示“隔离核心可测试、可重放、可供后续接入”，不表示正式斗法上线。
