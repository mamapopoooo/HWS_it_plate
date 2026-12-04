/**
 * 教师积分链路 · 真实浏览器（Edge）多场景验收
 *
 * 全部使用**模拟数据**：临时数据库路径 + 虚构管理员/班级/学生，不触碰真实名单、不连生产库。
 *
 * 覆盖场景（对应 Codex 2026-12-03 要求）：
 *   S1 改号后提交仍给原学生（旧快照按 studentNo 归档到原身份）
 *   S2 删除后同号重建（记录实际返回，确认是否拒绝）
 *   S3 旧未入账事件：逐条核对 → 显示原快照 → 人工归档，不自动补记
 *   S4 旧已入账事件：核对后按 duplicate 自动移出队列
 *   S5 探测期间换教师：token 被换成另一教师 → 提交被拒、队列保留、不串分
 *   S6 双页同时记分/提交：同教师两个页面并发加分，不重复计分
 *   S7 接口暂停（paused=true）：提交被拦、队列原样保留
 *
 * 用法：node scripts/qa/verify-points-browser.cjs
 * 产物：截图与日志写入 docs/测试证据/模拟试用-20261203-DSH/
 */
const { chromium } = require(process.env.MOJING_PLAYWRIGHT_MODULE || 'playwright')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const os = require('os')
const assert = require('assert/strict')

const repo = path.resolve(__dirname, '../..')
const node = process.execPath
// 默认不覆盖DSH原始证据；修正后的重跑结果单独归档。
const out = process.env.MOJING_QA_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'mojing-points-evidence-'))
fs.mkdirSync(out, { recursive: true })
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mojing-points-mock-'))
const api = 'http://127.0.0.1:3198/api'
const site = 'http://127.0.0.1:4198/pet-garden'
const ADMIN = { username: 'qa-mock-admin', password: 'Only-Mock-Teacher-2026' }
const CLASS = '七年级模拟班'
const children = []
let browser
const results = []

function start(args, env, name) {
  const log = fs.openSync(path.join(out, name + '.log'), 'w')
  const p = spawn(node, args, { cwd: repo, env: { ...process.env, ...env }, stdio: ['ignore', log, log], windowsHide: true })
  children.push(p)
  return p
}

