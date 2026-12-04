// @vitest-environment node
// QD-19 方案B（Qoder 原对话，第十三轮，应 Codex 2026-12-03「ff5f739第十二轮复验与QD19分配」）：
// v1 旧名单入口（/api/students 单条新增 + /import 批量）在**同一事务**里为有学号的新档案
// 建立学生 users 身份与 trainers，身份 grade 严格取刚落库的 students.grade 原值（允许 0/NULL），
// 不从班级名/课程推断；单条新增补齐姓名/学号合法性、重复与账号占用（含旧 stu_ 前缀）409。
//
// 为什么用完整启动链而不是手搓 DDL：trainers/users 的列与外键由 migrateV2/V3/roster 建，
// 手搓表会让「身份建没建成」这件事测得不真实。库走 PET_GARDEN_DB=:memory:，
// 不落文件、不碰工作区默认库、不读 seeds 真实名单（AGENTS.md 2026-12-03 模拟试用要求）。
// 学号 9900009xx 与姓名「示例*」全部虚构。
//
// 积分链路挂**真实 game-v2 路由**：验收目标是「导入后无需学生先登录即可取得双 ID 并提交积分」，
// 所以必须让线上那份 sync-points 处理器自己判身份，而不是测试里复刻一遍判定。

process.env.PET_GARDEN_DB = ':memory:'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import express from 'express'
import { generateToken } from './utils/token.js'

let db, server, base, adminToken, CASCADE

const NO = (n) => `9900009${String(n).padStart(2, '0')}`
const FFD = String.fromCharCode(0xfffd)

async function call(path, { method, body, token } = {}) {
  const res = await fetch(`${base}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? adminToken}` },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return { status: res.status, data: await res.json().catch(() => null) }
}
const create = (body) => call('/api/students', { body })
const importBatch = (students) => call('/api/students/import', { body: { classId: 'class-a', students } })

const one = (sql, ...a) => db.prepare(sql).get(...a)
const count = (sql, ...a) => db.prepare(sql).get(...a).n
const studentRow = (no) => one('SELECT * FROM students WHERE student_no = ?', no)
const identityRow = (no) => one("SELECT * FROM users WHERE username = ? AND role = 'student'", no)
const trainerRow = (userId) => one('SELECT * FROM trainers WHERE user_id = ?', userId)

/** 教师页面真实发送形状：version:2 双实例 id + 学号快照 + expectedTeacherId */
async function syncPoints(no, amount, eventId) {
  const s = studentRow(no)
  const u = identityRow(no)
  return call('/api/v2/teacher/sync-points', {
    body: {
      expectedTeacherId: 'u-admin',
      records: [{ version: 2, studentId: s?.id, userId: u?.id, studentNo: no, amount, reason: '课堂表现', eventId }]
    }
  })
}

beforeAll(async () => {
  const dbModule = await import('./db.js')
  db = dbModule.db
  dbModule.initDb()
  ;(await import('./game/migrate-v2.js')).migrateV2()
  ;(await import('./game/migrate-v3.js')).migrateV3()
  ;(await import('./game/migrate-roster.js')).migrateRoster()
  ;(await import('./utils/userSchema.js')).ensureUserColumns()
  CASCADE = (await import('./utils/rosterRefs.js')).USER_DATA_TABLES

  const app = express()
  app.use(express.json())
  app.use('/api/students', (await import('./routes/students.js')).default)
  app.use('/api/classes', (await import('./routes/classes.js')).default)
  app.use('/api/v2', (await import('./routes/game-v2.js')).default)
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
  adminToken = generateToken('u-admin')
})

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  db?.close()
})

