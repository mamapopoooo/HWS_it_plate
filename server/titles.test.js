// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import express from 'express'
import { installStudentCutover } from '../candidates/student-login/install-cutover.mjs'

vi.mock('./utils/token.js', () => ({
  verifyToken: () => null,
  generateToken: () => { throw new Error('Legacy signing is not part of this fixture') },
}))

const fixtureOrigin = 'https://fixture.school.invalid'
const secureHeaders = { Origin: fixtureOrigin, 'X-Fixture-Secure': 'yes' }
const sessions = new Map()

let db, http, base
const userId = 'fixture-title-student'
const otherId = 'fixture-title-other'
const studentWithoutTrainer = 'fixture-title-no-trainer'

beforeAll(async () => {
  process.env.PET_GARDEN_DB = ':memory:'
  const database = await import('./db.js')
  db = database.db
  if (db.name !== ':memory:') throw new Error('称号测试必须使用内存库')
  database.initDb()
  ;(await import('./game/migrate-v2.js')).migrateV2()
  ;(await import('./game/migrate-v3.js')).migrateV3()
  ;(await import('./game/migrate-roster.js')).migrateRoster()
  ;(await import('./game/import-seeds.js')).importSeeds()
  ;(await import('./utils/userSchema.js')).ensureUserColumns()
  const studentNos = ['001', '002']
  db.exec(`INSERT INTO classes (id,name) VALUES ('fixture-class','Fixture Class');
    INSERT INTO students (id,student_no,class_id,name,name_en) VALUES
     ('roster-a','001','fixture-class','RosterOne','FictionOne'), ('roster-b','002','fixture-class','RosterTwo','FictionTwo');`)
  const addUser = db.prepare(`INSERT INTO users(id,username,password_hash,role,is_guest,grade,game_points,class_id_ref)
    VALUES(?, ?, '', ?, 0, 7, 1000, ?)`)
  addUser.run(userId, studentNos[0], 'student', 'fixture-class')
  addUser.run(studentWithoutTrainer, studentNos[1], 'student', 'fixture-class')
  addUser.run(otherId, 'staff-fixture', 'admin', null)
  const app = express()
  const cutover = installStudentCutover(app, db, {
    approved: true, origin: fixtureOrigin, fixtureTransport: req => req.get('X-Fixture-Secure') === 'yes',
  })
  const { issued } = cutover.prepare(studentNos, { preview: false })
  app.use(express.json())
  app.use('/api/v2', (await import('./routes/game-v2.js')).default)
  http = app.listen(0, '127.0.0.1')
  await new Promise(resolve => http.once('listening', resolve))
  const origin = `http://127.0.0.1:${http.address().port}`
  base = origin + '/api/v2'
  for (const [index, actor] of [userId, studentWithoutTrainer].entries()) {
    const issue = issued[index]
    const call = (operation, body) => fetch(origin + '/api/auth/student/' + operation, {
      method: 'POST', headers: { ...secureHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    })
    const signIn = await call('sign-in', { studentNo: studentNos[index], proof: issue.code })
    expect(signIn.status).toBe(200)
    const challenge = await signIn.json()
    expect(challenge.code).toBe('PASSWORD_CHANGE_REQUIRED')
    const activate = await call('activate', {
      activation: challenge.activation, password: 'Fixture-forest-1209', nickname: 'TitleFox' + index,
    })
    expect(activate.status).toBe(200)
    const result = await activate.json()
    expect(result.code).toBe('SIGNED_IN')
    sessions.set(actor, result.session)
  }
})

beforeEach(() => {
  db.exec(`DELETE FROM gacha_records; DELETE FROM gacha_pity; DELETE FROM player_pets;
    DELETE FROM player_fragments; DELETE FROM game_points_records; DELETE FROM trainers; UPDATE users SET game_points=1000;`)
  const addTrainer = db.prepare('INSERT INTO trainers(user_id, title) VALUES(?, ?)')
  addTrainer.run(userId, '模拟历史称号')
  addTrainer.run(otherId, '另一位的称号')
})

afterAll(async () => {
  if (http) await new Promise(resolve => http.close(resolve))
  db?.close()
})

async function call(path, body, id = userId) {
  const headers = { ...secureHeaders, 'Content-Type': 'application/json' }
  if (id) headers.Authorization = `Bearer ${sessions.get(id)}`
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, data: await response.json() }
}

const title = id => db.prepare('SELECT title FROM trainers WHERE user_id = ?').get(id).title
const snapshot = () => call('/trainer/titles')
const equip = value => call('/trainer/update-title', { title: value })

function addPull(index, egg, template, tier) {
  db.prepare(`INSERT INTO gacha_records(id,user_id,egg_type,pet_template_id,rarity,pity_count,created_at,tier)
    VALUES(?,?,?,?,6,?,?,?)`).run(`fixture-pull-${index}`, userId, egg, template, index, index, tier)
}

