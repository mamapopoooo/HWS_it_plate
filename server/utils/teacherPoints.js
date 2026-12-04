import { randomUUID } from 'node:crypto'

class RejectedPointsRecord extends Error {
  constructor(eventId, message, code = 'RECORD_REJECTED') {
    super(message)
    this.eventId = eventId
    this.code = code
  }
}

export function migrateTeacherPoints(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS teacher_point_events (
    event_id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL, payload TEXT NOT NULL,
    user_id TEXT NOT NULL, created_at INTEGER NOT NULL)`)
}

// 同一批全成或全退；eventId全局唯一，跨重启仍可核对相同教师及请求体。
export function createTeacherPointsRoute(db) {
  return (req, res) => {
    if (db.prepare('SELECT role FROM users WHERE id=?').get(req.userId)?.role !== 'admin') return res.status(403).json({ error: '权限不足' })
    if (req.body.expectedTeacherId !== req.userId) return res.status(403).json({code:'TEACHER_CHANGED',error:'提交教师身份已变化，原队列保留'})
    if (process.env.TEACHER_POINTS_PAUSED === '1') return res.status(503).json({code:'POINTS_PAUSED',error:'积分提交暂停，请保留队列'})
    const records = req.body.records
    if (!Array.isArray(records) || !records.length || records.length > 200) return res.status(400).json({ error: '每批需1至200条记录' })
    const seen = new Set()
    for (const r of records) {
      if (!r || typeof r.eventId !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(r.eventId) || seen.has(r.eventId) ||
          typeof r.studentNo !== 'string' || !r.studentNo.trim() || !Number.isSafeInteger(r.amount) || r.amount === 0 || Math.abs(r.amount) > 10000 ||
          typeof r.reason !== 'string' || r.reason.length > 200) return res.status(400).json({ error: '积分记录无效，需唯一eventId、学号、非零整数金额和原因；整批未提交' })
      seen.add(r.eventId)
      if (r.version !== undefined && (r.version !== 2 || typeof r.studentId !== 'string' || !r.studentId || typeof r.userId !== 'string' || !r.userId)) return res.status(400).json({error:'积分身份绑定格式无效'})
    }
    try {
      const results = db.transaction(() => records.map(r => {
        const payload = JSON.stringify(r.version === 2 ? [2,r.studentId,r.userId,r.studentNo,r.amount,r.reason] : [r.studentNo,r.amount,r.reason])
        const previous = db.prepare('SELECT * FROM teacher_point_events WHERE event_id=?').get(r.eventId)
        if (previous) {
          if (previous.teacher_id !== req.userId || previous.payload !== payload) throw new RejectedPointsRecord(r.eventId, '事件号已被不同内容或教师使用','EVENT_CONFLICT')
          return { eventId: r.eventId, status: 'duplicate' }
        }
        if (r.version !== 2) throw new RejectedPointsRecord(r.eventId,'旧积分事件需人工核对，不会按学号直接入账','LEGACY_REVIEW_REQUIRED')
        const student = db.prepare(`SELECT u.id,u.game_points,s.id AS student_id,s.total_points FROM users u
          JOIN students s ON s.student_no=u.username WHERE s.id=? AND u.id=? AND u.role='student' AND COALESCE(u.is_guest,0)=0`).get(r.studentId,r.userId)
        if (!student) throw new RejectedPointsRecord(r.eventId,'学生身份已变化，请核对原事件；禁止自动改号重发','IDENTITY_CHANGED')
        const balance = student.game_points + r.amount
        const total = (student.total_points ?? 0) + r.amount
        if (!Number.isSafeInteger(balance) || balance < 0 || !Number.isSafeInteger(total)) throw new RejectedPointsRecord(r.eventId, '余额不足或超出范围，整批未提交')
        db.prepare('UPDATE users SET game_points=? WHERE id=?').run(balance, student.id)
        db.prepare('UPDATE students SET total_points=? WHERE id=?').run(total, student.student_id)
        const now = Date.now()
        db.prepare(`INSERT INTO game_points_records(id,user_id,amount,reason,category,created_at) VALUES(?,?,?,?,'teacher_sync',?)`)
          .run(randomUUID(), student.id, r.amount, r.reason, now)
        db.prepare('INSERT INTO teacher_point_events VALUES(?,?,?,?,?)').run(r.eventId, req.userId, payload, student.id, now)
        return { eventId: r.eventId, status: 'applied' }
      }))()
      res.json({ success: true, synced: results.length, results })
    } catch (err) {
      if (err instanceof RejectedPointsRecord) {
        return res.status(409).json({ success: false, code:err.code, error: err.message, rejectedEventId: err.eventId })
      }
      return res.status(409).json({ success: false, error: '积分批次写入失败，请核对后重试' })
    }
  }
}
