import { createTeacherPointsRoute } from '../utils/teacherPoints.js'
import { lifetimePoints } from '../utils/realms.js'
import { trainerTitleState } from '../utils/titles.js'
// 墨境 v2.0 游戏 API 路由
import { Router } from 'express'
import { v4 as uuidv4 } from 'uuid'
import { db } from '../db.js'
import { authMiddleware, isLegacyStaffAccount, privateSchoolMiddleware, retiredStudentLogin } from '../middleware/auth.js'
import { generateToken } from '../utils/token.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { toPublicUser } from '../utils/studentLogin.js'

import { routePrice, readEconomy, debit } from '../utils/economy.js'
import { createGachaRoute } from '../utils/gachaRoute.js'

import { createAwakenRoute } from '../utils/awakenRoute.js'

import { createRankedAiMatchRoute, createRankedPracticeRosterCheck } from '../utils/rankedAiMatch.js'

const router = Router()
// DEV-only: fixed roster, never writes official scores, rewards or results.
if (process.env.NODE_ENV !== 'production' && process.env.PET_GARDEN_RANKED_PRACTICE === '1') {
  const practiceTeam = ['pet_qinglong','pet_zhuque','pet_yinyu']
  const practiceCatalog = [
    { id:'practice-bronze', tier:'bronze', score:1000, teams:practiceTeam, enabled:true },
    { id:'practice-silver', tier:'silver', score:1100, teams:practiceTeam, enabled:true },
    { id:'practice-gold', tier:'gold', score:1300, teams:practiceTeam, enabled:true }
  ]
  router.get('/battle/practice/match', authMiddleware, createRankedAiMatchRoute(db, practiceCatalog))
  if (process.env.NODE_ENV === 'development') {
    router.post('/battle/practice/roster/check',
      (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next() },
      authMiddleware, createRankedPracticeRosterCheck(db))
  }
}
const officialGacha = createGachaRoute(db)

// 钱包属于登录身份，不依赖学生训练师档案；管理员预览也不能拿演示余额消费。
router.get('/wallet', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT grade,game_points FROM users WHERE id=?').get(req.userId)
  if (!user) return res.status(401).json({ error: '登录身份不存在' })
  const shards = db.prepare('SELECT COALESCE(SUM(count),0) AS total FROM player_fragments WHERE user_id=?').get(req.userId).total
  const economy = readEconomy(db)
  res.json({ points: user.game_points, shards, prices: {
    single: routePrice(db, economy.gacha.single, user.grade),
    ten: routePrice(db, economy.gacha.ten, user.grade),
  } })
})

// 本地演出不是权威战斗：明确拒绝结果记账，不能把客户端自报胜负计入战绩或奖励。
router.post('/battle/pve/result', authMiddleware, (_req, res) => {
  res.status(501).json({ success: false, code: 'AUTHORITATIVE_BATTLE_REQUIRED',
    error: '本地斗法暂不计入正式战绩，需接入服务端权威结算' })
})

// ========== 认证接口 ==========

// Retired together with the /api/auth student alias.
router.post('/auth/student/login', retiredStudentLogin)

// 管理员登录（账号+密码）
router.post('/auth/admin/login', (req, res) => {
  const { username, password } = req.body
  if (!username || !password) {
    return res.status(400).json({ error: '缺少账号或密码' })
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ? AND role = ?').get(username, 'admin')
  if (!isLegacyStaffAccount(user) || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' })
  }

  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(Date.now(), user.id)

  const token = generateToken(user.id)
  res.json({
    success: true,
    token,
    user: {
      id: user.id,
      username: user.username,
      realName: user.real_name,
      role: user.role
    }
  })
})

// 获取当前用户信息
router.get('/auth/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId)
  if (!user) {
    return res.status(404).json({ error: '用户不存在' })
  }
  if (req.app?.locals?.studentCutover && user.role === 'student') {
    const profile = req.app.locals.studentCutover.publicName(user.id)
    if (!profile) return res.status(401).json({ code: 'STUDENT_SIGN_IN_REQUIRED' })
    res.set('Cache-Control', 'private, no-store')
    return res.json({ user: { id: user.id, role: 'student', nickname: profile.nickname,
      grade: user.grade ?? null, gamePoints: user.game_points ?? 0 } })
  }
  res.json({ user: toPublicUser(db, user) })
})

// ========== 训练师接口 ==========

