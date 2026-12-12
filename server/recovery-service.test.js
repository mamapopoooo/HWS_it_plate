// @vitest-environment node
import { it, expect } from 'vitest'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { copyFileSync, constants, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'

const root = fileURLToPath(new URL('../', import.meta.url))
const boot = [
  "const net = require('node:net')",
  'const listen = net.Server.prototype.listen',
  'net.Server.prototype.listen = function (_port, cb) {',
  '  net.Server.prototype.listen = listen',
  "  this.once('listening', () => process.send(this.address().port))",
  "  return listen.call(this, 0, '127.0.0.1', cb)",
  '}',
  "process.on('message', (message) => { if (message === 'stop') process.emit('SIGTERM') })",
  "import('./server/index.js')",
].join('\n')

async function withServer(dbFile, admin, use) {
  const child = spawn(process.execPath, ['-e', boot], {
    cwd: root,
    env: {
      ...process.env, NODE_ENV: 'test', PET_GARDEN_DB: dbFile,
      ADMIN_USERNAME: admin.username, ADMIN_PASSWORD: admin.password,
      PET_GARDEN_RANKED_PRACTICE: '0',
    },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
  const exited = new Promise(resolveExit => child.once('close', resolveExit))
  let startTimer
  try {
    const port = await new Promise((ready, reject) => {
      startTimer = setTimeout(() => reject(new Error('Isolated service startup timed out')), 8000)
      child.once('error', reject)
      child.once('message', ready)
      child.once('close', code => reject(new Error('Isolated service stopped before health check (' + code + ')')))
    })
    expect(Number.isInteger(port)).toBe(true)
    const call = async (path, { token, body } = {}) => {
      const response = await fetch('http://127.0.0.1:' + port + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(4000),
      })
      expect(response.status, path).toBe(200)
      return response.json()
    }
    expect(await call('/api/health')).toMatchObject({ status: 'ok' })
    await use(call)
  } finally {
    clearTimeout(startTimer)
    if (child.connected) child.send('stop', () => {})
    const force = setTimeout(() => child.kill(), 3500)
    try { await exited } finally { clearTimeout(force) }
  }
}

it('从测试快照启动真实服务并读回同一学生、积分、皮肤和榜单', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'mojing-recovery-service-'))
  const sourceFile = join(tmp, 'practice-source.db')
  const snapshot = join(tmp, 'practice-snapshot.db')
  const restored = join(tmp, 'practice-restored.db')
  const admin = { username: 'fixture-admin', password: 'Test!' + randomBytes(16).toString('hex') }
  const student = { studentNo: 'QA-RESTORE', realName: 'Fixture Student' }
  let studentId
  try {
    await withServer(sourceFile, admin, async (call) => {
      const teacher = await call('/api/auth/admin/login', { body: admin })
      const db = new Database(sourceFile, { fileMustExist: true })
      try {
        db.prepare('INSERT INTO classes(id,name,user_id) VALUES(?,?,?)').run('recovery-class','Fixture Class',teacher.user.id)
        db.prepare('INSERT INTO students(id,class_id,student_no,name,grade,gender) VALUES(?,?,?,?,7,?)')
          .run('recovery-student','recovery-class',student.studentNo,student.realName,'male')
        const login = await call('/api/v2/auth/student/login', { body: student })
        studentId = login.user.id
        const token = login.token
        const award = amount => call('/api/v2/teacher/sync-points', {
          token: teacher.token, body: { expectedTeacherId: teacher.user.id, records: [{
            version: 2, studentId: 'recovery-student', userId: studentId,
            eventId: randomUUID(), studentNo: student.studentNo, amount, reason: 'Fixture lesson',
          }] },
        })
        await award(300)
        const skinId = 'skin_school_m'
        const shop = await call('/api/v3/character/shop', { token })
        const price = shop.skins.find(s => s.id === skinId).price
        expect(price).toBe(36)
        await call('/api/v3/character/buy-skin', { token, body: { skinId, expectedPrice: price } })
        await call('/api/v3/character/equip-skin', { token, body: { skinId } })
        expect(await call('/api/v2/wallet', { token })).toMatchObject({ points: 264 })
        await db.backup(snapshot)
        await award(50)
        expect(await call('/api/v2/wallet', { token })).toMatchObject({ points: 314 })
      } finally { db.close() }
    })
    copyFileSync(snapshot, restored, constants.COPYFILE_EXCL)
    await withServer(restored, admin, async (call) => {
      const login = await call('/api/v2/auth/student/login', { body: student })
      expect(login.user).toMatchObject({ id: studentId, grade: 7, gamePoints: 264 })
      const token = login.token
      expect(await call('/api/v2/wallet', { token })).toMatchObject({ points: 264 })
      expect(await call('/api/v3/character/me', { token })).toMatchObject({
        character: { currentSkin: { id: 'skin_school_m' } },
      })
      expect((await call('/api/v3/rankings/points', { token })).rankings).toEqual([
        { rank: 1, value: 264, isMe: true },
      ])
    })
    const original = new Database(sourceFile, { readonly: true, fileMustExist: true })
    try { expect(original.prepare('SELECT game_points FROM users WHERE id = ?').pluck().get(studentId)).toBe(314) }
    finally { original.close() }
  } finally {
    if (dirname(resolve(tmp)) !== resolve(tmpdir())) throw new Error('Unexpected test database path')
    rmSync(tmp, { recursive: true, force: true })
  }
}, 24000)
