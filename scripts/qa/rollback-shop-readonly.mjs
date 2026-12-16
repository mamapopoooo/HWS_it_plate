/** Narrow fallback policy for the isolated Windows shop rollback rehearsal. */
const allowed = new Set(['/api/v2/wallet', '/api/v3/character/shop'])

export function rollbackShopReadOnly(req, res, next) {
  // Compare the original raw pathname; do not normalize or permit route prefixes.
  const pathname = req.originalUrl.split('?', 1)[0]
  if (req.method === 'GET' && allowed.has(pathname)) return next()
  return res.set('Cache-Control', 'no-store')
    .set('Retry-After', '60')
    .status(503)
    .json({ success: false, code: 'ROLLBACK_READ_ONLY' })
}