// 获取我的训练师信息
// 顶栏要的班级、今日功名、今日斗法、灵纹都不在 trainers 里，这里一次性算好带上，
// 免得前端再发四个请求或干脆写死假数据。派生字段一律用子查询，避免 JOIN 把行数乘开。
router.get('/trainer/me', authMiddleware, (req, res) => {
  const todayStart = new Date().setHours(0, 0, 0, 0)
  const trainer = db.prepare(`
    SELECT t.*, u.role, u.username, u.real_name, u.name_en, u.grade, u.game_points,
      (SELECT nickname FROM characters WHERE user_id = t.user_id LIMIT 1) AS character_nickname,
      (SELECT name FROM classes WHERE id = u.class_id_ref) AS class_name,
      (SELECT gender FROM students WHERE student_no = u.username LIMIT 1) AS roster_gender,
      COALESCE((SELECT SUM(amount) FROM game_points_records r
                WHERE r.user_id = t.user_id AND r.created_at >= ?), 0) AS today_points,
      (SELECT COUNT(*) FROM battle_records b
        WHERE (b.player_a_id = t.user_id OR b.player_b_id = t.user_id) AND b.created_at >= ?) AS today_battles,
      COALESCE((SELECT SUM(count) FROM player_fragments f WHERE f.user_id = t.user_id), 0) AS fragment_total
    FROM trainers t
    JOIN users u ON t.user_id = u.id
    WHERE t.user_id = ?
  `).get(todayStart, todayStart, req.userId)

  if (!trainer) {
    return res.status(404).json({ error: '训练师信息不存在' })
  }

  const cutover = req.app?.locals?.studentCutover
  if (cutover && trainer.role === 'student') {
    const profile = cutover.publicName(req.userId)
    if (!profile) return res.status(401).json({ code: 'STUDENT_SIGN_IN_REQUIRED' })
    const { user_id, grade, class_name, title, level, game_points, today_points,
      today_battles, fragment_total } = trainer
    const gender = (trainer.roster_gender ? trainer.roster_gender === '\u7537' : trainer.gender === 'male')
      ? 'male' : 'female'
    res.set('Cache-Control', 'private, no-store')
    return res.json({ trainer: { user_id, character_nickname: profile.nickname, grade, class_name, title,
      level, game_points, today_points, today_battles, fragment_total, gender,
      lifetime_points: lifetimePoints(db, req.userId) } })
  }
  const { role: _role, ...legacyTrainer } = trainer
  res.json({ trainer: { ...legacyTrainer, lifetime_points: lifetimePoints(db, req.userId) } })
})

// 训练师升级
router.post('/trainer/level-up', authMiddleware, (req, res) => {
  const trainer = db.prepare('SELECT * FROM trainers WHERE user_id = ?').get(req.userId)
  if (!trainer) {
    return res.status(404).json({ error: '训练师信息不存在' })
  }

  const requiredExp = trainer.level * 100
  if (trainer.exp < requiredExp) {
    return res.status(400).json({ error: '经验不足', required: requiredExp, current: trainer.exp })
  }

  const newLevel = trainer.level + 1
  const newExp = trainer.exp - requiredExp
  db.prepare('UPDATE trainers SET level = ?, exp = ? WHERE user_id = ?').run(newLevel, newExp, req.userId)

  res.json({ success: true, level: newLevel, exp: newExp })
})

// 更新训练师称号
router.post('/trainer/update-title', authMiddleware, (req, res) => {
  const title = req.body?.title
  if (typeof title !== 'string') {
    return res.status(400).json({ error: '称号必须是字符串，空串表示取消佩戴' })
  }
  const state = trainerTitleState(db, req.userId)
  if (!state) return res.status(404).json({ error: '训练师信息不存在' })
  if (title !== '' && !state.unlocked.includes(title)) {
    return res.status(403).json({ error: '该称号尚未解锁，不能佩戴' })
  }
  db.prepare('UPDATE trainers SET title = ? WHERE user_id = ?').run(title, req.userId)
  res.json({ success: true, title })
})

router.get('/trainer/titles', authMiddleware, (req, res) => {
  const state = trainerTitleState(db, req.userId)
  if (!state) return res.status(404).json({ error: '训练师信息不存在' })
  res.json(state)
})

// ========== 宠物接口 ==========

// 获取宠物模板列表
router.get('/pets/templates', (req, res) => {
  const pets = db.prepare('SELECT * FROM pets_template WHERE is_active = 1 ORDER BY sort_order').all()
  res.json({ pets })
})

// 获取我的宠物列表
router.get('/pets/my', authMiddleware, (req, res) => {
  const pets = db.prepare(`
    SELECT pp.*, pt.name as template_name, pt.element, pt.role, pt.description, pt.skills_json, pt.image_prefix
    FROM player_pets pp
    JOIN pets_template pt ON pp.template_id = pt.id
    WHERE pp.user_id = ?
    ORDER BY pp.obtained_at DESC
  `).all(req.userId)

  res.json({ pets })
})

