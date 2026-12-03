// QD-18 复验脚本（Qoder 原对话，第十二轮）：稳定身份落地后，名单侧还剩什么。
//
// 为什么新增这个文件：
//   第十一轮的 qd18-queue-identity-probe.mjs 跑在 4aee041 上，把「只带学号 → 同号重建误投 /
//   改号卡批 / 游客口径不一致」当成**期望值**断言。Codex 在 b2db065 已按 QD-18 契约实现
//   version:2 双实例绑定，并在 2026-12-03 回执里明确要求：「你探针把旧缺口当期望，后续需按
//   b2db065 或最新基线更新再复跑」。本文件就是更新后的**正向回归护栏**：旧缺口一律断言
//   「已闭合」，任何一条退回旧行为都会红。旧文件保留为历史取证（已在头部标注不再当门禁），
//   原始实测记录与署名不改。
//
// 本脚本同时承担 Codex 交办的「只补复验确证问题」：第 9/10 节把仍然确证存在的名单侧缺口钉死
//   （v1 建档不建身份 → 学生首次登录前教师无法记分；v1 单条新增无占用预检、撞号 500），
//   并用真实学生登录证明缺口边界，不夸大成「永远不能记分」。只登记事实与最小方案，不改任何业务代码。
//
// 边界：全部写入都在 :memory: 沙箱，走**真实启动链 + 真实 express 路由（含真实 game-v2 路由）+ 真实 token**。
// 不碰工作区默认库、不碰生产、不读 docs/seeds 真实名单（AGENTS.md 2026-12-03 模拟试用要求）。
// 学号 9900009xx 与姓名「示例*」全虚构；'20260101' 是 src/api/demo.ts:121 的公开占位值，不是真实学号。
// 用法：node docs/handoffs/qd18-identity-v2-probe.mjs   （必须在大写盘符 D:/课件/platform/pet-garden-qoder 下跑）
process.env.PET_GARDEN_DB = ':memory:'

const { db, initDb } = await import('../../server/db.js')
const { migrateV2 } = await import('../../server/game/migrate-v2.js')
const { migrateV3 } = await import('../../server/game/migrate-v3.js')
const { migrateRoster } = await import('../../server/game/migrate-roster.js')
const { ensureUserColumns } = await import('../../server/utils/userSchema.js')
const { generateToken } = await import('../../server/utils/token.js')
const { studentRefs } = await import('../../server/utils/rosterRefs.js')
const rosterRoutes = (await import('../../server/routes/roster.js')).default
const classRoutes = (await import('../../server/routes/classes.js')).default
const studentRoutes = (await import('../../server/routes/students.js')).default
const gameV2Routes = (await import('../../server/routes/game-v2.js')).default
const express = (await import('express')).default
const { v4: uuidv4 } = await import('uuid')

initDb()
migrateV2()
migrateV3()
migrateRoster()
ensureUserColumns()

const say = (s) => console.log(s)
const results = []
/** kind='已闭合' 表示旧缺口已被新实现挡住；'防线成立' 是新增保护有效；
 *  '事实' 是契约依赖的现状；'缺口' 才是本轮仍确证存在的问题。 */
function expect(name, kind, actual, wanted) {
  const pass = JSON.stringify(actual) === JSON.stringify(wanted)
  results.push({ name, kind, pass })
  say(`  ${pass ? '✅' : '❌'} [${kind}] ${name}`)
  say(`      预期：${JSON.stringify(wanted)}　实测：${JSON.stringify(actual)}`)
}
const one = (sql, ...a) => db.prepare(sql).get(...a)
const count = (sql, ...a) => db.prepare(sql).get(...a).n

