// QD-18 取证脚本（Qoder 原对话，第十一轮）：教师积分队列「只带学号」到底会出什么事。
//
// 【2026-12-03 第十二轮状态说明】本文件是 **4aee041 旧基线的历史取证**，其中的「缺口」期望值
// 已被 Codex 在 b2db065 的 version:2 双实例绑定实现闭合，**不要再拿它当现行门禁**。
// 现行复验请跑同目录 qd18-identity-v2-probe.mjs（正向回归护栏 + 本轮仍确证的名单侧缺口）。
// 保留本文件只为留存第十一轮的原始实测记录，署名与结论不改。
//
// 为什么要有这个文件：
//   Codex 2026-11-29 回执明写「不宣称改号队列及同号重建误投已闭环」，并要求先交
//   「旧队列绑定稳定身份」的最小契约。GPT3.4 接棒后已在 8f0ab99 写了契约草案
//   docs/handoffs/qd18-stable-points-identity.md，但草案里最关键的两句是**推断**：
//     · 「旧学号被重新分配时，尚未入账的旧事件可能命中新学生」
//     · 「改号或转班后原实例仍有效，删除后同号重建会因实例不匹配而拒绝」
//   前一句的「可能」必须变成实测；后一句是**新契约生效后**的性质，不是现状。
//   D17 探针只证明了「同 eventId 重放 → duplicate」，**没有**证明「新 eventId + 旧学号」
//   会落到重建后的新身份上 —— 那才是误投。这里把这两条分开钉死，并顺带核对草案
//   依赖的几个前提（改号/转班是否保留实例 id、名单读接口现在给了哪些列、读写权限是否一致）。
//
// 边界：全部破坏性操作都在 :memory: 沙箱，走**真实启动链 + 真实 express 路由 + 真实 token**。
// 不碰工作区默认库、不碰生产、不读 docs/seeds 的真实名单。学号 9900009xx 与姓名「示例*」全虚构；
// 唯一例外是第 5 节故意用 DEMO_STUDENTS[0].studentNo = '20260101'（src/api/demo.ts:121 的公开占位值，
// 不是任何真实学号），用来证明「占位行与真实行在服务端无法区分」。
// 本脚本不改任何业务代码。用法：node docs/handoffs/qd18-queue-identity-probe.mjs
process.env.PET_GARDEN_DB = ':memory:'

const { db, initDb } = await import('../../server/db.js')
const { migrateV2 } = await import('../../server/game/migrate-v2.js')
const { migrateV3 } = await import('../../server/game/migrate-v3.js')
const { migrateRoster } = await import('../../server/game/migrate-roster.js')
const { ensureUserColumns } = await import('../../server/utils/userSchema.js')
const { generateToken } = await import('../../server/utils/token.js')
const { createTeacherPointsRoute } = await import('../../server/utils/teacherPoints.js')
const { studentRefs } = await import('../../server/utils/rosterRefs.js')
const rosterRoutes = (await import('../../server/routes/roster.js')).default
const classRoutes = (await import('../../server/routes/classes.js')).default
const studentRoutes = (await import('../../server/routes/students.js')).default
const { authMiddleware } = await import('../../server/middleware/auth.js')
const express = (await import('express')).default
const { v4: uuidv4 } = await import('uuid')

initDb()
migrateV2()
migrateV3()
migrateRoster()
ensureUserColumns()

const say = (s) => console.log(s)
const results = []
/** pass 只表示「与我预期一致」。kind='缺口' 才是问题；'防线成立' 是替 Codex 证明保护有效；
 *  '事实' 是契约设计要依赖的现状，不带褒贬。 */
function expect(name, kind, actual, wanted) {
  const pass = JSON.stringify(actual) === JSON.stringify(wanted)
  results.push({ name, kind, pass })
  say(`  ${pass ? '✅' : '❌'} [${kind}] ${name}`)
  say(`      预期：${JSON.stringify(wanted)}　实测：${JSON.stringify(actual)}`)
}
const one = (sql, ...a) => db.prepare(sql).get(...a)
const count = (sql, ...a) => db.prepare(sql).get(...a).n