// 选择/获得宠物（通过积分兑换或抽卡）
router.post('/pets/obtain', authMiddleware, (req, res) => {
  const { templateId } = req.body
  if (!templateId) {
    return res.status(400).json({ error: '缺少宠物模板ID' })
  }

  const template = db.prepare('SELECT * FROM pets_template WHERE id = ? AND is_active = 1').get(templateId)
  if (!template) {
    return res.status(404).json({ error: '宠物模板不存在' })
  }

  // 检查是否已拥有
  const existing = db.prepare('SELECT id FROM player_pets WHERE user_id = ? AND template_id = ?').get(req.userId, templateId)
  if (existing) {
    return res.status(400).json({ error: '已拥有该宠物' })
  }

  // 检查宠物数量上限（6只）
  const count = db.prepare('SELECT COUNT(*) as cnt FROM player_pets WHERE user_id = ?').get(req.userId)
  if (count.cnt >= 6) {
    return res.status(400).json({ error: '宠物栏已满（最多6只）' })
  }

  const petId = uuidv4()
  const now = Date.now()
  const defaultSkills = JSON.parse(template.skills_json || '[]').slice(0, 1).map(s => s.id)

  db.prepare(`
    INSERT INTO player_pets (id, user_id, template_id, level, exp, equipped_skills, obtained_at)
    VALUES (?, ?, ?, 1, 0, ?, ?)
  `).run(petId, req.userId, templateId, JSON.stringify(defaultSkills), now)

  res.json({
    success: true,
    pet: {
      id: petId,
      templateId,
      name: template.name,
      element: template.element,
      level: 1
    }
  })
})

// 宠物觉醒
router.post('/pets/:petId/awaken', authMiddleware, createAwakenRoute(db))

// Owned pet appearances; IDs are player_skins.id, not template or character IDs.
function ownedPetForWardrobe(req) {
  return db.prepare('SELECT id, template_id, equipped_skin_id FROM player_pets WHERE id = ? AND user_id = ?')
    .get(req.params.petId, req.userId)
}

router.get('/pets/:petId/skins', privateSchoolMiddleware, (req, res) => {
  res.set('Cache-Control', 'private, no-store')
  const pet = ownedPetForWardrobe(req)
  if (!pet) return res.status(404).json({ error: '宠物不存在' })
  const skins = db.prepare(`
    SELECT ps.id AS ownedSkinId, st.id AS skinTemplateId, st.name, st.css_class AS cssClass
      FROM player_skins ps JOIN skins_template st ON st.id = ps.skin_id
     WHERE ps.user_id = ? AND st.pet_template_id = ?
     ORDER BY st.name, ps.id`).all(req.userId, pet.template_id)
  res.json({ equippedSkinId: pet.equipped_skin_id || null, skins })
})

router.post('/pets/:petId/equip-skin', privateSchoolMiddleware, (req, res) => {
  const { skinId } = req.body || {}
  if (typeof skinId !== 'string' || !skinId.trim()) return res.status(400).json({ error: '皮肤标识无效' })
  const result = db.prepare(`
    UPDATE player_pets AS p SET equipped_skin_id = ?
     WHERE p.id = ? AND p.user_id = ? AND EXISTS (
       SELECT 1 FROM player_skins ps JOIN skins_template st ON st.id = ps.skin_id
        WHERE ps.id = ? AND ps.user_id = p.user_id AND st.pet_template_id = p.template_id
     )`).run(skinId, req.params.petId, req.userId, skinId)
  if (!result.changes) return res.status(404).json({ error: '宠物或适用的已拥有外观不存在' })
  res.json({ success: true })
})

// 获取宠物技能
router.get('/pets/:petId/skills', authMiddleware, (req, res) => {
  const pet = db.prepare('SELECT * FROM player_pets WHERE id = ? AND user_id = ?').get(req.params.petId, req.userId)
  if (!pet) {
    return res.status(404).json({ error: '宠物不存在' })
  }

  const template = db.prepare('SELECT skills_json FROM pets_template WHERE id = ?').get(pet.template_id)
  const allSkills = JSON.parse(template.skills_json || '[]')
  const learnedSkillIds = db.prepare('SELECT skill_id FROM pet_skills WHERE pet_id = ?').all(pet.id).map(s => s.skill_id)

  res.json({
    skills: allSkills.map((s, i) => ({
      ...s,
      learned: learnedSkillIds.includes(s.id),
      unlockLevel: i + 1
    }))
  })
})

// 学习技能
router.post('/pets/:petId/learn-skill', authMiddleware, (req, res) => {
  const { skillId } = req.body
  const pet = db.prepare('SELECT * FROM player_pets WHERE id = ? AND user_id = ?').get(req.params.petId, req.userId)
  if (!pet) {
    return res.status(404).json({ error: '宠物不存在' })
  }

  const existing = db.prepare('SELECT id FROM pet_skills WHERE pet_id = ? AND skill_id = ?').get(pet.id, skillId)
  if (existing) {
    return res.status(400).json({ error: '已学习该技能' })
  }

  db.prepare('INSERT INTO pet_skills (id, pet_id, skill_id, learned_at) VALUES (?, ?, ?, ?)')
    .run(uuidv4(), pet.id, skillId, Date.now())

  res.json({ success: true })
})

// 宠物图鉴
router.get('/pets/collection', authMiddleware, (req, res) => {
  const collection = db.prepare(`
    SELECT pt.*, COUNT(pp.id) as owned
    FROM pets_template pt
    LEFT JOIN player_pets pp ON pt.id = pp.template_id AND pp.user_id = ?
    WHERE pt.is_active = 1
    GROUP BY pt.id
    ORDER BY pt.sort_order
  `).all(req.userId)

  res.json({ collection })
})

