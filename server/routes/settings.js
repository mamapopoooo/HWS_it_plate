import { Router } from 'express'
import { db } from '../db.js'
import { privateSchoolMiddleware } from '../middleware/auth.js'
import { calculateLevel } from '../utils/level.js'

const router = Router()

// 获取设置（公开接口）
router.get('/', (req, res) => {
  const settings = db.prepare('SELECT * FROM settings').all()
  const result = {}
  for (const s of settings) {
    try { result[s.key] = JSON.parse(s.value) } catch { result[s.key] = s.value }
  }
  res.json(result)
})

// 更新设置
router.put('/:key', privateSchoolMiddleware, (req, res) => {
  const { key } = req.params
  const { value } = req.body
  if (value === undefined) return res.status(400).json({ error: '缺少 value' })
  const strValue = typeof value === 'string' ? value : JSON.stringify(value)
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, strValue)
  res.json({ success: true, key, value: strValue })
})

// 修复经验值（将 pet_exp 与 total_points 同步）
router.post('/fix-exp', privateSchoolMiddleware, (req, res) => {
  // Sync pet_exp with total_points for students with pets (只处理当前用户的班级)
  const result = db.prepare(`
    UPDATE students SET pet_exp = MAX(0, total_points)
    WHERE pet_type IS NOT NULL
    AND class_id IN (SELECT id FROM classes WHERE user_id = ?)
  `).run(req.userId)
  res.json({ success: true, updated: result.changes })
})

// 获取排行榜
router.get('/ranking/:classId', privateSchoolMiddleware, (req, res) => {
  // 验证班级归属
  const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(req.params.classId)
  if (!cls || cls.user_id !== req.userId) {
    return res.status(403).json({ error: '无权访问此班级' })
  }

  const ranking = db.prepare(`
    SELECT s.*,
           (SELECT COUNT(*) FROM badges WHERE student_id = s.id) as badge_count
    FROM students s
    WHERE s.class_id = ?
    ORDER BY s.total_points DESC, s.pet_level DESC
  `).all(req.params.classId)
  res.json({ ranking })
})

export default router