// ---------- 沙箱身份与班级 ----------
function makeUser(username, role) {
  const id = uuidv4()
  db.prepare('INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, username, '', role, Date.now())
  return id
}
const adminId = makeUser('qd18admin', 'admin')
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
// 教师积分按 server/routes/game-v2.js:719 原样挂载（同一路由工厂、同一 authMiddleware）
const v2 = express.Router()
v2.post('/teacher/sync-points', authMiddleware, createTeacherPointsRoute(db))
app.use('/api/v2', v2)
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
const sync = (records, as = adminId) => call('POST', '/api/v2/teacher/sync-points', { records }, as)
/** 队列条目形状与 src/api/types.ts:148 的 PointsRecord 完全一致：只有学号，没有实例 id */
const ev = (n) => `qd18-event-${String(n).padStart(8, '0')}`
const rec = (n, studentNo, amount) => ({ eventId: ev(n), studentNo, amount, reason: '示例理由' })
const addStudent = (studentNo, name, classId = classA) =>
  call('POST', '/api/v3/roster/students', { studentNo, name, classId })
const idsOf = (studentNo) => ({
  studentId: one('SELECT id FROM students WHERE student_no=?', studentNo)?.id ?? null,
  userId: one("SELECT id FROM users WHERE username=? AND role='student'", studentNo)?.id ?? null
})
const balance = (userId) => one('SELECT game_points g FROM users WHERE id=?', userId)?.g ?? null

say('== 0. 契约依赖的现状：名单读接口给了什么、谁能读、谁能写 ==')
await addStudent('990000911', '示例甲')
const rosterRead = await call('GET', `/api/classes/${classA}/students`)
const row0 = rosterRead.data?.students?.find((s) => s.student_no === '990000911') ?? {}
expect('班级名单读成功', '事实', rosterRead.status, 200)
// s.* 已经把 students.id 带出来了（classes.js:55），adapter 的 pickClassStudents 把它映射成 TeacherStudent.id
expect('名单行已含 students.id（草案说的 studentId 其实已有）', '事实', typeof row0.id === 'string' && row0.id.length > 0, true)
expect('名单行不含 users.id（草案要补的只有这一个）', '事实', Object.keys(row0).includes('user_id'), false)
expect('名单行含教师余额 game_points', '事实', typeof row0.game_points, 'number')
const created = await addStudent('990000912', '示例乙')
expect('单条新增回执已返回 userId', '事实', typeof created.data?.userId === 'string' && created.data.userId.length > 0, true)
// 读侧 canManage = 班级创建者 or role∈{admin,teacher}（classes.js:11-18）；写侧只认 admin（teacherPoints.js:12）
expect('teacher 角色能读班级名单', '事实', (await call('GET', `/api/classes/${classA}/students`, undefined, teacherId)).status, 200)
expect('teacher 角色不能提交积分', '缺口', (await sync([rec(90, '990000911', 1)], teacherId)).status, 403)

say('')
say('== 1. 同号重建误投：新 eventId + 旧学号，落到重建后的新身份（Codex 点名未闭环） ==')
const A = idsOf('990000911')
expect('先给示例甲入账 5 分', '前置', (await sync([rec(1, '990000911', 5)])).data?.results?.[0]?.status, 'applied')
expect('示例甲余额 5', '前置', balance(A.userId), 5)
const purged = await call('DELETE', `/api/v3/roster/students/${A.studentId}`, { confirm: true })
expect('删除示例甲成功且披露留存账本', '前置', [purged.status, purged.data?.keptLedgerRows], [200, 1])
expect('旧身份已不存在', '前置', count('SELECT COUNT(*) n FROM users WHERE id=?', A.userId), 0)
// 教师队列里还有一条**没发出去**的、属于示例甲的加分（新 eventId，学号仍是 990000911）
const queuedForA = rec(2, '990000911', 3)
const rebuilt = await addStudent('990000911', '示例甲转世')
expect('同学号重建成功', '前置', rebuilt.status, 200)
const B = idsOf('990000911')
expect('重建后 students.id 与 users.id 都换了', '事实', [B.studentId !== A.studentId, B.userId !== A.userId], [true, true])
const misdeliver = await sync([queuedForA])
expect('★误投成立：属于旧身份的新事件被新身份收下', '缺口',
  [misdeliver.status, misdeliver.data?.results?.[0]?.status], [200, 'applied'])
expect('★新学生凭空拿到 3 分（本该属于已删除的旧学生）', '缺口', balance(B.userId), 3)
expect('★新学生名下多了一条不属于他的流水', '缺口', count('SELECT COUNT(*) n FROM game_points_records WHERE user_id=?', B.userId), 1)
expect('旧事件账本仍指向已消失的 user_id（留存不删，符合批复）', '事实',
  count('SELECT COUNT(*) n FROM teacher_point_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.user_id=? AND u.id IS NULL', A.userId), 1)
// 对照组：Codex 的防重放对**同 eventId** 是有效的，不能把两件事混为一谈
const replay = await sync([rec(1, '990000911', 5)])
expect('对照：同 eventId 同内容重放仍 duplicate', '防线成立', replay.data?.results?.[0]?.status, 'duplicate')
expect('对照：重放没有二次入账', '防线成立', balance(B.userId), 3)
expect('盘点只数当前匹配身份的账本行，不做全库孤儿审计', '事实', studentRefs('990000911').ledgerRows, 1)

say('')
say('== 2. 改号队列：一条过期事件把同批无辜事件一起卡死 ==')
const C0 = idsOf('990000912')
const D0 = await addStudent('990000913', '示例丙')
const D = { studentId: D0.data.id, userId: D0.data.userId }
// 教师本地攒了两条：一条给示例乙（学号 990000912），一条给示例丙
const queue = [rec(3, '990000912', 4), rec(4, '990000913', 6)]
expect('名单管理把示例乙改号成 990000914', '前置',
  (await call('PUT', `/api/v3/roster/students/${C0.studentId}`, { studentNo: '990000914' })).status, 200)
const C1 = idsOf('990000914')
expect('改号保留原 students.id 与 users.id（草案绑定实例的前提）', '事实',
  [C1.studentId === C0.studentId, C1.userId === C0.userId], [true, true])
const stuck = await sync(queue)
expect('★整批 409：过期学号那条把整批拖死', '缺口', stuck.status, 409)
expect('★无辜的示例丙一分没进（全批回滚）', '缺口', balance(D.userId), 0)
expect('服务端原因已提示核对，但没说是哪条 eventId', '缺口',
  /eventId/.test(String(stuck.data?.error ?? '')), false)
say(`      服务端原话：${stuck.data?.error}`)
// 教师端 flush() 失败时保留整批（TeacherDesk.vue:226-230），所以重试永远是同一批、永远卡住
const retry = await sync(queue)
expect('★原样重试仍 409：队列无法自愈', '缺口', retry.status, 409)
const onlyGood = await sync([queue[1]])
expect('剔除过期条目后单发即可入账', '防线成立', onlyGood.data?.results?.[0]?.status, 'applied')
expect('示例丙拿到 6 分', '防线成立', balance(D.userId), 6)
expect('改用新学号也能给示例乙入账', '防线成立',
  (await sync([rec(5, '990000914', 4)])).data?.results?.[0]?.status, 'applied')

say('')
say('== 3. 转班是否保留实例 id（草案第 2 条的另一半前提） ==')
const moved = await call('POST', '/api/v3/roster/bulk', { action: 'move', ids: [D.studentId], classId: classB })
expect('转班成功', '前置', moved.status, 200)
const D1 = idsOf('990000913')
expect('转班后两个实例 id 都不变', '事实', [D1.studentId === D.studentId, D1.userId === D.userId], [true, true])
expect('转班后原事件仍可定位到同一学生', '防线成立',
  (await sync([rec(6, '990000913', 1)])).data?.results?.[0]?.status, 'applied')

say('')
say('== 4. 名单读与积分写对「有效身份」的定义不一致 ==')
await addStudent('990000915', '示例戊')
const E = idsOf('990000915')
db.prepare('UPDATE users SET is_guest=1, game_points=42 WHERE id=?').run(E.userId)
const guestRow = (await call('GET', `/api/classes/${classA}/students`)).data.students.find((s) => s.student_no === '990000915')
// classes.js:56 的 LEFT JOIN 只按 username+role 连，不过滤 is_guest；teacherPoints.js:31 要求 COALESCE(is_guest,0)=0
expect('★名单读把游客身份的分也显示出来', '缺口', guestRow?.game_points, 42)
expect('★积分写却拒绝同一身份', '缺口', (await sync([rec(7, '990000915', 1)])).status, 409)

say('')
say('== 5. 占位名单与真实名单在服务端无法区分（配合前端探针 qd18-demo-queue-probe.vitest.ts） ==')
// '20260101' 是 src/api/demo.ts:121 公开占位值，不是真实学号
await addStudent('20260101', '示例占位撞号')
const F = idsOf('20260101')
const fromDemo = await sync([rec(8, '20260101', 2)])
expect('★只带学号的事件无法分辨来源是占位行还是真实行', '缺口',
  [fromDemo.status, fromDemo.data?.results?.[0]?.status], [200, 'applied'])
expect('★占位学号撞上真实学号时，分进了真实学生账上', '缺口', balance(F.userId), 2)

say('')
say('== 6. 草案第 3/4 条的账本兼容前提（只读核对） ==')
const ledgerCols = db.prepare('SELECT * FROM pragma_table_info(?)').all('teacher_point_events').map((c) => c.name)
expect('账本列仍是五列，没有版本列（版本化只能编进 payload）', '事实', ledgerCols,
  ['event_id', 'teacher_id', 'payload', 'user_id', 'created_at'])
const oldPayload = one('SELECT payload p FROM teacher_point_events WHERE event_id=?', ev(1)).p
expect('历史 payload 是三元素数组，首元素是学号字符串', '事实',
  [JSON.parse(oldPayload).length, typeof JSON.parse(oldPayload)[0]], [3, 'string'])
expect('新版草案 payload 首元素是数字 2，可与旧版按长度+类型区分', '事实',
  JSON.parse(oldPayload).length !== 6 && typeof JSON.parse(oldPayload)[0] !== 'number', true)
expect('账本无外键（删除身份不会级联掉历史）', '事实',
  db.prepare('SELECT * FROM pragma_foreign_key_list(?)').all('teacher_point_events').length, 0)

say('')
say('== 7. userId 为什么必须可空：v1 导入建档不建登录身份 ==')
// students.js:221 的 INSERT 只写 students，不写 users；v3 单条新增（roster.js:176）才同事务建身份。
// 所以草案第 1 条的「可空 userId」不是防御性冗余，是真实存在的形态。
const v1 = await call('POST', '/api/students/import', { classId: classA, students: [{ name: '示例己', studentNo: '990000916' }] })
expect('v1 导入成功', '前置', [v1.status, v1.data?.imported], [200, 1])
const G = idsOf('990000916')
expect('v1 建档有 students.id', '事实', typeof G.studentId === 'string' && G.studentId.length > 0, true)
expect('v1 建档没有 users 身份（userId 为 null）', '事实', G.userId, null)
const gRow = (await call('GET', `/api/classes/${classA}/students`)).data.students.find((s) => s.student_no === '990000916')
expect('名单读仍列出该生，余额按 COALESCE 落 0', '事实', gRow?.game_points, 0)
expect('给无身份学生发积分 → 409（服务端本来就拒绝）', '防线成立', (await sync([rec(9, '990000916', 1)])).status, 409)
expect('该生没有任何账本行', '事实', studentRefs('990000916').ledgerRows, 0)

say('')
const bad = results.filter((r) => !r.pass)
say(`===== QD-18 取证：${results.length - bad.length}/${results.length} 条与预期一致 =====`)
say(`  缺口 ${results.filter((r) => r.kind === '缺口' && r.pass).length} 条 · 防线成立 ${results.filter((r) => r.kind === '防线成立' && r.pass).length} 条 · 事实 ${results.filter((r) => r.kind === '事实' && r.pass).length} 条`)
if (bad.length) for (const b of bad) say(`  ❌ 与预期不符：${b.name}`)
say('  说明：本脚本不改任何业务代码；teacherPoints.js / adapter.ts 归 Codex，TeacherDesk.vue 归 DSH。')
say('  结论用于契约评审，不代表已修复。生产全程零操作。')

await new Promise((r) => server.close(r))
db.close()
process.exitCode = bad.length ? 1 : 0