// ========== 战斗接口 ==========

// 开始PVE战斗
router.post('/battle/pve/start', authMiddleware, (req, res) => {
  const { teamPetIds } = req.body
  if (!teamPetIds || !Array.isArray(teamPetIds) || teamPetIds.length === 0) {
    return res.status(400).json({ error: '请选择出战宠物' })
  }

  // 验证宠物属于该玩家
  const pets = []
  for (const petId of teamPetIds) {
    const pet = db.prepare('SELECT * FROM player_pets WHERE id = ? AND user_id = ?').get(petId, req.userId)
    if (!pet) {
      return res.status(404).json({ error: `宠物 ${petId} 不存在或不属于你` })
    }
    pets.push(pet)
  }

  // TODO: 调用战斗引擎创建战斗
  const battleId = uuidv4()
  res.json({
    battleId,
    message: '战斗开始（战斗引擎待集成）',
    team: pets.map(p => ({ id: p.id, name: p.template_id, level: p.level }))
  })
})

// 开始PVP匹配
router.post('/battle/pvp/match', authMiddleware, (req, res) => {
  const season = db.prepare('SELECT * FROM seasons WHERE is_active = 1').get()
  if (!season) {
    return res.status(400).json({ error: '当前无活跃赛季' })
  }

  const playerRank = db.prepare('SELECT * FROM pvp_rankings WHERE user_id = ? AND season_id = ?').get(req.userId, season.id)
  if (!playerRank) {
    return res.status(400).json({ error: '未参加本赛季PVP' })
  }

  // 查找匹配对手（±200分）
  const candidates = db.prepare(`
    SELECT * FROM pvp_rankings
    WHERE season_id = ? AND user_id != ?
    AND ABS(points - ?) <= 200
    ORDER BY RANDOM()
    LIMIT 1
  `).all(season.id, req.userId, playerRank.points)

  if (candidates.length === 0) {
    return res.status(404).json({ error: '未找到匹配对手' })
  }

  const opponent = candidates[0]
  res.json({
    opponent: {
      userId: opponent.user_id,
      points: opponent.points,
      tier: opponent.tier
    }
  })
})

// 班级战信息
router.get('/battle/class/info', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT class_id_ref FROM users WHERE id = ?').get(req.userId)
  if (!user || !user.class_id_ref) {
    return res.status(400).json({ error: '未绑定班级' })
  }

  const battle = db.prepare(`
    SELECT * FROM class_battles
    WHERE (class_a_id = ? OR class_b_id = ?) AND status = 'active'
    ORDER BY start_date DESC
    LIMIT 1
  `).get(user.class_id_ref, user.class_id_ref)

  if (!battle) {
    return res.json({ active: false })
  }

  const myRecords = db.prepare(`
    SELECT COUNT(*) as total, SUM(CASE WHEN result = 'win' THEN 1 ELSE 0 END) as wins
    FROM class_battle_records WHERE battle_id = ? AND user_id = ?
  `).get(battle.id, req.userId)

  res.json({
    active: true,
    battle: {
      id: battle.id,
      classA: battle.class_a_id,
      classB: battle.class_b_id,
      scoreA: battle.class_a_score,
      scoreB: battle.class_b_score,
      endDate: battle.end_date,
      myWins: myRecords.wins || 0,
      myTotal: myRecords.total || 0
    }
  })
})

// ========== 商城接口 ==========

// 获取道具列表
router.get('/shop/items', (req, res) => {
  const items = db.prepare('SELECT * FROM items_template WHERE is_active = 1 ORDER BY sort_order').all()
  res.json({ items })
})

// 购买道具
db.exec(`CREATE TABLE IF NOT EXISTS item_purchase_orders (
  user_id TEXT NOT NULL, order_id TEXT NOT NULL, item_id TEXT NOT NULL,
  quantity INTEGER NOT NULL, receipt TEXT NOT NULL,
  PRIMARY KEY (user_id, order_id)
)`)

const nonConsumableLegacyItemIds = new Set(['item_1','item_2','item_3','item_4','item_5','item_6','item_7','item_8'])

router.get('/shop/catalog', authMiddleware, (req, res) => {
  const user = db.prepare("SELECT game_points, grade, role, is_guest FROM users WHERE id=?").get(req.userId)
  if (!user || user.role !== 'student' || user.is_guest) return res.sendStatus(403)
  const catalogue = db.prepare('SELECT id,name,price FROM items_template WHERE is_active=1 ORDER BY id').all()
  const items = catalogue.filter(item => !nonConsumableLegacyItemIds.has(item.id))
    .map(item => ({...item, price: routePrice(db, item.price, user.grade)}))
  const previewItems = catalogue.filter(item => nonConsumableLegacyItemIds.has(item.id)).map(({id,name}) => ({id,name}))
  res.set('Cache-Control','private, no-store').json({items, previewItems, balance:user.game_points, accountId:req.userId})
})

