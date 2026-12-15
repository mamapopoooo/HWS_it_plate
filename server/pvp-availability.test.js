// @vitest-environment node
import { once } from 'node:events'
import Database from 'better-sqlite3'
import express from 'express'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({ db: null }))
vi.mock('./db.js', () => ({ get db() { return fixture.db } }))
vi.mock('./utils/token.js', () => ({
  verifyToken: (token) => ['one', 'three', 'teacher', 'missing'].includes(token) ? { userId: token } : null,
}))
import game from './routes/game-v3.js'

let db, server, origin
beforeAll(async () => {
  db = fixture.db = new Database(':memory:')
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, role TEXT, is_guest INTEGER);
    CREATE TABLE player_pets (id TEXT PRIMARY KEY, user_id TEXT);
    INSERT INTO users VALUES ('one','one','student',0),('three','three','student',0),
      ('teacher','teacher','admin',0),('guest-id','guest','student',1);
    INSERT INTO player_pets VALUES ('p1','one'),('p2','three'),('p3','three'),('p4','three');
  `)
  const app = express()
  app.use('/api/v3', game)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
})
afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
  db?.close()
})
function read(token) {
  return fetch(origin + '/api/v3/pvp/availability', {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    signal: AbortSignal.timeout(3000),
  })
}
it.each([['one', false], ['three', true]])('reads only own roster readiness for %s and keeps both modes closed', async (token, rosterReady) => {
  const before = db.prepare('SELECT total_changes() AS changes').get()
  const response = await read(token)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(await response.json()).toEqual({ rosterReady, requiredPets: 3, modes: { ranked: 'closed', friendly: 'closed' } })
  expect(db.prepare('SELECT total_changes() AS changes').get()).toEqual(before)
})
it.each([[undefined, 401], ['missing', 401], ['guest', 403], ['teacher', 403]])('does not return availability to %s', async (token, status) => {
  const response = await read(token)
  expect(response.status).toBe(status)
  expect(await response.json()).not.toHaveProperty('modes')
})
