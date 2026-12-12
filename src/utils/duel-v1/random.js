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

export function nextRandom(state, rng) {
  const value = rng()
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
    throw new Error('斗法 V1 RNG 必须返回 [0, 1) 的有限数值')
  }
  state.rngCursor += 1
  return value
}
