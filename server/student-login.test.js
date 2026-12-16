// @vitest-environment node
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import express from 'express'

let db, server, base
const generateToken = vi.fn(() => { throw Error('Retired student login must not issue a token') })

beforeAll(async () => {
  db = new Database(':memory:')
  db.exec(`
    CREATE TABLE classes (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE students (id TEXT PRIMARY KEY, student_no TEXT, name TEXT, name_en TEXT, grade INTEGER, class_id TEXT);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT,
      real_name TEXT, name_en TEXT, grade INTEGER, class_id_ref TEXT, is_guest INTEGER, created_at INTEGER,
      game_points INTEGER DEFAULT 0, last_login_at INTEGER);
    CREATE TABLE trainers (user_id TEXT PRIMARY KEY);
  `)
  vi.doMock('./db.js', () => ({ db }))
  vi.doMock('./utils/token.js', () => ({ generateToken, verifyToken: () => null }))
  const auth = (await import('./routes/auth.js')).default
  const game = (await import('./routes/game-v2.js')).default
  const app = express()
  app.use(express.json())
  app.use('/api/auth', auth)
  app.use('/api/v2', game)
  server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

beforeEach(() => {
  generateToken.mockClear()
  db.exec(`DELETE FROM trainers; DELETE FROM users; DELETE FROM students; DELETE FROM classes;
    INSERT INTO classes VALUES ('class-demo', 'Fixture Class');
    INSERT INTO students VALUES ('roster-demo', '0001', 'Fixture Name', 'Demo Name', 7, 'class-demo');`)
})

afterAll(async () => {
  if (server) {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
  db?.close()
  vi.doUnmock('./db.js')
  vi.doUnmock('./utils/token.js')
})

function snapshot() {
  return {
    classes: db.prepare('SELECT * FROM classes ORDER BY id').all(),
    students: db.prepare('SELECT * FROM students ORDER BY id').all(),
    users: db.prepare('SELECT * FROM users ORDER BY id').all(),
    trainers: db.prepare('SELECT * FROM trainers ORDER BY user_id').all(),
    writes: db.prepare('SELECT total_changes()').pluck().get(),
  }
}

function existingAccount(id, username, role, grade, points) {
  db.prepare(`INSERT INTO users (id,username,role,grade,class_id_ref,is_guest,game_points,last_login_at)
    VALUES (?,?,?,?,'class-demo',0,?,42)`).run(id, username, role, grade, points)
  db.prepare('INSERT INTO trainers VALUES (?)').run(id)
}

describe.each(['/api/auth/student/login', '/api/v2/auth/student/login'])('%s retired', path => {
  async function expectRetired(body) {
    const before = snapshot()
    const response = await fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(3500),
    })
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({ code: 'RETIRED_LOGIN' })
    expect(generateToken).not.toHaveBeenCalled()
    expect(snapshot()).toEqual(before)
  }

  it.each([
    ['roster name', { studentNo: '0001', realName: 'Fixture Name' }],
    ['alternate roster name', { studentNo: '0001', realName: '  dEmO   NAME ' }],
    ['unknown roster number', { studentNo: '9999', realName: 'Fixture Name' }],
    ['incorrect name', { studentNo: '0001', realName: 'Not Listed' }],
    ['missing fields', {}],
    ['blank name', { studentNo: '0001', realName: ' ' }],
    ['non-string number', { studentNo: 1, realName: 'Fixture Name' }],
  ])('returns the same closure for %s, without provisioning', async (_case, body) => {
    await expectRetired(body)
  })

  it('preserves existing identities, grades, points, trainers and roster on overlap', async () => {
    existingAccount('plain-demo', '0001', 'student', 7, 73)
    existingAccount('legacy-demo', 'stu_0001', 'student', 6, 81)
    db.exec(`
      INSERT INTO students VALUES ('duplicate-demo','0001','Fixture Name','Demo Name',7,'class-demo');
      INSERT INTO students VALUES ('prefix-demo','stu_0001','Another Fixture','Another Demo',6,'class-demo');
    `)
    await expectRetired({ studentNo: '0001', realName: 'Fixture Name' })
    await expectRetired({ studentNo: 'stu_0001', realName: 'Another Fixture' })
  })

  it('does not touch an existing staff account that overlaps a roster number', async () => {
    existingAccount('admin-demo', '0001', 'admin', 7, 29)
    await expectRetired({ studentNo: '0001', realName: 'Fixture Name' })
  })
})
