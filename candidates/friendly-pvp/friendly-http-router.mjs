import express from 'express'

const unavailable = { code: 'FRIENDLY_UNAVAILABLE' }

// Candidate HTTP boundary only. The release app does not mount it.
export function createFriendlyRouter({ pilotApproved = false, service, capability } = {}) {
  const router = express.Router()
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    if (pilotApproved !== true || service?.hasPairPolicy !== true || typeof service?.handle !== 'function' || typeof capability !== 'function') {
      return res.status(404).json(unavailable)
    }
    next()
  })

  router.get('/availability', async (req, res, next) => {
    try {
      const result = await capability({ method: 'GET', context: req })
      if (result.status !== 200 || result.value?.friendly !== true) {
        return res.status(result.status === 200 ? 503 : result.status).json(unavailable)
      }
      return res.json({ friendly: true })
    } catch (error) { next(error) }
  })

  const dispatch = async (req, res, next) => {
    try {
      const result = await service.handle({ method: req.method, path: req.path, context: req, body: req.body })
      return res.status(result.status).json(result.value)
    } catch (error) { next(error) }
  }
  for (const path of ['/inbox', '/snapshot']) router.get(path, dispatch)
  const json = express.json({ limit: '4kb' })
  for (const path of ['/invite', '/accept', '/reject', '/draft', '/confirm']) {
    router.post(path, (req, res, next) => {
      if (!req.is('application/json')) return res.status(415).json({ code: 'JSON_REQUIRED' })
      next()
    }, json, dispatch)
  }
  router.use((_req, res) => res.status(404).json({ code: 'NOT_FOUND' }))
  router.use((error, _req, res, next) => {
    if (res.headersSent) return next(error)
    if (error.type === 'entity.too.large') return res.status(413).json({ code: 'BODY_TOO_LARGE' })
    if (error.type === 'entity.parse.failed') return res.status(400).json({ code: 'INVALID_JSON' })
    return res.status(503).json(unavailable)
  })
  return router
}
