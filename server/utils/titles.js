/**
 * 称号（服务端权威）
 *
 * 为什么放服务端：称号会显示给全班看，必须防刷。
 * 客户端只负责展示"哪些解锁了"，真正能不能戴由这里判定；
 * `POST /v2/trainer/update-title` 只接受这里判定为已解锁的称号名。
 *
 * 解锁来源：
 * - level        训练师等级 >= require
 * - realm        累计积分达到对应境界
 * - achievement  成就（抽卡欧皇/非酋），由 gacha_records 计算
 */
import { readFileSync } from 'node:fs'
import { loadRealms, realmKeyOfPoints } from './realms.js'

const SEEDS_URL = new URL('../../docs/seeds/titles.json', import.meta.url)

let cache = null
export function loadTitles() {
  if (cache) return cache
  try {
    cache = JSON.parse(readFileSync(SEEDS_URL, 'utf8')).titles ?? []
  } catch {
    cache = []
  }
  return cache
}

/** 抽卡统计：总抽数、首次出四象及以上是第几抽、四象及以上总数 */
export function gachaStats(db, userId) {
  // v2 旧记录的 tier 可能缺失或被默认成 1，这里以宠物模板的 tier 兜底（取两者较大值），避免高阶被漏判
  const rows = db
    .prepare(`SELECT g.tier AS record_tier, t.tier AS template_tier
      FROM gacha_records g
      LEFT JOIN pets_template t ON t.id = g.pet_template_id
      WHERE g.user_id = ?
      ORDER BY g.created_at ASC, g.rowid ASC`)
    .all(userId)
  let firstTier3At = 0
  let tier3Count = 0
  rows.forEach((row, i) => {
    const tier = Math.max(Number(row.record_tier) || 1, Number(row.template_tier) || 1)
    if (tier >= 3) {
      tier3Count += 1
      if (!firstTier3At) firstTier3At = i + 1
    }
  })
  return { pulls: rows.length, firstTier3At, tier3Count }
}

/**
 * 成就型称号判定。
 *
 * 注意：现行抽卡保底为 60 抽必出四象（economy.gacha.pityTier3），
 * 所以"100 抽都没出四象"在规则上不可能出现；这里把"非酋"定义为
 * **吃满保底才出四象**（首次四象 >= 60 抽），等价于"倒霉到极限"。
 */
export function achievementUnlocked(db, userId) {
  const stats = gachaStats(db, userId)
  const unlocked = new Set()
  if (stats.firstTier3At > 0 && stats.firstTier3At <= 10) unlocked.add('t_ach_ouhuang')
  if (stats.firstTier3At >= 60) unlocked.add('t_ach_feijiu')
  return { unlocked, stats }
}

/** 该用户当前允许佩戴的称号名集合（'' = 取消佩戴，永远允许） */
export function allowedTitleNames(db, userId) {
  const level = Number(db.prepare('SELECT level FROM trainers WHERE user_id = ?').get(userId)?.level ?? 1)
  const lifetime = Number(
    db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM game_points_records WHERE user_id = ? AND amount > 0')
      .get(userId)?.s ?? 0,
  )
  const realms = loadRealms()
  const realmOrder = realms.map((r) => r.key)
  const haveIdx = realmOrder.indexOf(realmKeyOfPoints(lifetime, realms))
  const { unlocked } = achievementUnlocked(db, userId)

  const names = new Set([''])
  for (const t of loadTitles()) {
    if (t.enabled === false) continue // 草案称号不启用
    if (t.source === 'level' && level >= Number(t.require)) names.add(t.name)
    if (t.source === 'realm') {
      const needIdx = realmOrder.indexOf(String(t.require))
      if (needIdx >= 0 && haveIdx >= needIdx) names.add(t.name)
    }
    if (t.source === 'achievement' && unlocked.has(t.id)) names.add(t.name)
  }
  return { names, unlocked, level, lifetime, realmKey: realmOrder[haveIdx] ?? 'lianqi' }
}
