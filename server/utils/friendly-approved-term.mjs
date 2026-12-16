// Read-only provider for the closed friend pilot. No policy tables are created here.
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && value.trim() === value

export function openFriendlyApprovedTerm(db, { campusId, termId, clock = Date.now } = {}) {
  const closed = () => null
  if (!id(campusId) || !id(termId) || typeof clock !== 'function') return closed
  let terms, classes
  try {
    const present = db.prepare("SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN ('school_friendly_release_terms','school_friendly_release_classes')").pluck().get()
    if (present !== 2) return closed
    terms = db.prepare(
      'SELECT term_id, starts_at, ends_at FROM school_friendly_release_terms WHERE campus_id=? AND approved=1 AND starts_at<=? AND ends_at>? LIMIT 2')
    classes = db.prepare(
      'SELECT class_id FROM school_friendly_release_classes WHERE campus_id=? AND term_id=? AND approved=1 LIMIT 501')
  } catch { return closed }
  const read = db.transaction(now => {
    const rows = terms.all(campusId, now, now)
    if (rows.length !== 1 || rows[0].term_id !== termId) return null
    const { starts_at: start, ends_at: end } = rows[0]
    if (![start, end].every(Number.isSafeInteger) || start > now || end <= now) return null
    const classIds = classes.all(campusId, termId).map(row => row.class_id)
    if (!classIds.length || classIds.length > 500 || !classIds.every(id) || new Set(classIds).size !== classIds.length) return null
    return { approved:true, campusId, termId, start, end, classIds }
  })
  return () => {
    try {
      const now = clock()
      return Number.isSafeInteger(now) ? read(now) : null
    } catch { return null }
  }
}