beforeEach(() => {
  db.exec('DROP TRIGGER IF EXISTS qd19_fail_trainer')
  db.transaction(() => {
    // 清理顺序按外键来：积分流水/资产表都挂在 users 上，students.class_id 指向 classes，
    // 所以先删子表再删 students/classes，最后删 users，否则 SQLite 直接 FOREIGN KEY constraint failed。
    const teardown = [
      'teacher_point_events', 'custom_pet_images', 'battle_records', 'evaluation_records', 'badges',
      ...CASCADE.filter((t) => t !== 'custom_pets'), 'custom_pets',
      'students', 'classes', 'users'
    ]
    for (const t of teardown) {
      db.prepare(`DELETE FROM ${t}`).run()
    }
    db.prepare('INSERT INTO classes (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run('class-a', 'u-admin', '七年级A班', Date.now(), Date.now())
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, real_name, grade, is_guest, created_at)
      VALUES ('u-admin', '998800001', '', 'admin', '示例管理员', 7, 0, ?)
    `).run(Date.now())
  })()
})

describe('QD-19 方案B：v1 单条新增同事务建身份', () => {
  it('有学号的新档案同时建 students、学生 users 与 trainers', async () => {
    const res = await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    expect(res.status).toBe(200)
    const s = studentRow(NO(21))
    const u = identityRow(NO(21))
    expect(s).toBeTruthy()
    expect(u).toBeTruthy()
    expect(u.real_name).toBe('示例甲')
    expect(u.class_id_ref).toBe('class-a')
    expect(u.is_guest).toBe(0)
    expect(trainerRow(u.id)).toBeTruthy()
  })

  it('身份 grade 严格取刚落库的 students.grade 原值，不按班级名推断', async () => {
    await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    const s = studentRow(NO(21))
    const u = identityRow(NO(21))
    // 班级叫「七年级A班」，但 v1 不推年级：students.grade 是既有默认 0，身份也必须是 0
    expect(s.grade).toBe(0)
    expect(u.grade).toBe(s.grade)
  })

  it('新增后无需学生登录，教师名单读即给出双 ID 并能提交积分', async () => {
    await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    const list = await call('/api/classes/class-a/students')
    const row = list.data.students.find((s) => s.student_no === NO(21))
    expect(row.userId).toBe(identityRow(NO(21)).id)
    expect(row.studentId).toBe(studentRow(NO(21)).id)
    expect(one('SELECT last_login_at FROM users WHERE id = ?', row.userId).last_login_at).toBeNull()

    const sync = await syncPoints(NO(21), 5, 'qd19-create-00000001')
    expect(sync.data.results[0].status).toBe('applied')
    expect(one('SELECT game_points FROM users WHERE id = ?', row.userId).game_points).toBe(5)
  })

  it('无学号行维持旧行为：建档成功但不建身份', async () => {
    const before = count('SELECT COUNT(*) n FROM users')
    const res = await create({ classId: 'class-a', name: '示例无号' })
    expect(res.status).toBe(200)
    expect(one('SELECT * FROM students WHERE name = ?', '示例无号').student_no).toBeNull()
    expect(count('SELECT COUNT(*) n FROM users')).toBe(before)
  })
})

describe('QD-19 方案B：v1 单条新增的合法性与冲突闸', () => {
  it('撞已有学号返回 409 而不是 500，且不写第二行', async () => {
    await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    const again = await create({ classId: 'class-a', name: '示例甲重号', studentNo: NO(21) })
    expect(again.status).toBe(409)
    expect(count('SELECT COUNT(*) n FROM students WHERE student_no = ?', NO(21))).toBe(1)
  })

  it('学号被管理员账号占用时 409，且不建档案', async () => {
    const res = await create({ classId: 'class-a', name: '示例占用', studentNo: '998800001' })
    expect(res.status).toBe(409)
    expect(studentRow('998800001')).toBeUndefined()
  })

  it('学号已被旧 stu_ 前缀账号占用时 409', async () => {
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, real_name, is_guest, created_at)
      VALUES ('u-legacy', ?, '', 'student', '示例旧号', 0, ?)
    `).run(`stu_${NO(22)}`, Date.now())
    const res = await create({ classId: 'class-a', name: '示例乙', studentNo: NO(22) })
    expect(res.status).toBe(409)
    expect(studentRow(NO(22))).toBeUndefined()
  })

  it('学号形如另一名学生的旧前缀账号时 409', async () => {
    await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    const res = await create({ classId: 'class-a', name: '示例前缀', studentNo: `stu_${NO(21)}` })
    expect(res.status).toBe(409)
    expect(studentRow(`stu_${NO(21)}`)).toBeUndefined()
  })

  it('姓名为空时 400，不写库', async () => {
    const res = await create({ classId: 'class-a', name: '   ', studentNo: NO(23) })
    expect(res.status).toBe(400)
    expect(studentRow(NO(23))).toBeUndefined()
  })

  it('姓名含乱码替换符时 400，不写库', async () => {
    const res = await create({ classId: 'class-a', name: `示例${FFD}甲`, studentNo: NO(23) })
    expect(res.status).toBe(400)
    expect(studentRow(NO(23))).toBeUndefined()
  })
})

