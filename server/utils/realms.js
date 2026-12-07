import { readFileSync } from 'node:fs'

const { realms } = JSON.parse(readFileSync(new URL('../../docs/seeds/realms.json', import.meta.url), 'utf8'))

export function lifetimePoints(db, userId) {
  // 没有获分证据时保留未知态，不拿当前余额补历史。
  return db.prepare('SELECT SUM(amount) AS points FROM game_points_records WHERE user_id = ? AND amount > 0')
    .get(userId).points
}

export function realmForPoints(points) {
  const index = points === null ? -1 : realms.findLastIndex(realm => points >= realm.min)
  return { key: realms[index]?.key ?? null, reached: realms.slice(0, index + 1).map(realm => realm.key) }
}
