/**
 * 修行境界（服务端只读 seeds，用于称号/展示校验）
 * 数值唯一来源：docs/seeds/realms.json
 */
import { readFileSync } from 'node:fs'

const SEEDS_URL = new URL('../../docs/seeds/realms.json', import.meta.url)

let cache = null
export function loadRealms() {
  if (cache) return cache
  try {
    cache = JSON.parse(readFileSync(SEEDS_URL, 'utf8')).realms ?? []
  } catch {
    cache = []
  }
  return cache
}

export const REALMS_FALLBACK = loadRealms()

/** 按累计积分返回境界 key；空表时返回 lianqi */
export function realmKeyOfPoints(points, realms = loadRealms()) {
  if (!realms.length) return 'lianqi'
  let current = realms[0]
  for (const r of realms) {
    if (points >= r.min) current = r
    else break
  }
  return current.key
}
