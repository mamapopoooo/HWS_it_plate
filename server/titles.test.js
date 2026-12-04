// @vitest-environment node
/**
 * 称号服务端回归：成就判定（含旧 v2 记录 tier 兼容）、累计积分口径、update-title 防刷
 */
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import express from 'express'
import { generateToken } from './utils/token.js'

let db, server, base, titles

beforeAll(async () => {
  db = new Database(':memory:')
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT,
      real_name TEXT, name_en TEXT, grade INTEGER, class_id_ref TEXT, is_guest INTEGER DEFAULT 0, created_at INTEGER, game_points INTEGER DEFAULT 0);
    CREATE TABLE trainers(user_id TEXT PRIMARY KEY, level INTEGER DEFAULT 1, exp INTEGER DEFAULT 0, title TEXT DEFAULT '新手训练师');
    CREATE TABLE pets_template(id TEXT PRIMARY KEY, name TEXT, tier INTEGER DEFAULT 1, trigram TEXT, element TEXT, role TEXT, description TEXT, skills_json TEXT, image_prefix TEXT, sort_order INTEGER, is_active INTEGER DEFAULT 1);
    CREATE TABLE gacha_records(id TEXT PRIMARY KEY, user_id TEXT, egg_type TEXT, pet_template_id TEXT, skin_id TEXT, rarity TEXT, pity_count INTEGER, created_at INTEGER, tier INTEGER DEFAULT 1, trigram TEXT);
    CREATE TABLE game_points_records(id TEXT PRIMARY KEY, user_id TEXT, amount INTEGER, reason TEXT, category TEXT, created_at INTEGER);
  `)
  vi.doMock('./db.js', () => ({ db }))
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    titles = await import('./utils/titles.js')
  } finally {
    log.mockRestore()
  }
  const app = express()
  app.use(express.json())
  app.use('/api/v2', (await import('./routes/game-v2.js')).default)
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }))
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

beforeEach(() => {
  db.exec(`DELETE FROM gacha_records; DELETE FROM game_points_records; DELETE FROM trainers; DELETE FROM users; DELETE FROM pets_template;
    INSERT INTO users(id,username,role,grade) VALUES('u1','0001','student',7);
    INSERT INTO trainers(user_id,level,title) VALUES('u1',1,'新手训练师');
    INSERT INTO pets_template(id,name,tier) VALUES('pet_qinglong','青龙',3),('pet_zhu','鴸',1);`)
})

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  db?.close()
  vi.doUnmock('./db.js')
})

function addPull(templateId, recordTier, at) {
  db.prepare(`INSERT INTO gacha_records(id,user_id,egg_type,pet_template_id,rarity,pity_count,created_at,tier)
    VALUES(?,?,?,?,?,?,?,?)`).run(`g-${at}-${Math.random()}`, 'u1', 'single', templateId, 'common', at, at, recordTier)
}

async function call(path, body, method) {
  const res = await fetch(base + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${generateToken('u1')}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, data: await res.json() }
}

describe('抽卡成就统计', () => {
  it('旧 v2 记录 tier 缺失/默认 1 时，用宠物模板 tier 兜底', () => {
    // 记录里 tier 写成默认 1，但抽到的是四象(青龙，模板 tier=3)
    for (let i = 1; i <= 5; i += 1) addPull('pet_qinglong', 1, i)
    const stats = titles.gachaStats(db, 'u1')
    expect(stats.pulls).toBe(5)
    expect(stats.firstTier3At).toBe(1)
    expect(stats.tier3Count).toBe(5)
  })

  it('欧皇：前 10 抽内有四象', () => {
    addPull('pet_zhu', 1, 1)
    addPull('pet_qinglong', 3, 2)
    const { unlocked } = titles.achievementUnlocked(db, 'u1')
    expect(unlocked.has('t_ach_ouhuang')).toBe(true)
  })

  it('非酋为草案（enabled=false），吃满 60 抽也不解锁', () => {
    for (let i = 1; i <= 59; i += 1) addPull('pet_zhu', 1, i)
    addPull('pet_qinglong', 3, 60)
    const { unlocked } = titles.achievementUnlocked(db, 'u1')
    expect(unlocked.has('t_ach_ouhuang')).toBe(false)
    expect(unlocked.has('t_ach_feijiu')).toBe(true) // 判定函数能看到
    const allowed = titles.allowedTitleNames(db, 'u1')
    // 但草案不进入可佩戴集合
    expect(allowed.names.has('非酋')).toBe(false)
  })
})

describe('境界与累计积分口径', () => {
  it('只看正数流水累计，消费不影响境界', () => {
    db.prepare("INSERT INTO game_points_records(id,user_id,amount,reason,category,created_at) VALUES('r1','u1',300,'获分','test',1)").run()
    db.prepare("INSERT INTO game_points_records(id,user_id,amount,reason,category,created_at) VALUES('r2','u1',-250,'抽卡消费','test',2)").run()
    const allowed = titles.allowedTitleNames(db, 'u1')
    expect(allowed.lifetime).toBe(300)
    expect(allowed.realmKey).toBe('jindan')
    expect(allowed.names.has('照影')).toBe(true)
  })
})

describe('update-title 防刷', () => {
  it('缺字段 → 400，不被当成清空成功', async () => {
    const r = await call('/api/v2/trainer/update-title', {})
    expect(r.status).toBe(400)
  })

  it('非字符串 → 400', async () => {
    const r = await call('/api/v2/trainer/update-title', { title: 123 })
    expect(r.status).toBe(400)
  })

  it('未解锁/乱编 → 403', async () => {
    const r = await call('/api/v2/trainer/update-title', { title: '随便编的名字' })
    expect(r.status).toBe(403)
  })

  it('已解锁 → 200；空串 → 200 取消佩戴', async () => {
    const ok = await call('/api/v2/trainer/update-title', { title: '初入山门' })
    expect(ok.status).toBe(200)
    expect(db.prepare("SELECT title FROM trainers WHERE user_id='u1'").get().title).toBe('初入山门')
    const clear = await call('/api/v2/trainer/update-title', { title: '' })
    expect(clear.status).toBe(200)
    expect(db.prepare("SELECT title FROM trainers WHERE user_id='u1'").get().title).toBe('')
  })
})
