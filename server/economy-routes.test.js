// @vitest-environment node
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import express from 'express'
import { randomUUID } from 'node:crypto'
import { installStudentCutover } from '../candidates/student-login/install-cutover.mjs'
import { readFileSync } from 'node:fs'

const domain = 'https://fixture.school.invalid'
const fixturePassword = 'Fixture-forest-1209'
const transportHeaders = { Origin: domain, 'X-Fixture-Secure': 'yes' }
const studentSessions = new Map()
const fixtureStaffToken = id => 'qa-staff:' + id

// Only the legacy staff signer is mocked; student sessions come from the real cutover.
vi.mock('./utils/token.js', () => ({
  generateToken: id => 'qa-staff:' + id,
  verifyToken: value => value?.startsWith('qa-staff:') ? { userId: value.slice(9) } : null,
}))

let db, server, base, cutover
const luwuImage = '/pet-garden/pets/luwu/form1.webp?v=fixture'
beforeAll(async () => {
  db = new Database(':memory:')
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT,
    real_name TEXT, name_en TEXT, grade INTEGER, class_id_ref TEXT, is_guest INTEGER DEFAULT 0,created_at INTEGER);
    CREATE TABLE custom_pets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,created_at INTEGER);
    CREATE TABLE classes(id TEXT PRIMARY KEY,name TEXT,user_id TEXT,created_at INTEGER,updated_at INTEGER);
    CREATE TABLE students(id TEXT PRIMARY KEY,student_no TEXT,name TEXT,class_id TEXT NOT NULL,total_points INTEGER DEFAULT 0,created_at INTEGER);`)
  vi.doMock('./db.js', () => ({ db }))
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    ;(await import('./game/migrate-v2.js')).migrateV2()
    ;(await import('./game/migrate-v3.js')).migrateV3()
    ;(await import('./game/migrate-roster.js')).migrateRoster()
    const petsData = JSON.parse(readFileSync(new URL('../docs/seeds/pets.json', import.meta.url), 'utf8'))
    petsData.pets.find((pet) => pet.id === 'pet_luwu').formImages = { '1': luwuImage }
    ;(await import('./game/import-seeds.js')).importSeeds({ petsData })
  } finally { log.mockRestore() }
})

beforeEach(async () => {
  const app = express()
  app.use(express.json())
  cutover=installStudentCutover(app,db,{approved:true,origin:domain,fixtureTransport:req=>req.get('X-Fixture-Secure')==='yes'})
  app.use('/api/auth', (await import('./routes/auth.js')).default)
  app.use('/api/custom-pets', (await import('./routes/custom-pets.js')).default)
  app.use('/api/classes', (await import('./routes/classes.js')).default)
  app.use('/api/v2', (await import('./routes/game-v2.js')).default)
  app.use('/api/v3/roster', (await import('./routes/roster.js')).default)
  app.use('/api/v3', (await import('./routes/game-v3.js')).default)
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }))
  server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
  studentSessions.clear()
  db.exec(`DELETE FROM student_login_sessions; DELETE FROM student_login_credentials; DELETE FROM player_pets; DELETE FROM player_items; DELETE FROM player_skins; DELETE FROM player_character_skins;
    DELETE FROM player_fragments; DELETE FROM gacha_records; DELETE FROM gacha_pity; DELETE FROM exchange_records; DELETE FROM item_purchase_orders;
    DELETE FROM game_points_records; DELETE FROM trainers; DELETE FROM characters; DELETE FROM users; DELETE FROM students; DELETE FROM classes;
    INSERT INTO users(id,username,role,grade,game_points,class_id_ref) VALUES('demo-user','0001','student',7,1000,'c7'),('demo-teacher','demo-teacher','admin',6,0,NULL);
    INSERT INTO classes(id,name) VALUES('c6','六年级示例班'),('c7','七年级示例班');
    INSERT INTO students(id,student_no,name,name_en,grade,class_id,course) VALUES('s1','0001','示例学生','Demo Name',7,'c7','信息技术 G7');
    INSERT INTO trainers(user_id) VALUES('demo-user');
    INSERT OR REPLACE INTO economy_config(key,value_json) VALUES('gradeCoef','{"6":1,"7":0.6}');
    INSERT OR REPLACE INTO items_template(id,name,type,price) VALUES('demo-item','示例道具','test',7);
    INSERT OR REPLACE INTO skins_template(id,name,pet_template_id,type,price,css_class) VALUES('demo-skin','示例皮肤','pet_qinglong','test',6,'demo');
    INSERT OR REPLACE INTO character_skins(id,name,theme,gender,price) VALUES('demo-character-skin','示例角色','test','male',6);
    INSERT INTO player_pets(id,user_id,template_id,level,awakening_level) VALUES('demo-pet','demo-user','pet_qinglong',1,0);`)
  await enrollStudent('0001','demo-user','InkFox')
})
afterEach(async () => {
  if (server) {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    server=null
  }
})
afterAll(() => { db?.close(); vi.doUnmock('./db.js') })

async function studentAuth(action, body) {
  const response=await fetch(base+'/api/auth/student/'+action,{
    method:'POST',headers:{...transportHeaders,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(4000),
  })
  return {status:response.status,data:await response.json()}
}

async function enrollStudent(studentNo, id, nickname) {
  const [{code}]=cutover.prepare([studentNo],{preview:false}).issued
  const {status,data}=await studentAuth('sign-in',{studentNo,proof:code})
  expect({status,data}).toMatchObject({status:200,data:{code:'PASSWORD_CHANGE_REQUIRED'}})
  const completed=await studentAuth('activate',{activation:data.activation,password:fixturePassword,nickname})
  expect(completed).toMatchObject({status:200,data:{code:'SIGNED_IN',nickname}})
  expect(completed.data.session).toMatch(/^mjs1_/)
  studentSessions.set(id,completed.data.session)
}

function authorization(id) {
  return {...transportHeaders,Authorization:'Bearer '+(studentSessions.get(id)??fixtureStaffToken(id))}
}

async function call(path, body, id = 'demo-user', method) {
  const response = await fetch(base + path, { method: method || (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', ...authorization(id) },
    body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, data: await response.json() }
}
const points = () => db.prepare("SELECT game_points FROM users WHERE id='demo-user'").get().game_points

it('管理员无训练师档案时钱包仍返回真实零余额与价格，不造游戏档案', async () => {
  db.prepare("INSERT INTO users(id,username,role,grade,game_points) VALUES('mock-admin-wallet','mock-admin-wallet','admin',6,0)").run()
  const res = await fetch(base + '/api/v2/wallet', { headers: authorization('mock-admin-wallet') })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ points: 0, shards: 0, prices: { single: 5, ten: 45 } })
  expect(db.prepare('SELECT * FROM trainers WHERE user_id=?').get('mock-admin-wallet')).toBeUndefined()
})

it('我的宠物保留种子配置的 WebP 地址与版本参数', async () => {
  db.prepare("UPDATE player_pets SET template_id = 'pet_luwu' WHERE id = 'demo-pet'").run()
  const result = await call('/api/v3/pets/my')
  expect(result.status).toBe(200)
  expect(result.data.pets[0].formImages).toEqual({
    '1': luwuImage,
    '2': '/pet-garden/pets/luwu/form2.png',
  })
})

describe('年级榜参数与分组', () => {
  it('未知指标包括原型名明确拒绝', async () => {
    db.exec("INSERT OR REPLACE INTO ranking_config(id,name,metric,scope) VALUES('invalid','测试','toString','grade')")
    expect((await call('/api/v3/rankings/invalid?grade=7')).status).toBe(400)
  })
  it.each(['points','power','collection_rate'])('指标%s在分组前筛选年级并在筛选内排名', async metric => {
    db.prepare(`INSERT OR REPLACE INTO ranking_config(id,name,metric,scope) VALUES('test-grade','测试',?,'grade')`).run(metric)
    db.exec("INSERT INTO users(id,username,role,grade,game_points) VALUES('other','other','student',6,9999)")
    const r=await call('/api/v3/rankings/test-grade?grade=7')
    expect(r.status).toBe(200)
    expect(r.data.rankings).toHaveLength(1)
    expect(r.data.rankings[0]).toEqual({ rank:1,isMe:true,nickname:'InkFox',value: { points:1000,power:0,collection_rate:1 }[metric] })
    expect((await call('/api/v3/rankings/test-grade?grade=6')).status).toBe(403)
  })
  it.each(['abc','0','','6%20OR%201=1','6&grade=7'])('拒绝非法年级%s而非SQL报错', async grade => {
    db.exec("INSERT OR REPLACE INTO ranking_config(id,name,metric,scope) VALUES('test-grade','测试','points','grade')")
    expect((await call('/api/v3/rankings/test-grade?grade='+grade)).status).toBe(400)
  })
})

describe('教师持久事件与事务', () => {
  const event = () => ({ version:2,studentId:'s1',userId:'demo-user',eventId:crypto.randomUUID(),studentNo:'0001',amount:5,reason:'示例课堂' })
  const send = records => call('/api/v2/teacher/sync-points',{ records,expectedTeacherId:'demo-teacher' },'demo-teacher')
  it('跨账号提交时拒绝原教师队列，不写任何积分', async () => {
    const r=await call('/api/v2/teacher/sync-points',{records:[event()],expectedTeacherId:'another-teacher'},'demo-teacher')
    expect(r).toMatchObject({status:403,data:{code:'TEACHER_CHANGED'}})
    expect(points()).toBe(1000)
  })
  it('改号后旧快照仍只入原实例，原学号分配给新人不误投', async () => {
    const r=event()
    db.exec("UPDATE students SET student_no='0002' WHERE id='s1'; UPDATE users SET username='0002' WHERE id='demo-user'; INSERT INTO users(id,username,role,game_points) VALUES('new-user','0001','student',0); INSERT INTO students(id,student_no,name,class_id,total_points) VALUES('new-student','0001','示例新生','c7',0)")
    expect((await send([r])).status).toBe(200)
    expect(points()).toBe(1005)
    expect(db.prepare("SELECT game_points FROM users WHERE id='new-user'").get().game_points).toBe(0)
  })
  it('原实例消失则整批拒绝，不能把同号重建档案当原学生', async () => {
    db.exec("UPDATE students SET id='replacement' WHERE id='s1'")
    expect(await send([event()])).toMatchObject({status:409,data:{code:'IDENTITY_CHANGED'}})
    expect(points()).toBe(1000)
    expect(db.prepare('SELECT COUNT(*) n FROM game_points_records').get().n).toBe(0)
  })
  it('旧事件只可核对已有原样账本，禁止旧未入账事件按学号写入', async () => {
    const {version,studentId,userId,...old}=event()
    expect(await send([old])).toMatchObject({status:409,data:{code:'LEGACY_REVIEW_REQUIRED'}})
    db.prepare('INSERT INTO teacher_point_events VALUES(?,?,?,?,?)').run(old.eventId,'demo-teacher',JSON.stringify([old.studentNo,old.amount,old.reason]),'deleted-user',Date.now())
    expect((await send([old])).data.results[0].status).toBe('duplicate')
    expect(await send([{...old,version:2,studentId:'s1',userId:'demo-user'}])).toMatchObject({status:409,data:{code:'EVENT_CONFLICT'}})
    expect(points()).toBe(1000)
  })
  it('绑定错误与有效记录混批时全回滚', async () => {
    expect((await send([event(),{...event(),studentId:'missing'}])).status).toBe(409)
    expect(points()).toBe(1000)
  })
  it('暂停开关和能力探测有效，普通学生拿不到名单实例标识', async () => {
    expect((await call('/api/v2/teacher/sync-points/capabilities',undefined,'demo-teacher')).data).toMatchObject({contractVersion:'teacher-points.v2',stableIdentity:true})
    expect((await call('/api/v2/teacher/sync-points/capabilities')).status).toBe(403)
    const rows=(await call('/api/classes/c7/students',undefined,'demo-teacher')).data.students
    expect(rows[0]).toMatchObject({studentId:'s1',userId:'demo-user'})
    db.exec("UPDATE classes SET user_id='demo-user' WHERE id='c7'")
    const ordinary=(await call('/api/classes/c7/students')).data.students
    expect(ordinary[0].userId).toBeUndefined()
    process.env.TEACHER_POINTS_PAUSED='1'
    try { expect((await send([event()])).status).toBe(503);expect(points()).toBe(1000) } finally { delete process.env.TEACHER_POINTS_PAUSED }
  })
  it('同事件重复只记一次，消费余额与累计分独立', async () => {
    const r=event()
    expect((await send([r])).status).toBe(200)
    expect((await send([r])).data.results[0].status).toBe('duplicate')
    expect(points()).toBe(1005)
    expect(db.prepare('SELECT total_points FROM students').get().total_points).toBe(5)
    expect(db.prepare('SELECT COUNT(*) n FROM game_points_records').get().n).toBe(1)
    expect((await send([{...r,amount:6}])).status).toBe(409)
    expect(points()).toBe(1005)
  })
  it('批次含未知学生或扣款不足时整批回滚', async () => {
    expect((await send([event(),{...event(),userId:'missing'}])).status).toBe(409)
    expect(points()).toBe(1000)
    expect((await send([event(),{...event(),amount:-10000}])).status).toBe(409)
    expect(points()).toBe(1000)
  })
  it('流水失败时余额、累计与去重一起回滚', async () => {
    db.exec("CREATE TEMP TRIGGER fail_points BEFORE INSERT ON game_points_records BEGIN SELECT RAISE(ABORT,'test failure'); END")
    const r=event()
    try { expect((await send([r])).status).toBe(409); expect(points()).toBe(1000)
      expect(db.prepare('SELECT 1 FROM teacher_point_events WHERE event_id=?').get(r.eventId)).toBeUndefined()
    } finally { db.exec('DROP TRIGGER fail_points') }
  })
  it('累计积分溢出时拒绝，余额保持原值', async () => {
    db.prepare('UPDATE students SET total_points=?').run(Number.MAX_SAFE_INTEGER)
    expect((await send([event()])).status).toBe(409)
    expect(points()).toBe(1000)
  })
  it.each([1.5,0,'5'])('非法金额%s不写入，学生无权提交', async amount => {
    expect((await send([{...event(),amount}])).status).toBe(400)
    expect((await call('/api/v2/teacher/sync-points',{ records:[event()] })).status).toBe(403)
    expect(points()).toBe(1000)
  })
})

describe('V3皮肤商店发布关', () => {
  const catalog = '/api/v3/character/shop', buy = '/api/v3/character/buy-skin', equip = '/api/v3/character/equip-skin'
  const id = 'demo-character-skin'
  it('权威报价、购买、穿戴后重新请求仍返回所有权、余额与当前皮肤', async () => {
    expect(await call(catalog)).toMatchObject({status:200,data:{balance:1000,owned:[],equippedSkinId:'',hasCharacter:true}})
    expect((await call(catalog)).data.skins.find(s => s.id===id)).toMatchObject({price:4,basePrice:6})
    expect((await call(equip,{skinId:id})).status).toBe(400)
    expect((await call(buy,{skinId:id,expectedPrice:4})).data).toMatchObject({cost:4,newPoints:996})
    expect((await call(equip,{skinId:id})).data).toMatchObject({equippedSkinId:id})
    expect((await call(catalog)).data).toMatchObject({balance:996,owned:[id],equippedSkinId:id})
  })
  it('仅扣一次，陈旧报价、余额不足和下架不扣也不发', async () => {
    expect(await call(buy,{skinId:id,expectedPrice:6})).toMatchObject({status:409,data:{code:'PRICE_CHANGED',price:4}})
    expect(points()).toBe(1000)
    db.exec("UPDATE users SET game_points=3 WHERE id='demo-user'")
    expect((await call(buy,{skinId:id,expectedPrice:4})).status).toBe(400)
    expect(points()).toBe(3)
    db.exec("UPDATE users SET game_points=1000 WHERE id='demo-user'; UPDATE character_skins SET is_active=0 WHERE id='demo-character-skin'")
    expect((await call(buy,{skinId:id,expectedPrice:4})).status).toBe(404)
    expect(points()).toBe(1000)
    db.exec("UPDATE character_skins SET is_active=1 WHERE id='demo-character-skin'")
    const both = await Promise.all([call(buy,{skinId:id,expectedPrice:4}),call(buy,{skinId:id,expectedPrice:4})])
    expect(both.map(x=>x.status).sort()).toEqual([200,400])
    expect(points()).toBe(996)
    expect((await call(catalog)).data.owned).toEqual([id])
  })
  it('真实种子按主题读取经济价，限定奖励不会买到', async () => {
    const r=await call(catalog);
    expect(r.status).toBe(200);
    const school=r.data.skins.find(s=>s.id==='skin_school_m');
    expect(school.price).toBe(Math.round(school.basePrice * .6));
    expect((await call(buy,{skinId:school.id,expectedPrice:school.price})).status).toBe(200);
    expect((await call(buy,{skinId:'skin_season_m'})).status).toBe(404);
    expect((await call(buy,{skinId:'skin_graduate_m'})).status).toBe(404);
  })
  it('未登录不能读个人商店；拥有但无角色不能声称穿戴成功', async () => {
    expect((await fetch(base + catalog)).status).toBe(401)
    expect(db.prepare("DELETE FROM characters WHERE user_id='demo-user'").run().changes).toBe(1)
    expect((await call(catalog)).data.hasCharacter).toBe(false)
    expect((await call(buy,{skinId:id,expectedPrice:4})).status).toBe(200)
    expect((await call(equip,{skinId:id})).status).toBe(404)
  })
})

describe('真实挂载消费接口', () => {
  it('G7道具单价按配置四舍五入，数量是单价整数倍；G6保留原价', async () => {
    const r = await call('/api/v2/shop/buy', { itemId: 'demo-item', quantity: 3, orderId: randomUUID(), expectedPrice: 4 })
    expect(r).toMatchObject({ status: 200, data: { cost: 12, newPoints: 988 } })
    expect(db.prepare("SELECT quantity FROM player_items WHERE item_id='demo-item'").get().quantity).toBe(3)
    db.exec("UPDATE users SET grade=6 WHERE id='demo-user'")
    expect((await call('/api/v2/shop/buy', { itemId: 'demo-item', orderId: randomUUID(), expectedPrice: 7 })).data.cost).toBe(7)
  })
  it.each([0, -1, 1.5, '2'])('非法数量%s不扣款、不发货', async quantity => {
    expect((await call('/api/v2/shop/buy', { itemId: 'demo-item', quantity, orderId: randomUUID(), expectedPrice: 4 })).status).toBe(400)
    expect(points()).toBe(1000)
    expect(db.prepare('SELECT COUNT(*) AS n FROM player_items').get().n).toBe(0)
  })
  it('运行期倍率配置立即生效，皮肤零价保持免费', async () => {
    db.exec(`UPDATE economy_config SET value_json='{"6":1,"7":0.5}' WHERE key='gradeCoef'`)
    expect((await call('/api/v2/shop/buy', { itemId: 'demo-item', orderId: randomUUID(), expectedPrice: 4 })).data.cost).toBe(4)
    db.exec("UPDATE character_skins SET price=0 WHERE id='demo-character-skin'")
    expect((await call('/api/v3/character/buy-skin', { skinId: 'demo-character-skin' })).data.cost).toBe(0)
    expect(points()).toBe(996)
  })
  it.each(['/api/v2/shop/skins/buy', '/api/v3/character/buy-skin'])('皮肤%s按0.6计价，重复购买不再扣款', async path => {
    const skinId = path.includes('/v2/') ? 'demo-skin' : 'demo-character-skin'
    expect((await call(path, { skinId })).data.cost).toBe(4)
    expect((await call(path, { skinId })).status).toBe(400)
    expect(points()).toBe(996)
  })
  it('资产写入异常时道具与扣款/流水一起回滚', async () => {
    db.exec("CREATE TRIGGER reject_item BEFORE INSERT ON player_items BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
    try {
      expect((await call('/api/v2/shop/buy', { itemId: 'demo-item', orderId: randomUUID(), expectedPrice: 4 })).status).toBe(500)
      expect(points()).toBe(1000)
      expect(db.prepare('SELECT COUNT(*) AS n FROM exchange_records').get().n).toBe(0)
    } finally { db.exec('DROP TRIGGER reject_item') }
  })
  it.each(['/api/v2/pets/demo-pet/awaken','/api/v3/pets/demo-pet/awaken'])('觉醒%s统一定价及碎片上限', async path => {
    db.exec("INSERT INTO player_fragments VALUES('demo-user',3,100)")
    const r = await call(path, {})
    expect(r).toMatchObject({ status: 200, data: { totalCost: 48, fragmentCost: 24, cost: 24, form: 2 } })
    expect(points()).toBe(976)
    expect(db.prepare('SELECT count FROM player_fragments').get().count).toBe(76)
  })
  it('正式求签v2 kind与v3 count复用算法、余额与保底状态', async () => {
    const first = await call('/api/v2/gacha/draw', { kind: 'single' })
    expect(first.status).toBe(200)
    expect(first.data.cost).toBe(3)
    expect(first.data.results).toHaveLength(1)
    expect(first.data.results[0]).toHaveProperty('pet_id')
    const ten = await call('/api/v3/gacha/draw', { count: 10 })
    expect(ten).toMatchObject({ status: 200, data: { cost: 27, pityCount: 11 } })
    expect(ten.data.results).toHaveLength(10)
    expect(points()).toBe(970)
    expect(db.prepare('SELECT COUNT(*) AS n FROM gacha_records').get().n).toBe(11)
  })
  it('旧蛋型保留原基础价格，G7系数统一为0.6', async () => {
    const r = await call('/api/v2/gacha/draw', { eggType: 'normal', count: 1 })
    expect(r).toMatchObject({ status: 200, data: { cost: 120, newPoints: 880 } })
  })
  it('实际求签第60抽至少三阶，不再硬加四阶保底', async () => {
    db.exec("INSERT INTO gacha_pity(user_id,egg_type,count) VALUES('demo-user','v3',59)")
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    try {
      const r = await call('/api/v2/gacha/draw', { kind: 'single' })
      expect(r.status).toBe(200)
      expect(r.data.results[0].tier).toBe(3)
      expect(r.data.pityCount).toBe(60)
    } finally { random.mockRestore() }
  })
  it('觉醒资产更新失败时积分与碎片均回滚', async () => {
    db.exec("INSERT INTO player_fragments VALUES('demo-user',3,100)")
    db.exec("CREATE TRIGGER reject_awaken BEFORE UPDATE OF awakening_level ON player_pets BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
    try {
      expect((await call('/api/v3/pets/demo-pet/awaken', {})).status).toBe(500)
      expect(points()).toBe(1000)
      expect(db.prepare('SELECT count FROM player_fragments').get().count).toBe(100)
      expect(db.prepare("SELECT awakening_level FROM player_pets WHERE id='demo-pet'").get().awakening_level).toBe(0)
    } finally { db.exec('DROP TRIGGER reject_awaken') }
  })
  it('小数抽数和余额不足不改变保底或资产', async () => {
    expect((await call('/api/v3/gacha/draw', { count: 1.5 })).status).toBe(400)
    db.exec("UPDATE users SET game_points=2 WHERE id='demo-user'")
    expect((await call('/api/v2/gacha/draw', { kind: 'single' })).status).toBe(400)
    expect(points()).toBe(2)
    expect(db.prepare('SELECT COUNT(*) AS n FROM gacha_records').get().n).toBe(0)
    expect(db.prepare('SELECT COUNT(*) AS n FROM gacha_pity').get().n).toBe(0)
  })
  it('正式求签流水失败时扣款、宠物与保底整批回滚', async () => {
    db.exec("CREATE TRIGGER reject_draw BEFORE INSERT ON gacha_records BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
    try {
      expect((await call('/api/v2/gacha/draw', { kind: 'ten' })).status).toBe(500)
      expect(points()).toBe(1000)
      expect(db.prepare('SELECT COUNT(*) AS n FROM player_pets').get().n).toBe(1)
      expect(db.prepare('SELECT COUNT(*) AS n FROM player_fragments').get().n).toBe(0)
      expect(db.prepare('SELECT COUNT(*) AS n FROM gacha_pity').get().n).toBe(0)
    } finally { db.exec('DROP TRIGGER reject_draw') }
  })
})

it('roster preview, provisioning, number and class changes preserve the activated wallet and HUD', async () => {
  const rows = [{ studentNo: '0099', name: '示例新生', nameEn: 'New Demo', class: '六年级示例班' }]
  const preview = await call('/api/v3/roster/import', { rows, dryRun: true }, 'demo-teacher')
  expect(preview.data.rowPlans[0].action).toBe('create')
  expect(db.prepare("SELECT id FROM students WHERE student_no='0099'").get()).toBeUndefined()
  expect((await call('/api/v3/roster/import', { rows }, 'demo-teacher')).data.created).toBe(1)
  const student = db.prepare("SELECT id FROM students WHERE student_no='0099'").get()
  const userId=db.prepare("SELECT id FROM users WHERE username='0099'").pluck().get()
  expect(userId).toEqual(expect.any(String))
  // Economy needs an existing trainer profile; activation no longer provisions game profiles.
  db.prepare('INSERT OR IGNORE INTO trainers(user_id) VALUES (?)').run(userId)
  await enrollStudent('0099',userId,'InkRobin')
  expect(await call('/api/auth/me',undefined,userId)).toMatchObject({status:200,data:{user:{id:userId,grade:6,nickname:'InkRobin'}}})
  db.prepare('UPDATE users SET game_points=73 WHERE id=?').run(userId)
  expect((await call(`/api/v3/roster/students/${student.id}`, { studentNo: '0100' }, 'demo-teacher', 'PUT')).status).toBe(200)
  expect(await studentAuth('sign-in',{studentNo:'0099',proof:fixturePassword})).toMatchObject({status:401,data:{code:'INVALID_SIGN_IN'}})
  expect((await call('/api/v3/roster/bulk', { action: 'move', ids: [student.id], classId: 'c7' }, 'demo-teacher')).status).toBe(200)
  const again=await studentAuth('sign-in',{studentNo:'0100',proof:fixturePassword})
  expect(again).toMatchObject({status:200,data:{code:'SIGNED_IN',nickname:'InkRobin'}})
  studentSessions.set(userId,again.data.session)
  expect(await call('/api/auth/me',undefined,userId)).toMatchObject({status:200,data:{user:{id:userId,grade:7,gamePoints:73,nickname:'InkRobin'}}})
  const hud = await call('/api/v2/trainer/me', undefined, userId)
  expect(hud).toMatchObject({ status: 200, data: { trainer: { user_id: userId, game_points: 73, grade: 7, class_name: '七年级示例班' } } })
  const teacherView = await call('/api/classes/c7/students', undefined, 'demo-teacher')
  expect(teacherView.status).toBe(200)
  expect(teacherView.data.students.find(row => row.student_no === '0100')).toMatchObject({ game_points: 73, total_points: 0 })
})


it('候选整站闭环：登录、老师入账、扣费、称号、装扮及匿名榜单共用同一身份', async () => {
  expect(await call('/api/auth/me')).toMatchObject({status:200,data:{user:{id:'demo-user',grade:7,nickname:'InkFox'}}})
  const entry = {version:2,studentId:'s1',userId:'demo-user',eventId:crypto.randomUUID(),studentNo:'0001',amount:300,reason:'示例课堂'}
  const award = () => call('/api/v2/teacher/sync-points',{records:[entry],expectedTeacherId:'demo-teacher'},'demo-teacher')
  expect((await award()).status).toBe(200)
  expect((await award()).data.results[0].status).toBe('duplicate')
  expect((await call('/api/v2/wallet')).data.points).toBe(1300)
  expect((await call('/api/v2/gacha/draw',{kind:'single'}))).toMatchObject({status:200,data:{cost:3,newPoints:1297}})
  expect((await call('/api/v2/trainer/titles'))).toMatchObject({status:200,data:{lifetimePoints:300,realmKey:'jindan'}})
  expect((await call('/api/v2/trainer/update-title',{title:'照影'})).status).toBe(200)
  // This case exercises fitting an owned skin to an existing avatar.
  db.prepare("INSERT OR IGNORE INTO characters(id,user_id) VALUES('qa-avatar','demo-user')").run()
  const quote=(await call('/api/v3/character/shop')).data.skins.find(x=>x.id==='skin_school_m')
  expect(quote.price).toBe(36)
  expect((await call('/api/v3/character/buy-skin',{skinId:quote.id,expectedPrice:quote.price}))).toMatchObject({status:200,data:{cost:36,newPoints:1261}})
  expect((await call('/api/v3/character/equip-skin',{skinId:quote.id})).status).toBe(200)
  expect((await call('/api/v3/character/me'))).toMatchObject({status:200,data:{character:{currentSkin:{id:quote.id}}}})
  expect((await call('/api/v2/trainer/me'))).toMatchObject({status:200,data:{trainer:{title:'照影',game_points:1261,lifetime_points:300}}})
  expect((await call('/api/v3/rankings/points')).data.rankings).toEqual([{rank:1,value:1261,isMe:true,nickname:'InkFox'}])
  expect(db.prepare('SELECT COUNT(*) n FROM game_points_records WHERE category=?').get('teacher_sync').n).toBe(1)
})

it('legacy task claim refuses without changing wallet, XP, or existing claim history', async () => {
  const save = db.prepare("INSERT INTO quests(id,name,type,reward_points,reward_exp) VALUES (?,?,'daily',30,20)")
  const progress = db.prepare("INSERT INTO player_quests(user_id,quest_id,progress,completed,claimed,last_reset) VALUES ('demo-user',?,3,1,?,?)")
  const today = new Date().setHours(0, 0, 0, 0)
  const ids = ['qa-pending-quest', 'qa-claimed-quest']
  for (const [i, id] of ids.entries()) {
    save.run(id, id)
    progress.run(id, i, today)
  }
  try {
    const before = (await call('/api/v2/quests/daily')).data.progress.filter(row => ids.includes(row.quest_id))
    expect(before).toHaveLength(2)
    const xp = () => db.prepare("SELECT exp FROM trainers WHERE user_id='demo-user'").pluck().get()
    const wallet = points(), experience = xp()
    for (const id of [ids[0], ids[0], ids[1]]) {
      expect(await call('/api/v2/quests/' + id + '/claim', {})).toMatchObject({
        status: 403, data: { code: 'QUEST_REWARDS_PAUSED' },
      })
    }
    expect(points()).toBe(wallet)
    expect(xp()).toBe(experience)
    expect((await call('/api/v2/quests/daily')).data.progress.filter(row => ids.includes(row.quest_id))).toEqual(before)
  } finally {
    for (const id of ids) {
      db.prepare('DELETE FROM player_quests WHERE quest_id=?').run(id)
      db.prepare('DELETE FROM quests WHERE id=?').run(id)
    }
  }
})

it('legacy achievement claims cannot write wallet or history while rewards are paused', async () => {
  const save = db.prepare("INSERT INTO achievements(id,name,category,reward_points) VALUES (?,?,'battle',30)")
  const done = db.prepare("INSERT INTO player_achievements(user_id,achievement_id,completed_at) VALUES ('demo-user',?,?)")
  const ids = ['qa-ach-locked', 'qa-ach-pending', 'qa-ach-claimed']
  for (const [i, id] of ids.entries()) {
    save.run(id, id)
    done.run(id, i === 0 ? null : 1700000000000)
  }
  db.prepare("INSERT INTO game_points_records (id,user_id,amount,reason,category,created_at) VALUES ('qa-ach-ledger','demo-user',30,'existing synthetic entry','achievement',1700000000000)").run()
  try {
    const catalog = await call('/api/v2/achievements')
    const history = await call('/api/v2/achievements/my')
    expect(catalog.status).toBe(200)
    expect(history.data.achievements.filter(ach => ids.includes(ach.id))).toHaveLength(3)
    const changeCount = () => db.prepare('SELECT total_changes()').pluck().get()
    const changed = changeCount()
    for (const id of [...ids, ids[1]]) {
      expect(await call('/api/v2/achievements/' + id + '/claim', {})).toMatchObject({
        status: 403, data: { code: 'ACHIEVEMENT_REWARDS_PAUSED' },
      })
    }
    expect(await call('/api/v2/achievements')).toEqual(catalog)
    expect(await call('/api/v2/achievements/my')).toEqual(history)
    expect(points()).toBe(1000)
    expect(changeCount()).toBe(changed)
  } finally {
    db.prepare("DELETE FROM game_points_records WHERE id='qa-ach-ledger'").run()
    for (const id of ids) {
      db.prepare('DELETE FROM player_achievements WHERE achievement_id=?').run(id)
      db.prepare('DELETE FROM achievements WHERE id=?').run(id)
    }
  }
})

it('my creation preview is authenticated and never cacheable', async () => {
  const url = base + '/api/v3/custom-pets/my'
  expect((await fetch(url)).status).toBe(401)
  const response = await fetch(url, { headers: authorization('demo-user') })
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(await response.json()).toEqual({ pet: null })
})

it('old and v3 student creation writes are paused without disabling admin review', async () => {
  db.exec("CREATE TABLE IF NOT EXISTS custom_pet_images(id TEXT PRIMARY KEY,custom_pet_id TEXT,level INTEGER,image_path TEXT)")
  db.exec("INSERT INTO custom_pets(id,user_id,name,status,created_at) VALUES('qa-pending','demo-user','fixture','pending',1700000000000)")
  db.exec("INSERT INTO custom_pet_images VALUES('qa-image','qa-pending',1,'/fixture-image.png')")
  try {
    const owner = await call('/api/custom-pets')
    expect(owner.data.pets).toHaveLength(1)
    expect(owner.data.pets[0].images).toEqual({ 1: '/fixture-image.png' })
    expect((await call('/api/custom-pets', undefined, 'demo-teacher')).data.pets).toEqual([])
    const writes = () => db.prepare('SELECT total_changes()').pluck().get()
    const before = writes()
    for (const [method, path] of [
      ['POST', '/api/custom-pets'], ['POST', '/api/custom-pets/qa-pending/select'],
      ['DELETE', '/api/custom-pets/qa-pending'], ['POST', '/api/v3/custom-pets/submit'],
    ]) {
      expect(await call(path, {}, 'demo-user', method)).toMatchObject({
        status: 403, data: { code: 'CUSTOM_PET_WRITES_PAUSED' },
      })
    }
    expect(await call('/api/custom-pets')).toEqual(owner)
    const review = { petId: 'qa-pending', approved: true, note: 'synthetic' }
    expect((await call('/api/v3/admin/custom-pets/review', review)).status).toBe(403)
    expect(writes()).toBe(before)
    expect((await call('/api/v3/admin/custom-pets/pending', undefined, 'demo-teacher')).data.pets).toEqual([expect.objectContaining({ id: 'qa-pending' })])
    expect(await call('/api/v3/admin/custom-pets/review', review, 'demo-teacher')).toMatchObject({
      status: 200, data: { status: 'approved' },
    })
    expect(writes()).toBe(before + 1)
    expect((await call('/api/v3/custom-pets/my')).data.pet).toMatchObject({ id: 'qa-pending', status: 'approved' })
  } finally {
    db.exec("DELETE FROM custom_pet_images WHERE id='qa-image'; DELETE FROM custom_pets WHERE id='qa-pending'")
  }
})

it('adds the review timestamp to a legacy custom-pet table even after v3-005 was marked', async () => {
  expect(db.prepare('SELECT 1 FROM schema_migrations WHERE version=5').pluck().get()).toBe(1)
  expect(db.prepare('SELECT name FROM schema_migrations WHERE version=12').pluck().get()).toBe('custom_pet_review_timestamp')
  db.exec('ALTER TABLE custom_pets DROP COLUMN updated_at; DELETE FROM schema_migrations WHERE version=12;')
  db.exec("INSERT INTO custom_pets(id,user_id,name,created_at,status,review_note) VALUES('qa-legacy','demo-user','archive',1700000000000,'pending','original')")
  try {
    const { migrateV3 } = await import('./game/migrate-v3.js')
    migrateV3()
    const own = () => db.prepare("SELECT * FROM custom_pets WHERE id='qa-legacy'").get()
    expect(own()).toMatchObject({ name: 'archive', created_at: 1700000000000, status: 'pending', review_note: 'original', updated_at: null })
    const before = own()
    migrateV3()
    expect(own()).toEqual(before)
    expect(await call('/api/v3/admin/custom-pets/review', { petId: 'qa-legacy', approved: true, note: 'fixture' }, 'demo-teacher')).toMatchObject({status:200})
    expect(own()).toMatchObject({ created_at: 1700000000000, status: 'approved', review_note: 'fixture', updated_at: expect.any(Number) })
  } finally {
    db.exec("DELETE FROM custom_pets WHERE id='qa-legacy'")
  }
})

it('active event remains visible but its legacy reward request cannot change points or progress', async () => {
  const now = Date.now()
  db.prepare("INSERT INTO events(id,name,start_date,end_date,reward_json) VALUES('qa-event','fixture',?,?,?)")
    .run(now - 30000, now + 30000, '{"points":50}')
  db.exec("INSERT INTO player_event_progress(user_id,event_id,progress,completed,claimed) VALUES('demo-user','qa-event',1,1,0)")
  try {
    const r = await call('/api/v3/events/active')
    expect(r.data.events.some(e => e.id === 'qa-event')).toBe(true)
    const baseline = db.prepare('SELECT total_changes()').pluck().get()
    for (let i = 0; i < 2; i++) {
      expect(await call('/api/v3/events/qa-event/claim', {})).toMatchObject({
        status: 403, data: { code: 'EVENT_REWARDS_PAUSED' },
      })
    }
    expect(await call('/api/v3/events/active')).toEqual(r)
    expect(db.prepare('SELECT total_changes()').pluck().get()).toBe(baseline)
  } finally {
    db.exec("DELETE FROM player_event_progress WHERE event_id='qa-event'; DELETE FROM events WHERE id='qa-event'")
  }
})

it('returns the original item receipt on retry and charges a newly confirmed order', async () => {
  const body={itemId:'demo-item',quantity:1,orderId:randomUUID(),expectedPrice:4}
  const first=await call('/api/v2/shop/buy',body)
  expect(first.status).toBe(200)
  expect((await call('/api/v2/shop/buy',body)).data).toEqual({...first.data,replayed:true})
  const next=await call('/api/v2/shop/buy',{...body,orderId:randomUUID()})
  expect(next.status).toBe(200);expect(next.data.receiptId).not.toBe(first.data.receiptId)
  expect(points()).toBe(992)
  expect(db.prepare('SELECT COUNT(*) n FROM item_purchase_orders').get().n).toBe(2)
  expect(db.prepare("SELECT quantity FROM player_items WHERE item_id='demo-item'").get().quantity).toBe(2)
})
it('rejects a legacy buy call without an order without changing balance or inventory', async () => {
  const r=await call('/api/v2/shop/buy',{itemId:'demo-item',quantity:1})
  expect(r).toMatchObject({status:400,data:{code:'INVALID_ORDER'}})
  expect(points()).toBe(1000)
  expect(db.prepare('SELECT COUNT(*) n FROM item_purchase_orders').get().n).toBe(0)
  expect(db.prepare('SELECT COUNT(*) n FROM player_items').get().n).toBe(0)
  expect(db.prepare('SELECT COUNT(*) n FROM exchange_records').get().n).toBe(0)
})

it('retains a retired owned character skin privately and permits refitting without any currency write', async () => {
  db.exec(`
    INSERT INTO character_skins(id,name,theme,gender,image,price,is_active) VALUES
      ('retired-owned','Synthetic Retired','school','male','/fixture.webp',10,0),
      ('retired-other','Synthetic Other','school','male','/other.webp',10,0);
    UPDATE characters SET nickname='QA',gender='male',current_skin_id='retired-owned' WHERE user_id='demo-user';
    INSERT INTO player_character_skins(id,user_id,skin_id) VALUES
      ('qa-retired-owner','demo-user','retired-owned'),('qa-active-owner','demo-user','demo-character-skin'),
      ('qa-retired-other','demo-teacher','retired-other');
  `)
  const catalog = await call('/api/v3/character/shop')
  expect(catalog.data.ownedArchivedSkins).toEqual([{id:'retired-owned',name:'Synthetic Retired',theme:'school',gender:'male',image:'/fixture.webp'}])
  expect(catalog.data.skins.some(x=>x.id==='retired-owned')).toBe(false)
  const publicCatalog = await (await fetch(base + '/api/v3/character/skins')).json()
  expect(publicCatalog.skins.some(x=>x.id.startsWith('retired-'))).toBe(false)
  expect((await call('/api/v3/character/buy-skin',{skinId:'retired-owned',expectedPrice:10})).status).toBe(404)
  const equip = skinId => call('/api/v3/character/equip-skin',{skinId})
  expect((await equip('demo-character-skin')).status).toBe(200)
  expect((await equip('retired-owned')).status).toBe(200)
  expect((await call('/api/v3/character/shop')).data.equippedSkinId).toBe('retired-owned')
  expect(points()).toBe(1000)
  expect(db.prepare('SELECT COUNT(*) n FROM game_points_records').get().n).toBe(0)
  expect(db.prepare('SELECT COUNT(*) n FROM exchange_records').get().n).toBe(0)
})


it('keeps the signed pet wardrobe tied to an owned instance and its pet template', async () => {
  db.exec("UPDATE skins_template SET is_active=0 WHERE id='demo-skin'; INSERT INTO player_skins(id,user_id,skin_id) VALUES('owned-appearance','demo-user','demo-skin'); INSERT INTO player_pets(id,user_id,template_id,level,awakening_level) VALUES('second-pet','demo-user','pet_luwu',1,0)")
  const headers = authorization('demo-user')
  const otherBefore = db.prepare("SELECT * FROM player_pets WHERE id='second-pet'").get()
  const withoutAppearance = id => db.prepare('SELECT level,exp,awakening_level,form,power FROM player_pets WHERE id=?').get(id)
  const petBefore = withoutAppearance('demo-pet')
  const first = await fetch(base+'/api/v2/pets/demo-pet/skins',{headers})
  expect(first.status).toBe(200)
  expect(first.headers.get('cache-control')).toBe('private, no-store')
  expect(await first.json()).toEqual({equippedSkinId:null,skins:[{ownedSkinId:'owned-appearance',skinTemplateId:'demo-skin',name:db.prepare('SELECT name FROM skins_template WHERE id=?').pluck().get('demo-skin'),cssClass:'demo'}]})
  expect((await call('/api/v2/pets/second-pet/skins')).data).toEqual({equippedSkinId:null,skins:[]})
  expect((await call('/api/v2/pets/demo-pet/equip-skin',{skinId:'owned-appearance'})).status).toBe(200)
  expect((await call('/api/v2/pets/second-pet/equip-skin',{skinId:'owned-appearance'})).status).toBe(404)
  expect((await call('/api/v2/pets/demo-pet/skins')).data.equippedSkinId).toBe('owned-appearance')
  expect(db.prepare("SELECT * FROM player_pets WHERE id='second-pet'").get()).toEqual(otherBefore)
  expect(withoutAppearance('demo-pet')).toEqual(petBefore)
  expect(points()).toBe(1000)
  expect(db.prepare('SELECT COUNT(*) n FROM game_points_records').get().n).toBe(0)
})

it('shows the eight legacy item templates without a quote and only replays their settled old orders', async () => {
  const items = Array.from({length:8},(_,idx)=>'item_'+(idx+1))
  const insert=db.prepare('INSERT OR IGNORE INTO items_template(id,name,type,price) VALUES(?,?,?,?)')
  for(const id of items) insert.run(id,'Synthetic legacy '+id,'test',10)
  const orderId='11111111-1111-4111-8111-111111111111'
  const old={success:true,receiptId:'fixture-receipt',orderId,itemId:'item_1',quantity:1,cost:30,newPoints:1000,inventoryQuantity:1}
  db.prepare("INSERT INTO player_items(id,user_id,item_id,quantity,obtained_at) VALUES('fixture-item','demo-user','item_1',1,1)").run()
  db.prepare("INSERT INTO item_purchase_orders(user_id,order_id,item_id,quantity,receipt) VALUES('demo-user',?,'item_1',1,?)").run(orderId,JSON.stringify(old))
  db.prepare("INSERT INTO exchange_records(id,user_id,item_id,cost_points,result_json,created_at) VALUES('fixture-receipt','demo-user','item_1',30,'{}',1)").run()
  const snap=()=>[points(),db.prepare('SELECT * FROM player_items').all(),db.prepare('SELECT * FROM exchange_records').all(),db.prepare('SELECT * FROM item_purchase_orders').all()]
  const before=snap(), catalog=(await call('/api/v2/shop/catalog')).data
  expect(catalog.previewItems.map(x=>x.id)).toEqual(items)
  expect(catalog.previewItems.every(x=>!Object.hasOwn(x,'price'))).toBe(true)
  expect(catalog.items.some(x=>items.includes(x.id))).toBe(false)
  expect(catalog.items.some(x=>x.id==='demo-item')).toBe(true)
  for(const itemId of items){
    const result=await call('/api/v2/shop/buy',{itemId,orderId:'22222222-2222-4222-8222-222222222222',expectedPrice:30})
    expect(result).toMatchObject({status:409,data:{code:'ITEM_NOT_FOR_SALE'}})
  }
  expect(await call('/api/v2/shop/buy',{itemId:'item_1',orderId,expectedPrice:30})).toEqual({status:200,data:{...old,replayed:true}})
  expect(snap()).toEqual(before)
})
