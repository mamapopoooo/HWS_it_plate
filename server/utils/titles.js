import { readFileSync } from 'node:fs'
import { lifetimePoints, realmForPoints } from './realms.js'

const { titles } = JSON.parse(readFileSync(new URL('../../docs/seeds/titles.json', import.meta.url), 'utf8'))
const legacyEggs = new Set(['normal', 'rare', 'legendary'])
const validTier = tier => Number.isInteger(tier) && tier >= 1 && tier <= 5

function gachaStats(db, userId) {
  const rows = db.prepare(`SELECT g.egg_type, g.tier, t.tier AS template_tier, t.trigram AS template_trigram
    FROM gacha_records g LEFT JOIN pets_template t ON t.id = g.pet_template_id
    WHERE g.user_id = ? ORDER BY g.created_at, g.rowid`).all(userId)
  let firstTier3At = 0
  let tier3Count = 0
  let unknownTierCount = 0
  let unknownBeforeFirstTier3 = 0
  for (const [index, row] of rows.entries()) {
    // 旧抽卡和旧模板都可能被迁移填成 1。模板同为 1 时须有八卦字段佐证。
    const templateTier = row.template_tier === 1 && !row.template_trigram ? null : row.template_tier
    const tier = legacyEggs.has(row.egg_type) && (row.tier === 1 || row.tier == null)
      ? templateTier : row.tier
    if (!validTier(tier)) {
      unknownTierCount++
      if (!firstTier3At) unknownBeforeFirstTier3++
    }
    else if (tier >= 3) {
      tier3Count++
      if (!firstTier3At) firstTier3At = index + 1
    }
  }
  return { pulls: rows.length, firstTier3At, tier3Count, unknownTierCount, unknownBeforeFirstTier3 }
}

export function trainerTitleState(db, userId) {
  const trainer = db.prepare('SELECT level, title FROM trainers WHERE user_id = ?').get(userId)
  if (!trainer) return null
  const points = lifetimePoints(db, userId)
  const realm = realmForPoints(points)
  const gacha = gachaStats(db, userId)
  const states = titles.map(title => ({
    ...title,
    unlocked: title.enabled !== false && (
      (title.source === 'level' && trainer.level >= title.require) ||
      (title.source === 'realm' && realm.reached.includes(title.require)) ||
      (title.source === 'achievement' && title.require === 'ach_gacha_lucky10' &&
        gacha.firstTier3At > 0 && gacha.firstTier3At <= 10) ||
      (title.source === 'achievement' && title.require === 'ach_gacha_pity60' &&
        gacha.firstTier3At === 60 && gacha.unknownBeforeFirstTier3 === 0)
    ),
  }))
  return {
    titles: states,
    unlocked: states.filter(title => title.unlocked).map(title => title.name),
    current: trainer.title ?? '',
    level: trainer.level,
    realmKey: realm.key,
    lifetimePoints: points,
    gacha,
  }
}
