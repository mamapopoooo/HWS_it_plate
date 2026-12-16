import { verifyToken } from '../utils/token.js'
import { db } from '../db.js'

export function isLegacyStaffAccount(account) {
  return account?.is_guest === 0 && ['admin', 'teacher'].includes(account.role)
}

export function retiredStudentLogin(_req, res) {
  res.set('Cache-Control', 'private, no-store')
  return res.status(404).json({ code: 'RETIRED_LOGIN' })
}

function resolveToken(req, token) {
  const cutover=req.app?.locals?.studentCutover
  if (cutover) return cutover.resolve(req,token,verifyToken)
  const claims=verifyToken(token)
  if (!claims?.userId) return null
  const account=db.prepare('SELECT role, is_guest FROM users WHERE id = ?').get(claims.userId)
  return isLegacyStaffAccount(account) ? claims : null
}

export function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '')

  // 支持游客 token
  if (token === 'guest' && !req.app?.locals?.studentCutover) {
    const guestUser = db.prepare('SELECT id FROM users WHERE username = ? AND is_guest = 1').get('guest')
    if (guestUser) {
      req.userId = guestUser.id
      return next()
    }
    return res.status(401).json({ error: '游客用户不存在' })
  }

  const payload = resolveToken(req,token)

  if (!payload) {
    return res.status(401).json({ error: '未登录或登录已过期' })
  }

  req.userId = payload.userId
  next()
}

export function optionalAuthMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '')

  // 支持游客 token
  if (token === 'guest' && !req.app?.locals?.studentCutover) {
    const guestUser = db.prepare('SELECT id FROM users WHERE username = ? AND is_guest = 1').get('guest')
    if (guestUser) {
      req.userId = guestUser.id
    }
    return next()
  }

  const payload = resolveToken(req,token)

  if (payload) {
    req.userId = payload.userId
  }

  next()
}

// 教师端接口守卫：只认 users.role 里的管理角色，不认 v1 的 classes.user_id 归属
export function teacherMiddleware(req, res, next) {
  const payload = resolveToken(req,req.headers.authorization?.replace('Bearer ', ''))
  if (!payload) {
    return res.status(401).json({ error: '未登录或登录已过期' })
  }
  const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(payload.userId)
  if (!user || !['admin', 'teacher'].includes(user.role)) {
    return res.status(403).json({ error: '需要教师权限' })
  }
  req.userId = user.id
  req.userRole = user.role
  next()
}

/** Legacy school records are not part of the shared guest demo. */
export function privateSchoolMiddleware(req, res, next) {
  res.set('Cache-Control', 'private, no-store')
  if (req.get('authorization') === 'Bearer guest')
    return res.status(401).json({ code: 'SCHOOL_SIGN_IN_REQUIRED' })
  return authMiddleware(req, res, () => {
    const account = db.prepare('SELECT id FROM users WHERE id = ? AND COALESCE(is_guest, 0) = 0').get(req.userId)
    if (!account) return res.status(401).json({ code: 'SCHOOL_SIGN_IN_REQUIRED' })
    next()
  })
}