router.post('/shop/buy', authMiddleware, (req, res) => {
  const { itemId, quantity = 1, orderId, expectedPrice } = req.body || {}
  if (typeof itemId !== 'string' || !itemId || !Number.isSafeInteger(quantity) || quantity < 1 ||
      typeof orderId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(orderId) ||
      !Number.isSafeInteger(expectedPrice) || expectedPrice < 0) {
    return res.status(400).json({ code:'INVALID_ORDER' })
  }
  const purchase = db.transaction(() => {
    const user = db.prepare('SELECT game_points, grade, role, is_guest FROM users WHERE id=?').get(req.userId)
    if (!user || user.role !== 'student' || user.is_guest) return [403,{code:'NOT_ALLOWED'}]
    const key = orderId.toLowerCase()
    const existingOrder = db.prepare('SELECT item_id,quantity,receipt FROM item_purchase_orders WHERE user_id=? AND order_id=?').get(req.userId,key)
    if (existingOrder) {
      if (existingOrder.item_id !== itemId || existingOrder.quantity !== quantity) return [409,{code:'ORDER_MISMATCH'}]
      return [200,{...JSON.parse(existingOrder.receipt),replayed:true}]
    }
    if (nonConsumableLegacyItemIds.has(itemId)) return [409,{code:'ITEM_NOT_FOR_SALE'}]
    const item = db.prepare('SELECT price FROM items_template WHERE id=? AND is_active=1').get(itemId)
    if (!item) return [404,{code:'ITEM_UNAVAILABLE'}]
    const price = routePrice(db,item.price,user.grade)
    const cost = price * quantity
    if (price !== expectedPrice) return [409,{code:'PRICE_CHANGED',price}]
    if (!Number.isSafeInteger(cost) || cost < 0) return [400,{code:'INVALID_ORDER'}]
    if (user.game_points < cost) return [400,{code:'INSUFFICIENT_POINTS',required:cost,current:user.game_points}]
    debit(db,req.userId,cost)
    const owned = db.prepare('SELECT id,quantity FROM player_items WHERE user_id=? AND item_id=?').get(req.userId,itemId)
    const inventoryQuantity = (owned?.quantity ?? 0) + quantity
    if (!Number.isSafeInteger(inventoryQuantity)) throw new Error('Inventory quantity overflow')
    if (owned) db.prepare('UPDATE player_items SET quantity=? WHERE id=?').run(inventoryQuantity,owned.id)
    else db.prepare('INSERT INTO player_items(id,user_id,item_id,quantity,obtained_at) VALUES (?,?,?,?,?)')
      .run(uuidv4(),req.userId,itemId,quantity,Date.now())
    const receiptId = uuidv4()
    const receipt = {success:true,receiptId,orderId:key,itemId,quantity,cost,newPoints:user.game_points-cost,inventoryQuantity}
    db.prepare('INSERT INTO exchange_records(id,user_id,item_id,cost_points,result_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(receiptId,req.userId,itemId,cost,JSON.stringify({quantity,orderId:key}),Date.now())
    db.prepare('INSERT INTO item_purchase_orders(user_id,order_id,item_id,quantity,receipt) VALUES (?,?,?,?,?)')
      .run(req.userId,key,itemId,quantity,JSON.stringify(receipt))
    return [200,receipt]
  })
  const [status,body] = purchase.immediate()
  res.set('Cache-Control','private, no-store').status(status).json(body)
})

router.get('/shop/skins', (req, res) => {
  const skins = db.prepare('SELECT * FROM skins_template WHERE is_active = 1').all()
  res.json({ skins })
})

// 购买皮肤
router.post('/shop/skins/buy', authMiddleware, (req, res) => {
  const { skinId } = req.body
  const skin = db.prepare('SELECT * FROM skins_template WHERE id = ? AND is_active = 1').get(skinId)
  if (!skin) {
    return res.status(404).json({ error: '皮肤不存在' })
  }

  const user = db.prepare('SELECT game_points, grade FROM users WHERE id = ?').get(req.userId)
  if (!user) return res.status(401).json({ error: '登录身份不存在' })
  const price = routePrice(db, skin.price, user.grade)

  if (user.game_points < price) {
    return res.status(400).json({ error: '积分不足', required: price, current: user.game_points })
  }

  // 检查是否已拥有
  const existing = db.prepare('SELECT id FROM player_skins WHERE user_id = ? AND skin_id = ?').get(req.userId, skinId)
  if (existing) {
    return res.status(400).json({ error: '已拥有该皮肤' })
  }

  db.transaction(() => {
    debit(db, req.userId, price)
    db.prepare('INSERT INTO player_skins (id, user_id, skin_id, obtained_at) VALUES (?, ?, ?, ?)')
      .run(uuidv4(), req.userId, skinId, Date.now())

  })()
  res.json({ success: true, newPoints: user.game_points - price, cost: price })
})

// ========== 抽卡接口 ==========

// 抽卡
router.post('/gacha/draw', authMiddleware, (req, res) => {
  if (req.body.kind !== undefined) return officialGacha(req, res)
  const { eggType, count = 1 } = req.body
  if (!['normal', 'rare', 'legendary'].includes(eggType)) {
    return res.status(400).json({ error: '无效的蛋类型' })
  }
  if (!Number.isInteger(count) || count < 1 || count > 10) {
    return res.status(400).json({ error: '抽卡数量1-10' })
  }

  const prices = readEconomy(db).legacyGacha
  const user = db.prepare('SELECT game_points, grade FROM users WHERE id = ?').get(req.userId)
  if (!user) return res.status(401).json({ error: '登录身份不存在' })
  const price = routePrice(db, prices[eggType], user.grade)
  const totalCost = price * count

  if (user.game_points < totalCost) {
    return res.status(400).json({ error: '积分不足', required: totalCost, current: user.game_points })
  }

  const result = db.transaction(() => {
    // 获取保底计数
    let pity = db.prepare('SELECT count FROM gacha_pity WHERE user_id = ? AND egg_type = ?').get(req.userId, eggType)
    let pityCount = pity ? pity.count : 0

    const results = []
    for (let i = 0; i < count; i++) {
      pityCount++

      // 保底检查
      let minRarity = 1
      if (pityCount >= 100) minRarity = 6
      else if (pityCount >= 50) minRarity = 5
      else if (pityCount >= 10) minRarity = 4

      // 概率抽卡
      const roll = Math.random()
      let rarity = 1

      if (eggType === 'normal') {
        if (roll < 0.1) rarity = 3
        else if (roll < 0.4) rarity = 2
        else rarity = 1
      } else if (eggType === 'rare') {
        if (roll < 0.2) rarity = 5
        else if (roll < 0.6) rarity = 4
        else rarity = 3
      } else {
        if (roll < 0.7) rarity = 6
        else rarity = 5
      }

      rarity = Math.max(rarity, minRarity)

      // 根据稀有度选择宠物
      const pets = db.prepare('SELECT * FROM pets_template WHERE rarity = ? AND is_active = 1 ORDER BY RANDOM() LIMIT 1').get(rarity)
      const petTemplate = pets || db.prepare('SELECT * FROM pets_template WHERE is_active = 1 ORDER BY RANDOM() LIMIT 1').get()

      if (petTemplate) {
        // 检查是否已拥有
        const existing = db.prepare('SELECT id FROM player_pets WHERE user_id = ? AND template_id = ?').get(req.userId, petTemplate.id)
        if (!existing) {
          const petId = uuidv4()
          const defaultSkills = JSON.parse(petTemplate.skills_json || '[]').slice(0, 1).map(s => s.id)
          db.prepare(`
            INSERT INTO player_pets (id, user_id, template_id, level, exp, equipped_skills, obtained_at)
            VALUES (?, ?, ?, 1, 0, ?, ?)
          `).run(petId, req.userId, petTemplate.id, JSON.stringify(defaultSkills), Date.now())
        }
      }

      results.push({
        petTemplateId: petTemplate?.id,
        rarity,
        isNew: !db.prepare('SELECT id FROM player_pets WHERE user_id = ? AND template_id = ?').get(req.userId, petTemplate?.id)
      })

      // 记录抽卡
      db.prepare('INSERT INTO gacha_records (id, user_id, egg_type, pet_template_id, rarity, pity_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(uuidv4(), req.userId, eggType, petTemplate?.id, rarity, pityCount, Date.now())
    }

    // 更新保底计数
    db.prepare('INSERT OR REPLACE INTO gacha_pity (user_id, egg_type, count) VALUES (?, ?, ?)')
      .run(req.userId, eggType, pityCount)

    // 扣除积分
    debit(db, req.userId, totalCost)

    return { results, newPoints: user.game_points - totalCost, pityCount, cost: totalCost }
  })()
  res.json(result)
})

// 抽卡记录
router.get('/gacha/records', authMiddleware, (req, res) => {
  const records = db.prepare(`
    SELECT gr.*, pt.name as pet_name
    FROM gacha_records gr
    LEFT JOIN pets_template pt ON gr.pet_template_id = pt.id
    WHERE gr.user_id = ?
    ORDER BY gr.created_at DESC
    LIMIT 100
  `).all(req.userId)

  res.json({ records })
})

// 概率公示
router.get('/gacha/rates', (req, res) => {
  res.json({
    normal: { 1: 0.6, 2: 0.3, 3: 0.1 },
    rare: { 3: 0.4, 4: 0.4, 5: 0.2 },
    legendary: { 5: 0.3, 6: 0.7 },
    pity: { guaranteed4Star: 10, guaranteed5Star: 50, guaranteed6Star: 100 }
  })
})

// ========== 任务接口 ==========

// 获取每日任务
router.get('/quests/daily', authMiddleware, (req, res) => {
  const today = new Date().setHours(0, 0, 0, 0)
  const quests = db.prepare(`SELECT * FROM quests WHERE type = 'daily' AND is_active = 1 ORDER BY sort_order`).all()
  const progress = db.prepare(`
    SELECT quest_id, progress, completed, claimed
    FROM player_quests WHERE user_id = ? AND last_reset = ?
  `).all(req.userId, today)

  res.json({ quests, progress })
})

// 获取每周任务
router.get('/quests/weekly', authMiddleware, (req, res) => {
  const now = new Date()
  const weekStart = new Date(now.setDate(now.getDate() - now.getDay())).setHours(0, 0, 0, 0)
  const quests = db.prepare(`SELECT * FROM quests WHERE type = 'weekly' AND is_active = 1 ORDER BY sort_order`).all()
  const progress = db.prepare(`
    SELECT quest_id, progress, completed, claimed
    FROM player_quests WHERE user_id = ? AND last_reset = ?
  `).all(req.userId, weekStart)

  res.json({ quests, progress })
})

// 领取任务奖励
router.post('/quests/:questId/claim', authMiddleware, (_req, res) => {
  // Show historical progress without running the old non-atomic reward path.
  res.set('Cache-Control', 'no-store')
  res.status(403).json({ code: 'QUEST_REWARDS_PAUSED', error: '任务奖励暂未开放，原进度和领取记录保留' })
})

// ========== 成就接口 ==========

// 成就列表
router.get('/achievements', (req, res) => {
  const achievements = db.prepare('SELECT * FROM achievements WHERE is_active = 1 ORDER BY sort_order').all()
  res.json({ achievements })
})

// 我的成就
router.get('/achievements/my', authMiddleware, (req, res) => {
  const achievements = db.prepare(`
    SELECT a.*, pa.completed_at
    FROM achievements a
    LEFT JOIN player_achievements pa ON a.id = pa.achievement_id AND pa.user_id = ?
    WHERE a.is_active = 1
    ORDER BY a.sort_order
  `).all(req.userId)

  res.json({ achievements })
})

// 领取成就奖励
router.post('/achievements/:id/claim', authMiddleware, (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.status(403).json({ code: 'ACHIEVEMENT_REWARDS_PAUSED', error: '成就奖励暂未开放，原完成记录保留' })
})

// ========== 排行榜接口：旧路径兼容，认证且匿名 ==========
function legacyRankingViewer(req, res) {
  const viewer = db.prepare("SELECT grade,class_id_ref FROM users WHERE id = ? AND role = 'student' AND COALESCE(is_guest,0) = 0").get(req.userId)
  if (!viewer || ![6,7].includes(viewer.grade)) {
    res.status(403).json({ error: '仅有年级的学生账号可查看排行榜' })
    return null
  }
  const rawGrade = req.query.grade
  if (rawGrade !== undefined && (typeof rawGrade !== 'string' || !['6','7'].includes(rawGrade))) {
    res.status(400).json({ error: '年级仅支持6或7' })
    return null
  }
  if (rawGrade !== undefined && Number(rawGrade) !== viewer.grade) {
    res.status(403).json({ error: '只能查看本人年级榜' })
    return null
  }
  res.set('Cache-Control', 'private, no-store')
  return viewer
}

router.get('/ranking/points', authMiddleware, (req, res) => {
  const viewer = legacyRankingViewer(req, res)
  if (!viewer) return
  const rankings = db.prepare(`
    SELECT id, game_points, RANK() OVER (ORDER BY game_points DESC) AS rank
    FROM users WHERE role = 'student' AND COALESCE(is_guest,0) = 0 AND grade = ?
    ORDER BY game_points DESC,id LIMIT 100
  `).all(viewer.grade).map(({id,game_points,rank}) => ({ game_points, points: game_points, rank, is_me: id === req.userId }))
  res.json({ rankings })
})

router.get('/ranking/pvp', authMiddleware, (req, res) => {
  const viewer = legacyRankingViewer(req, res)
  if (!viewer) return
  const season = db.prepare('SELECT id,name FROM seasons WHERE is_active = 1').get()
  if (!season) return res.json({ rankings: [] })
  const rankings = db.prepare(`
    SELECT u.id, pr.points, pr.tier, pr.wins, pr.losses,
           RANK() OVER (ORDER BY pr.points DESC) AS rank
    FROM pvp_rankings pr JOIN users u ON pr.user_id = u.id
    WHERE pr.season_id = ? AND u.role = 'student' AND COALESCE(u.is_guest,0) = 0 AND u.grade = ?
    ORDER BY pr.points DESC,u.id LIMIT 100
  `).all(season.id,viewer.grade).map(({id,points,tier,wins,losses,rank}) => ({ points,tier,wins,losses,rank,is_me: id === req.userId }))
  res.json({ rankings, season: season.name })
})

router.get('/ranking/class', authMiddleware, (req, res) => {
  const viewer = legacyRankingViewer(req, res)
  if (!viewer) return
  const rankings = db.prepare(`
    SELECT id, total_points, RANK() OVER (ORDER BY total_points DESC) AS rank
    FROM (
      SELECT c.id, SUM(u.game_points) AS total_points
      FROM classes c JOIN users u ON c.id = u.class_id_ref
      WHERE u.role = 'student' AND COALESCE(u.is_guest,0) = 0 AND u.grade = ?
      GROUP BY c.id
    ) ORDER BY total_points DESC,id LIMIT 100
  `).all(viewer.grade).map(({id,total_points,rank}) => ({ total_points,rank,is_me: id === viewer.class_id_ref }))
  res.json({ rankings })
})

// ========== 教师端接口 ==========

// 同步学生积分（教师端调用）
router.post('/teacher/sync-points', authMiddleware, createTeacherPointsRoute(db))

router.get('/teacher/sync-points/capabilities', authMiddleware, (req,res) => {
  if (db.prepare('SELECT role FROM users WHERE id=?').get(req.userId)?.role !== 'admin') return res.status(403).json({error:'权限不足'})
  res.json({contractVersion:'teacher-points.v2',stableIdentity:true,idempotent:true,atomicBatch:true,paused:process.env.TEACHER_POINTS_PAUSED==='1'})
})

// 获取学生列表
router.get('/teacher/students', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const students = db.prepare(`
    SELECT id, username, real_name, grade, class_id_ref, game_points
    FROM users WHERE role = 'student'
    ORDER BY class_id_ref, username
  `).all()

  res.json({ students })
})

// 开启班级战
router.post('/teacher/class-battle/start', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const { classAId, classBId, duration = 5 } = req.body
  if (!classAId || !classBId) {
    return res.status(400).json({ error: '缺少班级ID' })
  }

  const battleId = uuidv4()
  const now = Date.now()
  const endDate = now + duration * 24 * 60 * 60 * 1000

  db.prepare(`
    INSERT INTO class_battles (id, class_a_id, class_b_id, start_date, end_date, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `).run(battleId, classAId, classBId, now, endDate)

  res.json({ success: true, battleId, endDate })
})

