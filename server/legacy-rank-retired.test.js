// @vitest-environment node
import { once } from 'node:events'
import express from 'express'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

const { prepare } = vi.hoisted(() => ({ prepare: vi.fn(() => { throw Error('Retired route must not read storage') }) }))
vi.mock('./db.js', () => ({ db: { prepare } }))
import legacyGame from './routes/game.js'

let server, base
beforeAll(async () => {
  const app = express()
  app.use('/api/game', legacyGame)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port
})
afterAll(async () => {
  if (!server) return
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
})
it('retires the obsolete leaderboard with no identifiers, caching or database reads', async () => {
  for (const suffix of ['', '?grade=6', '?grade=7']) {
    const res = await fetch(base + '/api/game/rankings' + suffix, { signal: AbortSignal.timeout(3000) })
    expect(res.status).toBe(410)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const result = await res.json()
    expect(Object.keys(result).sort()).toEqual(['code', 'error'])
    expect(result.code).toBe('LEGACY_RANKING_RETIRED')
  }
  expect(prepare).not.toHaveBeenCalled()
})
