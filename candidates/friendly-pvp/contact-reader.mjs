const id = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && value.trim() === value

// Non-enumerating contact lookup for the unmounted pilot. Providers are server-owned.
export function createFriendlyContactReader({ readIssuedCode, readPairPermission, clock = Date.now } = {}) {
  if (typeof readIssuedCode !== 'function' || typeof readPairPermission !== 'function' || typeof clock !== 'function') {
    throw Error('Friendly contact providers required')
  }
  return ({ actor, code, campusId, termId } = {}) => {
    if (![actor, campusId, termId].every(id) || typeof code !== 'string' || !/^[A-Z0-9-]{12,24}$/.test(code)) return null
    const now = clock()
    if (!Number.isSafeInteger(now)) return null
    const issued = readIssuedCode({ code, campusId, termId })
    if (!issued || !id(issued.target) || issued.target === actor || issued.campusId !== campusId || issued.termId !== termId ||
        issued.enabled !== true || !Number.isSafeInteger(issued.expiresAt) || issued.expiresAt <= now) return null
    const pair = { sender: actor, recipient: issued.target, campusId, termId }
    return readPairPermission(pair) === true ? issued.target : null
  }
}
