import { Router } from 'express'
import { db } from '../db.js'
import { verifyPassword } from '../utils/password.js'
import { generateToken } from '../utils/token.js'
import { authMiddleware, isLegacyStaffAccount, retiredStudentLogin } from '../middleware/auth.js'
import { ensureUserColumns } from '../utils/userSchema.js'

import { toPublicUser as publicUser } from '../utils/studentLogin.js'

const router = Router()

// 老库补列（role / real_name / grade），登录与路由守卫都依赖 role
ensureUserColumns()

/** 统一的用户返回结构，字段名与前端 src/api/types.ts 对齐 */
function toPublicUser(row) { return publicUser(db, row) }

// Public admin registration is retired. Initial provisioning stays in bootstrapAdmin.
router.post('/register', (_req, res) => {
  res.set('Cache-Control', 'private, no-store')
  return res.status(404).json({ code: 'RETIRED_LOGIN' })
})

/**
 * 教师登录（前端 POST /api/auth/admin/login）
 * 账号 + 密码 → 返回带 role='admin' 的用户
 */
router.post('/admin/login', (req, res) => {
  const { username, password } = req.body
  if (!username || !password) {
    return res.status(400).json({ error: '账号和密码不能为空' })
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' })
  }
  if (!isLegacyStaffAccount(user) || user.role !== 'admin') {
    return res.status(403).json({ error: '这是学生账号，请用学号在「学生登录」进入' })
  }

  res.json({ success: true, token: generateToken(user.id), user: toPublicUser(user) })
})

// Students never receive a legacy session from name-only sign-in.
router.post('/student/login', retiredStudentLogin)

// 旧登录入口（兼容 v1 页面调用）
router.post('/login', (req, res) => {
  const { username, password } = req.body
  if (!username || !password) {
    return res.status(400).json({ error: '用户名和密码不能为空' })
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
  if (!isLegacyStaffAccount(user) || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: '用户名或密码错误' })
  }

  res.json({ success: true, token: generateToken(user.id), user: toPublicUser(user) })
})

// 获取当前用户信息
router.get('/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId)
  if (!user) {
    return res.status(404).json({ error: '用户不存在' })
  }
  if (req.app?.locals?.studentCutover && user.role === 'student') {
    const profile=req.app.locals.studentCutover.publicName(user.id)
    if (!profile) return res.status(401).json({ code:'STUDENT_SIGN_IN_REQUIRED' })
    res.set('Cache-Control','private, no-store')
    return res.json({ user: { id:user.id, role:'student', nickname:profile.nickname,
      grade:user.grade ?? null, gamePoints:user.game_points ?? 0 } })
  }
  res.json({ user: toPublicUser(user) })
})

export default router