describe('QD-19 方案B：v1 批量导入同事务建身份', () => {
  it('每行有学号的新档案都建身份与 trainer，且无需登录即可积分', async () => {
    const res = await importBatch([
      { name: '示例甲', studentNo: NO(21) },
      { name: '示例乙', studentNo: NO(22) }
    ])
    expect(res.status).toBe(200)
    expect(res.data).toMatchObject({ success: true, imported: 2 })
    for (const no of [NO(21), NO(22)]) {
      const u = identityRow(no)
      expect(u).toBeTruthy()
      expect(u.grade).toBe(studentRow(no).grade)
      expect(trainerRow(u.id)).toBeTruthy()
    }
    const sync = await syncPoints(NO(22), 6, 'qd19-import-00000001')
    expect(sync.data.results[0].status).toBe('applied')
    expect(one('SELECT game_points FROM users WHERE id = ?', identityRow(NO(22)).id).game_points).toBe(6)
  })

  it('无学号行仍计入 imported，但不建身份', async () => {
    const before = count('SELECT COUNT(*) n FROM users')
    const res = await importBatch([{ name: '示例无号' }])
    expect(res.data).toMatchObject({ success: true, imported: 1 })
    expect(count('SELECT COUNT(*) n FROM users')).toBe(before)
  })

  it('整批冲突时一行都不写，也不建任何身份', async () => {
    await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    const usersBefore = count('SELECT COUNT(*) n FROM users')
    const res = await importBatch([
      { name: '示例乙', studentNo: NO(22) },
      { name: '示例甲重号', studentNo: NO(21) }
    ])
    expect(res.status).toBe(409)
    expect(studentRow(NO(22))).toBeUndefined()
    expect(count('SELECT COUNT(*) n FROM users')).toBe(usersBefore)
  })
})

describe('QD-19 方案B：事务失败同时回滚档案、身份与 trainer', () => {
  // 用 SQLite 触发器在 trainers 写入时强制失败：这是真实的数据库级失败，
  // 不是 mock 出来的异常，能真正检验「档案 + 身份 + trainer 同事务」。
  const failTrainer = () => db.exec(`
    CREATE TRIGGER qd19_fail_trainer BEFORE INSERT ON trainers
    BEGIN SELECT RAISE(ABORT, '示例：trainer 写入失败'); END
  `)

  it('单条新增在 trainer 写入失败时不留档案与身份', async () => {
    failTrainer()
    const res = await create({ classId: 'class-a', name: '示例甲', studentNo: NO(21) })
    db.exec('DROP TRIGGER qd19_fail_trainer')
    expect(res.status).toBe(500)
    expect(studentRow(NO(21))).toBeUndefined()
    expect(identityRow(NO(21))).toBeUndefined()
    expect(count('SELECT COUNT(*) n FROM trainers')).toBe(0)
  })

  it('批量导入在 trainer 写入失败时整批回滚', async () => {
    failTrainer()
    const res = await importBatch([
      { name: '示例甲', studentNo: NO(21) },
      { name: '示例乙', studentNo: NO(22) }
    ])
    db.exec('DROP TRIGGER qd19_fail_trainer')
    expect(res.status).toBe(500)
    expect(count('SELECT COUNT(*) n FROM students')).toBe(0)
    expect(count('SELECT COUNT(*) n FROM users WHERE role = ?', 'student')).toBe(0)
    expect(count('SELECT COUNT(*) n FROM trainers')).toBe(0)
  })
})