it('无获分记录时两接口均返回未知，非零余额不解锁境界称号', async () => {
  expect(await call('/trainer/me')).toMatchObject({status:200,data:{trainer:{game_points:1000,lifetime_points:null}}})
  expect(await snapshot()).toMatchObject({status:200,data:{lifetimePoints:null,realmKey:null,unlocked:['初入山门']}})
  expect((await equip('山客')).status).toBe(403)
})

it('称号和资料共享正向获分累计，真实抽卡消费与负向更正均不降境界', async () => {
  const addPoints = db.prepare("INSERT INTO game_points_records(id,user_id,amount,reason,category,created_at) VALUES(?,?,?,'模拟记分','teacher_sync',1)")
  addPoints.run('fixture-award',userId,300)
  addPoints.run('fixture-adjustment',userId,-250)
  addPoints.run('fixture-other-award',otherId,999)
  expect(await call('/gacha/draw',{kind:'single'})).toMatchObject({status:200,data:{newPoints:997}})
  expect(await call('/trainer/me')).toMatchObject({status:200,data:{trainer:{lifetime_points:300,game_points:997}}})
  expect(await snapshot()).toMatchObject({status:200,data:{lifetimePoints:300,realmKey:'jindan'}})
  expect((await equip('照影')).status).toBe(200)
})

it('旧蛋型默认 tier 优先取模板，失联历史保留未知，不因旧 rarity=6 解锁', async () => {
  addPull(1,'normal',null,1)
  expect(await snapshot()).toMatchObject({data:{gacha:{pulls:1,firstTier3At:0,tier3Count:0,unknownTierCount:1}}})
  expect((await equip('欧皇')).status).toBe(403)
  addPull(2,'legendary','pet_qinglong',1)
  addPull(3,'v3','pet_qinglong',3)
  db.exec("INSERT INTO pets_template(id,name,element,role) VALUES('fixture-legacy','模拟旧模板','火','输出')")
  addPull(4,'rare','fixture-legacy',1)
  expect(await snapshot()).toMatchObject({data:{gacha:{pulls:4,firstTier3At:2,tier3Count:2,unknownTierCount:2}}})
  expect((await equip('欧皇')).status).toBe(200)
})

it('V3 权威 tier 不用模板覆盖，首次第60抽出四象解锁非酋A方案', async () => {
  for (let i = 1; i < 60; i++) addPull(i,'v3','pet_qinglong',1)
  addPull(60,'v3','pet_qinglong',3)
  expect(await snapshot()).toMatchObject({data:{
    gacha:{pulls:60,firstTier3At:60,tier3Count:1,unknownTierCount:0},
    titles:expect.arrayContaining([expect.objectContaining({name:'非酋',enabled:true,unlocked:true})]),
  }})
  for (const name of ['欧皇','十连有缘']) expect((await equip(name)).status).toBe(403)
  expect(title(userId)).toBe('模拟历史称号')
  expect((await equip('非酋')).status).toBe(200)
  expect(title(userId)).toBe('非酋')
  // 首次高阶之后的未知记录不撤销已经有完整证据的成就。
  addPull(61,'normal',null,1)
  expect((await equip('非酋')).status).toBe(200)
})

it.each([0, 59, 61])('无高阶或首次高阶第%s抽不冒充吃满60抽保底', async first => {
  for (let i = 1; i <= 61; i++) addPull(i,'v3','pet_qinglong',i === first ? 3 : 1)
  expect((await equip('非酋')).status).toBe(403)
})

it('首轮历史品阶未知或先出过高阶，后续第60抽不能解锁非酋', async () => {
  for (let i = 1; i <= 60; i++) addPull(i,'v3','pet_qinglong',i === 60 ? 3 : 1)
  db.exec("UPDATE gacha_records SET egg_type='normal',pet_template_id=NULL,tier=1 WHERE id='fixture-pull-1'")
  expect(await snapshot()).toMatchObject({data:{gacha:{firstTier3At:60,unknownBeforeFirstTier3:1}}})
  expect((await equip('非酋')).status).toBe(403)
  db.exec("UPDATE gacha_records SET egg_type='v3',tier=3 WHERE id='fixture-pull-1'")
  expect((await equip('非酋')).status).toBe(403)
})

it('缺字段或非字符串拒绝且零写入，明确空串才清空，提交只作用于认证账号', async () => {
  for (const body of [{},{title:null},{title:123},{title:[]},{title:{}}]) {
    expect((await call('/trainer/update-title',body)).status).toBe(400)
  }
  expect((await equip(' ')).status).toBe(403)
  expect((await call('/trainer/update-title',{title:''},null)).status).toBe(401)
  expect((await call('/trainer/update-title',{title:''},studentWithoutTrainer)).status).toBe(404)
  expect(title(userId)).toBe('模拟历史称号')
  expect((await call('/trainer/update-title',{title:'初入山门',userId:otherId})).status).toBe(200)
  expect(title(userId)).toBe('初入山门')
  expect((await equip('')).status).toBe(200)
  expect(title(userId)).toBe('')
  expect(title(otherId)).toBe('另一位的称号')
})
