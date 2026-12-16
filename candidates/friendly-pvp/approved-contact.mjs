import { createFriendlyContactReader } from './contact-reader.mjs'

const id = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && value.trim() === value
const codeOk = value => typeof value === 'string' && /^[A-Z0-9-]{12,24}$/.test(value)

// Closed release candidate. No schema creation, enrollment or permission writes.
export function openFriendlyApprovedContact(db, { campusId, termId, readApprovedTerm, clock = Date.now } = {}) {
  const closed = { readVisibleContact: () => null, allowNewRoom: () => false }
  if (!id(campusId) || !id(termId) || typeof readApprovedTerm !== 'function' || typeof clock !== 'function') return closed
  try {
    const codes = db.prepare(`SELECT target_id AS target, enabled, expires_at AS expiresAt
      FROM school_friendly_contact_codes WHERE campus_id=? AND term_id=? AND issued_code=? LIMIT 2`)
    const pairs = db.prepare(`SELECT consent_a AS consentA, consent_b AS consentB,
      starts_at AS startsAt, expires_at AS expiresAt, revoked_at AS revokedAt
      FROM school_friendly_contact_pairs WHERE campus_id=? AND term_id=? AND account_a=? AND account_b=? LIMIT 2`)
    const activeTerm = now => {
      const term = readApprovedTerm()
      return term?.approved === true && term.campusId === campusId && term.termId === termId &&
        [term.start, term.end].every(Number.isSafeInteger) && term.start <= now && now < term.end
    }
    const pairAllowed = (sender, recipient, now) => {
      if (!id(sender) || !id(recipient) || sender === recipient) return false
      const [a, b] = [sender, recipient].sort()
      const rows = pairs.all(campusId, termId, a, b)
      if (rows.length !== 1) return false
      const { consentA, consentB, startsAt, expiresAt, revokedAt } = rows[0]
      return consentA === 1 && consentB === 1 && revokedAt === null &&
        [startsAt, expiresAt].every(Number.isSafeInteger) && startsAt <= now && now < expiresAt
    }
    const byCode = db.transaction((request, now) => {
      if (!activeTerm(now)) return null
      return createFriendlyContactReader({
        clock: () => now,
        readIssuedCode: ({ code }) => {
          const rows = codes.all(campusId, termId, code)
          return rows.length === 1 ? { ...rows[0], enabled: rows[0].enabled === 1, campusId, termId } : null
        },
        readPairPermission: ({ sender, recipient }) => pairAllowed(sender, recipient, now),
      })(request)
    })
    const byPair = db.transaction((sender, recipient, now) => activeTerm(now) && pairAllowed(sender, recipient, now))
    return {
      readVisibleContact(request) {
        try {
          if (request?.campusId !== campusId || request.termId !== termId || !id(request.actor) || !codeOk(request.code)) return null
          const now = clock()
          return Number.isSafeInteger(now) ? byCode(request, now) : null
        } catch { return null }
      },
      allowNewRoom(sender, recipient) {
        try {
          const now = clock()
          return Number.isSafeInteger(now) && byPair(sender, recipient, now)
        } catch { return false }
      },
    }
  } catch { return closed }
}