async function ready(url) {
  for (let i = 0; i < 80; i += 1) {
    try { if ((await fetch(url)).ok) return } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('service unavailable ' + url)
}

async function call(url, token, data, method) {
  const res = await fetch(api + url, {
    method: method || (data ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  })
  const text = await res.text()
  let body
  try { body = JSON.parse(text) } catch { body = { raw: text.slice(0, 200) } }
  return { status: res.status, body }
}

async function assertFree(port) {
  await new Promise((resolve, reject) => {
    const s = require('net').createServer()
    s.once('error', reject)
    s.listen(port, '127.0.0.1', () => s.close(resolve))
  })
}

const hexId = () => require('crypto').randomBytes(16).toString('hex')
const ok = (name, detail) => { results.push({ name, status: 'PASS', detail }); console.log('PASS', name, detail || '') }
const fail = (name, detail) => { results.push({ name, status: 'FAIL', detail }); console.log('FAIL', name, detail || '') }

async function main() {
  await assertFree(3198)
  await assertFree(4198)
  const apiEnv = {
    PORT: '3198',
    PET_GARDEN_DB: path.join(temp, 'mock.db'),
    ADMIN_USERNAME: ADMIN.username,
    ADMIN_PASSWORD: ADMIN.password,
    TEACHER_POINTS_PAUSED: '0',
  }
  let apiProcess = start(['server/index.js'], apiEnv, 'api')
  start(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4198', '--strictPort'], {
    API_PROXY_TARGET: 'http://127.0.0.1:3198',
  }, 'vite')
  await ready(api + '/config')
  await ready(site + '/')

  const login = await call('/v2/auth/admin/login', null, ADMIN)
  assert.equal(login.status, 200, 'mock 管理员登录失败: ' + JSON.stringify(login.body))
  const token = login.body.token
  const teacherId = login.body.user.id
  const queueKey = 'mojing-teacher-points-' + teacherId

  // 仅在本次新临时库中建第二个管理员，不用同一账号重登冒充切换教师。
  const Database = require('better-sqlite3')
  const fixtureDb = new Database(path.join(temp, 'mock.db'))
  const teacher2Id = 'qa-mock-admin-2'
  try {
    fixtureDb.prepare("INSERT INTO users (id,username,password_hash,role,real_name,created_at) VALUES (?,?,'','admin',?,?)")
      .run(teacher2Id, teacher2Id, '模拟教师二', Date.now())
  } finally { fixtureDb.close() }
  const { generateToken } = await import(require('url').pathToFileURL(path.join(repo, 'server/utils/token.js')).href)
  const teacher2Token = generateToken(teacher2Id)

  const mkStudent = async (no, name) => {
    const r = await call('/v3/roster/students', token, { studentNo: no, name, className: CLASS })
    assert.equal(r.status, 200, '建学生失败 ' + JSON.stringify(r.body))
    return r.body.student || r.body
  }

  const s1 = await mkStudent('MOCK-101', '模拟甲')
  const s2 = await mkStudent('MOCK-102', '模拟乙')

  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const newContext = async (tk, user) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addInitScript(({ tk, user }) => {
      localStorage.setItem('token', tk)
      localStorage.setItem('user', JSON.stringify(user))
    }, { tk, user })
    return ctx
  }
  const adminUser = { ...login.body.user, role: 'admin' }
  const ctx = await newContext(token, adminUser)
  const page = await ctx.newPage()
  const syncLog = []
  page.on('response', async (res) => {
    if (!res.url().includes('/v2/teacher/sync-points')) return
    let body = ''
    try { body = (await res.text()).slice(0, 400) } catch { /* ignore */ }
    syncLog.push({ url: res.url().split('/api')[1], status: res.status(), body })
  })
  await page.goto(site + '/teacher')
  await page.locator('.stu').first().waitFor()
  const pointsOf = async (name) => {
    const r = await call('/v3/roster/students', token)
    const row = (r.body.students || []).find((s) => s.name === name)
    assert(row, '未找到模拟学生 ' + name)
    return row.gamePoints
  }

  // ---------- S1 改号后提交仍给原学生 ----------
  try {
    const cardS1 = page.locator('.stu').filter({ hasText: '模拟甲' }).first()
    await cardS1.getByRole('button', { name: '+3', exact: true }).click()
    await page.getByText('待提交', { exact: false }).first().waitFor()
    await page.locator('.td__flush').click()
    await page.waitForTimeout(1500)

    await page.locator('.stu').filter({ hasText: '模拟甲' }).locator('.stu__points').waitFor()
    const before = await pointsOf('模拟甲')

    await cardS1.getByRole('button', { name: '+5', exact: true }).click()
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || '[]').length === 1, queueKey)

    // 后台把学生学号改掉，并用旧学号新建一名学生
    await call('/v3/roster/students/' + s1.id, token, { studentNo: 'MOCK-101-X' }, 'PUT')
    const newcomer = await mkStudent('MOCK-101', '模拟新生')

    await page.locator('.td__flush').click()
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || '[]').length === 0, queueKey)
    const afterOld = await pointsOf('模拟甲')
    const afterNew = await pointsOf('模拟新生')
    if (afterOld !== before + 5) {
      const q = await page.evaluate((key) => ({
        queue: JSON.parse(localStorage.getItem(key) || '[]'),
        rejected: JSON.parse(localStorage.getItem(key + '-rejected') || '[]'),
      }), queueKey)
      console.log('S1 诊断:', JSON.stringify({ before, afterOld, afterNew, syncLog, q }).slice(0, 1200))
    }
    assert.equal(afterOld, before + 5, '旧身份应+5')
    assert.equal(afterNew, 0, '同号新生不应得分')
    ok('S1 改号后提交仍给原学生', `原身份 ${before}→${afterOld}，同号新生 ${afterNew}`)
    await page.screenshot({ path: path.join(out, 'S1-改号后提交.png') })
  } catch (e) { fail('S1 改号后提交仍给原学生', String(e).slice(0, 300)) }

  // ---------- S2 删除后同号重建 ----------
  try {
    const t = await mkStudent('MOCK-200', '模拟待删')
    await page.reload()
    const card = page.locator('.stu').filter({ hasText: '模拟待删' }).first()
    await card.getByRole('button', { name: '+3', exact: true }).click()
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 1, queueKey)
    const pending = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey)
    assert.equal(pending[0].version, 2)
    const del = await call('/v3/roster/students/' + (t.id || t.student?.id), token, { confirm: true }, 'DELETE')
    assert.equal(del.status, 200, '删除应成功: ' + JSON.stringify(del.body))
    const re = await call('/v3/roster/students', token, { studentNo: 'MOCK-200', name: '同号重建', className: CLASS })
    assert.equal(re.status, 200, '允许显式新建同号学生；必须拒绝的是旧实例积分事件')
    const responsePromise = page.waitForResponse(res => res.url().endsWith('/v2/teacher/sync-points') && res.request().method() === 'POST')
    await page.locator('.td__flush').click()
    const response = await responsePromise
    assert.equal(response.status(), 409)
    assert.equal((await response.json()).code, 'IDENTITY_CHANGED')
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey), pending)
    assert.equal(await pointsOf('同号重建'), 0)
    await page.screenshot({ path: path.join(out, 'S2-旧身份拒绝.png') })
    ok('S2 删后同号重建', '新建允许；旧实例事件409 IDENTITY_CHANGED，原队列保留，新生0分')
    await page.evaluate(key => localStorage.removeItem(key), queueKey)
    await page.reload()
  } catch (e) { fail('S2 删后同号重建', String(e).slice(0, 300)) }

  // ---------- S3 旧未入账核对 + 人工归档 ----------
  try {
    const before = await pointsOf('模拟乙')
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify([
      { eventId: 'mock-legacy-unposted-1', studentNo: 'MOCK-102', amount: 5, reason: '模拟旧未入账' },
    ])), queueKey)
    await page.reload()
    await page.getByRole('button', { name: '核对下一条旧记录' }).click()
    await page.getByRole('button', { name: '已人工核对，保留原记录并归档' }).waitFor()
    assert((await page.locator('body').innerText()).includes('mock-legacy-unposted-1'))
    await page.getByRole('button', { name: '已人工核对，保留原记录并归档' }).click()
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || '[]').length === 0, queueKey)
    const archived = await page.evaluate((key) => JSON.parse(localStorage.getItem(key + '-reviewed-legacy') || '[]').length, queueKey)
    assert.equal(archived, 1)
    assert.equal(await pointsOf('模拟乙'), before, '人工归档不能补记积分')
    ok('S3 旧未入账核对并归档', '显示原快照、归档 1 条、未自动补记')
    await page.screenshot({ path: path.join(out, 'S3-旧未入账核对.png') })
  } catch (e) { fail('S3 旧未入账核对并归档', String(e).slice(0, 300)) }

  // ---------- S4 旧已入账 → 同一事件重放不重复计分 ----------
  try {
    const cardB = page.locator('.stu').filter({ hasText: '模拟乙' }).first()
    const readPoints = async () => {
      const classes = await call('/classes', token)
      const cls = (classes.body.classes || []).find((c) => c.name === CLASS) || (classes.body.classes || [])[0]
      const rows = (await call('/classes/' + cls.id + '/students', token)).body.students || []
      const row = rows.find((x) => x.name === '模拟乙')
      return row ? (row.game_points ?? row.gamePoints ?? row.points ?? 0) : null
    }
    const before = await readPoints()
    await cardB.getByRole('button', { name: '+3', exact: true }).click()
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || '[]').length === 1, queueKey)
    const captured = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]')[0], queueKey)
    await page.locator('.td__flush').click()
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || '[]').length === 0, queueKey)
    const afterFirst = await readPoints()

    // 独立临时库模拟升级前的三字段历史账本；不能拿v2重放冒充旧格式核对。
    const legacy = { eventId: captured.eventId, studentNo: captured.studentNo, amount: captured.amount, reason: captured.reason }
    const historyDb = new Database(path.join(temp, 'mock.db'))
    try {
      historyDb.prepare('UPDATE teacher_point_events SET payload=? WHERE event_id=?')
        .run(JSON.stringify([legacy.studentNo, legacy.amount, legacy.reason]), legacy.eventId)
    } finally { historyDb.close() }
    await page.evaluate(({ key, rec }) => localStorage.setItem(key, JSON.stringify([rec])), { key: queueKey, rec: legacy })
    await page.reload()
    await page.locator('.stu').first().waitFor()
    const duplicateResponse = page.waitForResponse(res => res.url().endsWith('/v2/teacher/sync-points') && res.request().method() === 'POST')
    await page.getByRole('button', { name: '核对下一条旧记录' }).click()
    const duplicateBody = await (await duplicateResponse).json()
    assert.equal(duplicateBody.results[0].status, 'duplicate')
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 0, queueKey)
    const left = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').length, queueKey)
    const afterSecond = await readPoints()

    assert.equal(afterFirst, before + 3, '首次应+3')
    assert.equal(afterSecond, afterFirst, '重放同一事件不得重复加分')
    assert.equal(left, 0, '已入账事件应从队列移除')
    ok('S4 旧已入账核对', `首次 ${before}→${afterFirst}；重放后仍为 ${afterSecond}（duplicate 不重复计分），队列清空`)
    await page.screenshot({ path: path.join(out, 'S4-旧已入账核对.png') })
  } catch (e) { fail('S4 旧已入账核对', String(e).slice(0, 300)) }

  // ---------- S5 探测期间换教师 ----------
  try {
    await page.locator('.stu').filter({ hasText: '模拟乙' }).getByRole('button', { name: '+3', exact: true }).click()
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 1, queueKey)
    const pending = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey)
    const before = await pointsOf('模拟乙')
    let unblock, detected
    const held = new Promise(resolve => { unblock = resolve })
    const started = new Promise(resolve => { detected = resolve })
    const capPattern = '**/api/v2/teacher/sync-points/capabilities'
    await page.route(capPattern, async route => {
      const response = await route.fetch()
      detected()
      await held
      await route.fulfill({ response })
    })
    const writes = []
    const capture = req => { if (req.method() === 'POST' && req.url().endsWith('/v2/teacher/sync-points')) writes.push(req) }
    page.on('request', capture)
    await page.locator('.td__flush').click()
    await started
    await page.evaluate(({ tk, id }) => {
      localStorage.setItem('token', tk)
      localStorage.setItem('user', JSON.stringify({ id, role: 'admin', realName: '模拟教师二' }))
    }, { tk: teacher2Token, id: teacher2Id })
    unblock()
    await page.getByText('登录身份已改变，请重新打开教师页面', { exact: true }).waitFor()
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey), pending)
    // capability等待发生在adapter内部，允许后端按固定旧expectedTeacherId拒绝竞态请求。
    assert(writes.length <= 1, '不得重发积分事件')
    if (writes.length) {
      assert.equal(writes[0].postDataJSON().expectedTeacherId, teacherId)
      const rejected = await writes[0].response()
      assert.equal(rejected.status(), 403)
      assert.equal((await rejected.json()).code, 'TEACHER_CHANGED')
    }
    const forged = await call('/v2/teacher/sync-points', teacher2Token, { expectedTeacherId: teacherId, records: pending })
    assert.equal(forged.status, 403)
    assert.equal(forged.body.code, 'TEACHER_CHANGED')
    assert.equal(await pointsOf('模拟乙'), before)
    await page.screenshot({ path: path.join(out, 'S5-换教师.png') })
    ok('S5 探测期间换教师', '不同管理员ID；固定原教师ID，竞态POST被403拒绝，原队列及余额不变')
    page.off('request', capture)
    await page.unroute(capPattern)
    await page.evaluate(({ tk, user }) => {
      localStorage.setItem('token', tk)
      localStorage.setItem('user', JSON.stringify(user))
    }, { tk: token, user: adminUser })
    await page.evaluate((key) => localStorage.removeItem(key), queueKey)
    await page.reload()
  } catch (e) { fail('S5 探测期间换教师', String(e).slice(0, 300)) }

  // ---------- S6 双页同时记分/提交 ----------
  try {
    // 同context才共享localStorage/IndexedDB，两个隔离context测不到跨页锁。
    const p1 = await ctx.newPage()
    const p2 = await ctx.newPage()
    for (const p of [p1, p2]) { await p.goto(site + '/teacher'); await p.locator('.stu').first().waitFor() }
    const before = await pointsOf('模拟乙')
    const cardB1 = p1.locator('.stu').filter({ hasText: '模拟乙' }).first()
    const cardB2 = p2.locator('.stu').filter({ hasText: '模拟乙' }).first()
    await Promise.all([
      cardB1.getByRole('button', { name: '+3', exact: true }).click(),
      cardB2.getByRole('button', { name: '+3', exact: true }).click(),
    ])
    for (const p of [p1, p2]) await p.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 2, queueKey)
    // 首个真实写请求短暂等待两页都点击，防止第二页在点击前已收到清队列通知。
    let release
    const held = new Promise(resolve => { release = resolve })
    const syncPattern = '**/api/v2/teacher/sync-points'
    await ctx.route(syncPattern, async route => { await held; await route.continue() })
    try {
      await Promise.all([p1.locator('.td__flush').click(), p2.locator('.td__flush').click()])
    } finally { release() }
    await p1.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 0, queueKey)
    const after = await pointsOf('模拟乙')
    assert.equal(after, before + 6, '两个独立点击必须精确+6，不能丢一笔或重复记一笔')
    ok('S6 双页同时记分/提交', `共享存储/IndexedDB，同教师两页并发各+3，精确 ${before}→${after}，队列清空`)
    await p1.screenshot({ path: path.join(out, 'S6-双页并发.png') })
    await p1.close()
    await p2.close()
    await ctx.unroute(syncPattern)
  } catch (e) { fail('S6 双页同时记分/提交', String(e).slice(0, 300)) }

  // ---------- S7 暂停（paused=true）保留队列 ----------
  try {
    const exited = new Promise(resolve => apiProcess.once('exit', resolve))
    apiProcess.kill()
    await exited
    apiProcess = start(['server/index.js'], { ...apiEnv, TEACHER_POINTS_PAUSED: '1' }, 'api-paused')
    await ready(api + '/config')
    const pausePage = await ctx.newPage()
    await pausePage.goto(site + '/teacher')
    await pausePage.locator('.stu').first().waitFor()
    await pausePage.locator('.stu').filter({ hasText: '模拟乙' }).getByRole('button', { name: '+3', exact: true }).click()
    await pausePage.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 1, queueKey)
    const pending = await pausePage.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey)
    assert.equal(pending[0].version, 2, '必须是可提交的v2事件，不能用被隔离的旧事件伪造暂停通过')
    const before = await pointsOf('模拟乙')
    const cap = await call('/v2/teacher/sync-points/capabilities', token)
    assert.equal(cap.body.paused, true)
    const rejected = await call('/v2/teacher/sync-points', token, { expectedTeacherId: teacherId, records: pending })
    assert.equal(rejected.status, 503)
    assert.equal(rejected.body.code, 'POINTS_PAUSED')
    await pausePage.locator('.td__flush').click()
    await pausePage.getByText('积分提交已暂停，待提交队列保持原样', { exact: true }).waitFor()
    assert.deepEqual(await pausePage.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey), pending)
    assert.equal(await pointsOf('模拟乙'), before)
    ok('S7 暂停503保留队列', '真实自有进程暂停；能力paused=true、POST503、v2原队列及余额均不变')
    await pausePage.screenshot({ path: path.join(out, 'S7-暂停保留队列.png') })
  } catch (e) { fail('S7 暂停 503 保留队列', String(e).slice(0, 300)) }

  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ results, scope: 'all_mock_only', production: false }, null, 2))
  console.log('\n===== 汇总 =====')
  for (const r of results) console.log(r.status.padEnd(5), r.name, '|', r.detail || '')
  assert.equal(results.length, 7, '必须执行全部7个场景')
  assert.equal(results.filter(r => r.status === 'FAIL').length, 0, '场景失败必须使进程非零退出')
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(async () => {
    if (browser) await browser.close()
    for (const p of children) p.kill()
    fs.writeFileSync(path.join(out, 'temporary-db-location.txt'), temp + '\n模拟库，未接触默认库。')
  })