// ---------- 沙箱身份与班级（全虚构） ----------
function makeUser(username, role) {
  const id = uuidv4()
  db.prepare('INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, username, '', role, Date.now())
  return id
}
const adminId = makeUser('qd18admin', 'admin')
const admin2Id = makeUser('qd18admin2', 'admin')
const teacherId = makeUser('qd18teacher', 'teacher')
function makeClass(name) {
  const id = uuidv4()
  db.prepare('INSERT INTO classes (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, adminId, name, Date.now(), Date.now())
  return id
}
const classA = makeClass('六年级A班')
const classB = makeClass('六年级B班')

const app = express()
app.use(express.json())
app.use('/api/v3/roster', rosterRoutes)
app.use('/api/classes', classRoutes)
app.use('/api/students', studentRoutes)
// 直接挂真实 game-v2 路由：sync-points 与 capabilities 都用线上那份处理器，不再手工复刻
app.use('/api/v2', gameV2Routes)
const server = app.listen(0)
await new Promise((r) => server.once('listening', r))
const base = `http://127.0.0.1:${server.address().port}`

async function call(method, path, body, as = adminId) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${generateToken(as)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  let data = null
  try { data = await res.json() } catch { data = null }
  return { status: res.status, data }
}
/** 页面真实发送形状：src/pages/TeacherDesk.vue:303 带 expectedTeacherId */
const sync = (records, as = adminId, expectedTeacherId = as) =>
  call('POST', '/api/v2/teacher/sync-points', { records, expectedTeacherId }, as)
const ev = (n) => `qd18-event-${String(n).padStart(8, '0')}`
/** version:2 事件：双实例 id + 学号快照（src/api/types.ts:148-156） */
const rec2 = (n, ids, studentNo, amount) =>
  ({ version: 2, studentId: ids.studentId, userId: ids.userId, eventId: ev(n), studentNo, amount, reason: '示例理由' })
/** 旧三字段事件（历史队列形态，无 version） */
const rec1 = (n, studentNo, amount) => ({ eventId: ev(n), studentNo, amount, reason: '示例理由' })
const addStudent = (studentNo, name, classId = classA) =>
  call('POST', '/api/v3/roster/students', { studentNo, name, classId })
const idsOf = (studentNo) => ({
  studentId: one('SELECT id FROM students WHERE student_no=?', studentNo)?.id ?? null,
  userId: one("SELECT id FROM users WHERE username=? AND role='student'", studentNo)?.id ?? null
})
const balance = (userId) => one('SELECT game_points g FROM users WHERE id=?', userId)?.g ?? null
const rosterRow = async (studentNo, as = adminId) =>
  (await call('GET', `/api/classes/${classA}/students`, undefined, as)).data?.students?.find((s) => s.student_no === studentNo)

say('== 0. 名单读接口：管理员才拿到双实例 id（契约第 1 条） ==')
await addStudent('990000911', '示例甲')
const A = idsOf('990000911')
const rowAdmin = await rosterRow('990000911')
expect('管理员名单行含 studentId', '防线成立', rowAdmin?.studentId, A.studentId)
expect('管理员名单行含 userId', '防线成立', rowAdmin?.userId, A.userId)
expect('studentId 与既有 id 是别名，不是替换（C1 兼容要求）', '事实', rowAdmin?.studentId, rowAdmin?.id)
const rowTeacher = await rosterRow('990000911', teacherId)
expect('teacher 角色仍能读名单', '事实', typeof rowTeacher?.id, 'string')
expect('teacher 角色拿不到 studentId（写侧本来就只认 admin）', '防线成立', rowTeacher?.studentId ?? null, null)
expect('teacher 角色拿不到 userId', '防线成立', rowTeacher?.userId ?? null, null)
expect('teacher 角色不能提交积分', '防线成立', (await sync([rec2(90, A, '990000911', 1)], teacherId)).status, 403)

say('')
say('== 1. 同号重建误投：已闭合（第十一轮的头号缺口） ==')
expect('先给示例甲入账 5 分', '前置', (await sync([rec2(1, A, '990000911', 5)])).data?.results?.[0]?.status, 'applied')
expect('示例甲余额 5', '前置', balance(A.userId), 5)
const purged = await call('DELETE', `/api/v3/roster/students/${A.studentId}`, { confirm: true })
expect('删除成功且披露留存账本', '前置', [purged.status, purged.data?.keptLedgerRows], [200, 1])
expect('旧登录身份已不存在', '前置', count('SELECT COUNT(*) n FROM users WHERE id=?', A.userId), 0)
const rebuilt = await addStudent('990000911', '示例甲转世')
expect('同学号重建成功', '前置', rebuilt.status, 200)
const B = idsOf('990000911')
expect('重建后两个实例 id 都换了', '事实', [B.studentId !== A.studentId, B.userId !== A.userId], [true, true])
// 教师队列里那条属于旧实例、还没发出去的加分（新 eventId + 旧学号快照 + 旧双实例 id）
const misdeliver = await sync([rec2(2, A, '990000911', 3)])
expect('★旧实例事件被拒绝，不再误投给同号新生', '已闭合',
  [misdeliver.status, misdeliver.data?.code], [409, 'IDENTITY_CHANGED'])
expect('★409 结构化指名失败事件（C4）', '已闭合', misdeliver.data?.rejectedEventId, ev(2))
expect('★同号新生一分没拿到', '已闭合', balance(B.userId), 0)
expect('★同号新生名下没有任何流水', '已闭合', count('SELECT COUNT(*) n FROM game_points_records WHERE user_id=?', B.userId), 0)
expect('旧账本行原样留存，指向已消失的 user_id（不自动清理）', '事实',
  count('SELECT COUNT(*) n FROM teacher_point_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.user_id=? AND u.id IS NULL', A.userId), 1)
// 查重早于身份查询：已入账事件即使学生已删，也能安全重放拿 duplicate
const replayDeleted = await sync([rec2(1, A, '990000911', 5)])
expect('已入账事件在学生删除后重放仍 duplicate（不二次入账、不误报身份变化）', '防线成立',
  [replayDeleted.status, replayDeleted.data?.results?.[0]?.status], [200, 'duplicate'])
expect('重放没有给新生加分', '防线成立', balance(B.userId), 0)
expect('盘点只数当前匹配身份的账本行', '事实', studentRefs('990000911').ledgerRows, 0)

say('')
say('== 2. 改号：原实例继续可入账，学号快照不被改写（契约第 2 条） ==')
await addStudent('990000912', '示例乙')
const C0 = idsOf('990000912')
const D0 = await addStudent('990000913', '示例丙')
const D = { studentId: D0.data.id, userId: D0.data.userId }
const queue = [rec2(3, C0, '990000912', 4), rec2(4, D, '990000913', 6)]
expect('名单管理把示例乙改号成 990000914', '前置',
  (await call('PUT', `/api/v3/roster/students/${C0.studentId}`, { studentNo: '990000914' })).status, 200)
const C1 = idsOf('990000914')
expect('改号保留原 students.id 与 users.id', '事实', [C1.studentId === C0.studentId, C1.userId === C0.userId], [true, true])
const afterRenumber = await sync(queue)
expect('★改号后整批仍入账：旧学号快照不再卡死无辜条目', '已闭合',
  [afterRenumber.status, afterRenumber.data?.results?.map((r) => r.status)], [200, ['applied', 'applied']])
expect('示例乙（新学号）拿到 4 分', '已闭合', balance(C0.userId), 4)
expect('示例丙拿到 6 分', '已闭合', balance(D.userId), 6)
const storedPayload = JSON.parse(one('SELECT payload p FROM teacher_point_events WHERE event_id=?', ev(3)).p)
expect('账本里学号仍是发起时的旧快照，没被自动改写', '防线成立', storedPayload, [2, C0.studentId, C0.userId, '990000912', 4, '示例理由'])
expect('改号后名单读按新学号仍指向同一 userId', '防线成立', (await rosterRow('990000914'))?.userId, C0.userId)

say('')
say('== 3. 转班保留实例 id ==')
expect('转班成功', '前置', (await call('POST', '/api/v3/roster/bulk', { action: 'move', ids: [D.studentId], classId: classB })).status, 200)
const D1 = idsOf('990000913')
expect('转班后两个实例 id 都不变', '事实', [D1.studentId === D.studentId, D1.userId === D.userId], [true, true])
expect('转班后原事件仍可入账', '防线成立', (await sync([rec2(6, D, '990000913', 1)])).data?.results?.[0]?.status, 'applied')

say('')
say('== 4. 游客口径：读写已一致（第十一轮缺口 4） ==')
await addStudent('990000915', '示例戊')
const E = idsOf('990000915')
db.prepare('UPDATE users SET is_guest=1, game_points=42 WHERE id=?').run(E.userId)
const guestRow = await rosterRow('990000915')
expect('★名单读不再把游客身份的分显示出来', '已闭合', guestRow?.game_points, 0)
expect('★名单读不再把游客身份当可记分绑定', '已闭合', guestRow?.userId ?? null, null)
expect('积分写仍拒绝同一身份', '防线成立', (await sync([rec2(7, E, '990000915', 1)])).data?.code, 'IDENTITY_CHANGED')

say('')
say('== 5. 占位名单撞号：已闭合（配合前端探针 qd18-demo-queue-probe.vitest.ts） ==')
await addStudent('20260101', '示例占位撞号')
const F = idsOf('20260101')
// 占位行没有真实实例 id：前端 addPoints 直接拒绝（TeacherDesk.vue:250-253）。
// 这里模拟「有人硬把占位 id 当绑定发上来」与「退回旧三字段形态」两种绕过。
const fakeDemoIds = { studentId: 's01', userId: 'demo-user-01' }
const fromDemo = await sync([rec2(8, fakeDemoIds, '20260101', 2)])
expect('★占位实例 id 无法命中真实学生', '已闭合', [fromDemo.status, fromDemo.data?.code], [409, 'IDENTITY_CHANGED'])
expect('★真实学生一分没被占位事件污染', '已闭合', balance(F.userId), 0)
const legacyNoVersion = await sync([rec1(9, '20260101', 2)])
expect('★退回旧三字段形态也不能按学号猜身份入账', '已闭合',
  [legacyNoVersion.status, legacyNoVersion.data?.code], [409, 'LEGACY_REVIEW_REQUIRED'])
expect('真实学生余额仍为 0', '已闭合', balance(F.userId), 0)

say('')
say('== 6. 旧账本兼容与冲突（契约第 3/4 条） ==')
const ledgerCols = db.prepare('SELECT * FROM pragma_table_info(?)').all('teacher_point_events').map((c) => c.name)
expect('账本列仍是五列，版本编在 payload 里（迁移只加不删）', '事实', ledgerCols,
  ['event_id', 'teacher_id', 'payload', 'user_id', 'created_at'])
expect('账本无外键（删身份不级联历史）', '事实',
  db.prepare('SELECT * FROM pragma_foreign_key_list(?)').all('teacher_point_events').length, 0)
// 造一条「历史遗留」的三字段账本行：内容与教师完全一致时应能安全重放
const legacyPayload = JSON.stringify(['990000913', 7, '示例理由'])
db.prepare('INSERT INTO teacher_point_events VALUES(?,?,?,?,?)').run(ev(20), adminId, legacyPayload, D.userId, Date.now())
const legacyReplay = await sync([rec1(20, '990000913', 7)])
expect('旧事件在原教师/原内容一致的账本上返回 duplicate', '防线成立',
  [legacyReplay.status, legacyReplay.data?.results?.[0]?.status], [200, 'duplicate'])
expect('duplicate 不二次入账', '防线成立', balance(D.userId), 7)
const legacyUnknown = await sync([rec1(21, '990000913', 7)])
expect('未入账的旧事件一律 LEGACY_REVIEW_REQUIRED，不按学号猜身份', '防线成立',
  [legacyUnknown.status, legacyUnknown.data?.code, legacyUnknown.data?.rejectedEventId], [409, 'LEGACY_REVIEW_REQUIRED', ev(21)])
const conflictContent = await sync([rec2(1, A, '990000911', 999)])
expect('同 eventId 换内容 → EVENT_CONFLICT', '防线成立', conflictContent.data?.code, 'EVENT_CONFLICT')
const conflictTeacher = await sync([rec2(1, A, '990000911', 5)], admin2Id)
expect('同 eventId 换教师 → EVENT_CONFLICT（不是 duplicate）', '防线成立', conflictTeacher.data?.code, 'EVENT_CONFLICT')
expect('冲突整批未写入', '防线成立', balance(B.userId), 0)

say('')
say('== 7. expectedTeacherId 与能力/暂停接口（本轮新增保护） ==')
const G0 = await addStudent('990000917', '示例庚')
const G = { studentId: G0.data.id, userId: G0.data.userId }
expect('缺 expectedTeacherId → 403 TEACHER_CHANGED', '防线成立',
  (await call('POST', '/api/v2/teacher/sync-points', { records: [rec2(30, G, '990000917', 1)] })).data?.code, 'TEACHER_CHANGED')
expect('expectedTeacherId 与认证教师不一致 → 403', '防线成立',
  (await sync([rec2(31, G, '990000917', 1)], adminId, admin2Id)).data?.code, 'TEACHER_CHANGED')
expect('身份核对失败时一分未写', '防线成立', balance(G.userId), 0)
const cap = await call('GET', '/api/v2/teacher/sync-points/capabilities')
expect('管理员能力探测返回 v2 契约', '防线成立',
  [cap.status, cap.data?.contractVersion, cap.data?.stableIdentity, cap.data?.idempotent, cap.data?.atomicBatch, cap.data?.paused],
  [200, 'teacher-points.v2', true, true, true, false])
expect('teacher 角色能力探测 403', '防线成立', (await call('GET', '/api/v2/teacher/sync-points/capabilities', undefined, teacherId)).status, 403)
process.env.TEACHER_POINTS_PAUSED = '1'
try {
  const pausedCap = await call('GET', '/api/v2/teacher/sync-points/capabilities')
  expect('暂停开关在能力接口可见', '防线成立', pausedCap.data?.paused, true)
  const paused = await sync([rec2(32, G, '990000917', 1)])
  expect('暂停时 POST 503 POINTS_PAUSED', '防线成立', [paused.status, paused.data?.code], [503, 'POINTS_PAUSED'])
  expect('暂停时余额不变（队列应保留）', '防线成立', balance(G.userId), 0)
} finally { delete process.env.TEACHER_POINTS_PAUSED }
expect('解除暂停后同一事件可入账', '防线成立', (await sync([rec2(32, G, '990000917', 1)])).data?.results?.[0]?.status, 'applied')
say('      注：暂停仅开发实现，生产未部署、未宣称已暂停（契约「能力和暂停」）。')

say('')
say('== 8. 混批原子性：一条无效身份把整批退回，且指名事件 ==')
const H0 = await addStudent('990000918', '示例辛')
const H = { studentId: H0.data.id, userId: H0.data.userId }
const mixed = [rec2(40, H, '990000918', 2), rec2(41, A, '990000911', 2)]
const mixedRes = await sync(mixed)
expect('混批 409 且指名失效那条', '防线成立',
  [mixedRes.status, mixedRes.data?.code, mixedRes.data?.rejectedEventId], [409, 'IDENTITY_CHANGED', ev(41)])
expect('无辜条目也一分未进（原子批次）', '防线成立', balance(H.userId), 0)
expect('剔除失效条目后单发即可入账', '防线成立', (await sync([mixed[0]])).data?.results?.[0]?.status, 'applied')

say('')
say('== 9. 本轮仍确证存在的名单侧缺口（只登记，不改代码） ==')
// 教师端「批量导入」走的是 v1 /students/import（src/api/adapter.ts:461-462），
// 它只写 students、不建 users 身份（server/routes/students.js 导入段）。
// 而新契约要求「缺少绑定的名单不可生成可发送事件」，页面 addPoints 见 userId 为空即拒绝。
const v1 = await call('POST', '/api/students/import', { classId: classA, students: [{ name: '示例己', studentNo: '990000916' }] })
expect('v1 导入成功（教师页面导入面板走的正是这个入口）', '事实', [v1.status, v1.data?.imported], [200, 1])
const I = idsOf('990000916')
expect('v1 建档有 students.id', '事实', typeof I.studentId === 'string' && I.studentId.length > 0, true)
expect('v1 建档没有 users 身份', '事实', I.userId, null)
const iRow = await rosterRow('990000916')
expect('★名单读给教师的 userId 为空 → 页面此刻拒绝记分', '缺口', iRow?.userId ?? null, null)
expect('★刷新名单补不出身份（不是缓存问题，服务端就没有这条身份）', '缺口', (await rosterRow('990000916'))?.userId ?? null, null)
expect('该生没有任何账本行', '事实', studentRefs('990000916').ledgerRows, 0)
// v1 单条新增同样不建身份，且没有 v3 的学号占用预检（roster.js:143-149 有，students.js POST / 没有）
const v1Add = await call('POST', '/api/students', { classId: classA, name: '示例占用', studentNo: 'qd18admin2' })
expect('★v1 单条新增可写入被管理员账号占用的学号（无占用预检）', '缺口', v1Add.status, 200)
expect('该行读出来 userId 为空，不会误连到管理员账号', '防线成立', (await rosterRow('qd18admin2'))?.userId ?? null, null)
const v1Dup = await call('POST', '/api/students', { classId: classA, name: '示例重复', studentNo: '990000916' })
expect('★v1 单条新增撞已有学号 → 500（唯一索引抛错，没有 409 预检）', '缺口', v1Dup.status, 500)
expect('重复提交没有写坏已有名单行', '防线成立',
  count('SELECT COUNT(*) n FROM students WHERE student_no=?', '990000916'), 1)
say('      最小方案（待 Codex 分配后再动手）：①页面导入改走 v3 /roster/import，或 v1 导入/新增同事务建学生身份；')
say('      ②v1 单条新增补学号占用预检与重复 409，与 roster.js:143-149 同口径。本轮不改产品代码。')

say('')
say('== 10. 缺口的真实边界：学生首次登录会补建身份（不能夸大成「永远不能记分」） ==')
// server/utils/studentLogin.js:42-49：名单里有学号、姓名对得上时，users 没有身份就现场 INSERT。
// 所以第 9 节的缺口是「学生首次登录之前教师无法记分」，不是永久死路。这里把时间线钉清楚。
const login = await call('POST', '/api/v2/auth/student/login', { studentNo: '990000916', realName: '示例己' })
expect('v1 导入的学生能免密登录', '事实', [login.status, login.data?.success], [200, true])
const I2 = idsOf('990000916')
expect('登录后 users 身份被补建', '事实', typeof I2.userId === 'string' && I2.userId.length > 0, true)
expect('★登录后名单读才给出 userId（教师此刻才能记分）', '缺口', (await rosterRow('990000916'))?.userId, I2.userId)
expect('登录后 v2 事件可正常入账', '防线成立',
  (await sync([rec2(50, I2, '990000916', 3)])).data?.results?.[0]?.status, 'applied')
expect('该生余额 3', '事实', balance(I2.userId), 3)
say('      结论：教师端「批量导入」后到学生首次登录之间记分被拒，提示语「请刷新核对」无法自助解决；')
say('      改名/改学号仍必须走 v3 名单管理（students.js:91-95 已拒绝旧入口改学号）。')

say('')
const bad = results.filter((r) => !r.pass)
say(`===== QD-18 第十二轮复验：${results.length - bad.length}/${results.length} 条与预期一致 =====`)
say(`  已闭合 ${results.filter((r) => r.kind === '已闭合' && r.pass).length} 条 · 防线成立 ${results.filter((r) => r.kind === '防线成立' && r.pass).length} 条 · 事实 ${results.filter((r) => r.kind === '事实' && r.pass).length} 条 · 仍确证缺口 ${results.filter((r) => r.kind === '缺口' && r.pass).length} 条`)
if (bad.length) for (const b of bad) say(`  ❌ 与预期不符：${b.name}`)
say('  说明：本脚本不改任何业务代码；teacherPoints.js / game-v2.js / adapter.ts 归 Codex，TeacherDesk.vue 归 DSH。')
say('  第 9 节缺口只登记事实与最小方案，等 Codex 分配；生产全程零操作，未读真实名单。')

await new Promise((r) => server.close(r))
db.close()
process.exitCode = bad.length ? 1 : 0