// ========== 管理端接口 ==========

// 数据统计
router.get('/admin/stats', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const stats = {
    totalUsers: db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'student'").get().cnt,
    totalPets: db.prepare('SELECT COUNT(*) as cnt FROM player_pets').get().cnt,
    totalBattles: db.prepare("SELECT COUNT(*) as cnt FROM battle_records WHERE battle_type = 'pvp'").get().cnt,
    totalPoints: db.prepare("SELECT COALESCE(SUM(game_points), 0) as sum FROM users WHERE role = 'student'").get().sum
  }

  res.json({ stats })
})

// 创建宠物模板
router.post('/admin/pets/create', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const { id, name, element, role: petRole, description, skillsJson, imagePrefix, rarity = 1, sortOrder = 0 } = req.body
  if (!id || !name || !element || !petRole) {
    return res.status(400).json({ error: '缺少必要字段' })
  }

  db.prepare(`
    INSERT INTO pets_template (id, name, element, role, description, skills_json, image_prefix, rarity, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, name, element, petRole, description || '', skillsJson || '[]', imagePrefix || '', rarity, sortOrder)

  res.json({ success: true })
})

// 创建皮肤
router.post('/admin/skins/create', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const { id, name, petTemplateId, type, price, cssClass, description, isLimited = 0 } = req.body
  if (!id || !name || !petTemplateId || !type || !cssClass) {
    return res.status(400).json({ error: '缺少必要字段' })
  }

  db.prepare(`
    INSERT INTO skins_template (id, name, pet_template_id, type, price, css_class, description, is_limited, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, name, petTemplateId, type, price || 0, cssClass, description || '', isLimited)

  res.json({ success: true })
})

// 创建任务
router.post('/admin/quests/create', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const { id, name, type, description, conditionJson, rewardPoints, rewardExp, sortOrder = 0 } = req.body
  if (!id || !name || !type) {
    return res.status(400).json({ error: '缺少必要字段' })
  }

  db.prepare(`
    INSERT INTO quests (id, name, type, description, condition_json, reward_points, reward_exp, is_active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(id, name, type, description || '', conditionJson || '{}', rewardPoints || 0, rewardExp || 0, sortOrder)

  res.json({ success: true })
})

// 创建成就
router.post('/admin/achievements/create', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.userId)
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足' })
  }

  const { id, name, category, description, conditionJson, rewardPoints, rewardTitle, sortOrder = 0 } = req.body
  if (!id || !name || !category) {
    return res.status(400).json({ error: '缺少必要字段' })
  }

  db.prepare(`
    INSERT INTO achievements (id, name, category, description, condition_json, reward_points, reward_title, is_active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(id, name, category, description || '', conditionJson || '{}', rewardPoints || 0, rewardTitle || '', sortOrder)

  res.json({ success: true })
})

export default router
