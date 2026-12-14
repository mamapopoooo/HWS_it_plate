// Used by both the public summary and the settings section of personal backups.
import { LEVEL_CONFIG } from './level.js'

export function validLevelConfig(value) {
  return Array.isArray(value) && value.length === LEVEL_CONFIG.length &&
    value.every(n => Number.isSafeInteger(n) && n >= 1 && n <= 10000)
}

export function publicSettings(db) {
  const row = db.prepare("SELECT key, value FROM settings WHERE key = 'levelConfig'").get()
  if (!row) return []
  try {
    return validLevelConfig(JSON.parse(row.value)) ? [row] : []
  } catch { return [] }
}
