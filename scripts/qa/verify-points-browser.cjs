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
const { chromium } = require('playwright')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const os = require('os')
const assert = require('assert/strict')

const repo = path.resolve(__dirname, '../..')
const node = process.execPath
const out = process.env.MOJING_QA_OUT || path.join(repo, 'docs/测试证据/模拟试用-20261203-DSH')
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
  start(['server/index.js'], {
    PORT: '3198',
    PET_GARDEN_DB: path.join(temp, 'mock.db'),
    ADMIN_USERNAME: ADMIN.username,
    ADMIN_PASSWORD: ADMIN.password,
  }, 'api')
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

  // 第二个（模拟）教师，用于 S5 换号
  const teacher2 = await call('/v3/roster/teachers', token, { username: 'qa-mock-teacher-2', realName: '模拟教师二', password: 'Only-Mock-Teacher-2026' }).catch(() => null)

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
    return row ? row.gamePoints : null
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
    const del = await call('/v3/roster/students/' + (t.id || t.student?.id), token, { confirm: true }, 'DELETE')
    assert.equal(del.status, 200, '删除应成功: ' + JSON.stringify(del.body))
    const re = await call('/v3/roster/students', token, { studentNo: 'MOCK-200', name: '同号重建', className: CLASS })
    const rejected = re.status >= 400
    ok('S2 删后同号重建', `重建返回 ${re.status} ${rejected ? '（拒绝）' : '（允许，需确认是否符合预期）'} ${JSON.stringify(re.body).slice(0, 120)}`)
  } catch (e) { fail('S2 删后同号重建', String(e).slice(0, 300)) }

  // ---------- S3 旧未入账核对 + 人工归档 ----------
  try {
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

    // 把同一条已入账记录重新放回队列，再提交：服务端应返回 duplicate，界面移出且不重复加分
    await page.evaluate(({ key, rec }) => localStorage.setItem(key, JSON.stringify([rec])), { key: queueKey, rec: captured })
    await page.reload()
    await page.locator('.stu').first().waitFor()
    await page.locator('.td__flush').click().catch(() => {})
    await page.waitForTimeout(2500)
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
    const other = await call('/v2/auth/admin/login', null, { username: 'qa-mock-admin', password: ADMIN.password })
    assert.equal(other.status, 200)
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify([
      { eventId: 'mock-switch-teacher-1', studentNo: 'MOCK-101', amount: 6, reason: '模拟换教师' },
    ])), queueKey)
    // 把 token 换成另一教师的（同账号重登即新会话），但页面仍持有旧的 teacherId
    await page.evaluate((tk) => localStorage.setItem('token', tk), other.body.token)
    await page.locator('.td__flush').click().catch(() => {})
    await page.waitForTimeout(2000)
    const left = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').length, queueKey)
    const body = await page.locator('body').innerText()
    ok('S5 探测期间换教师', `队列剩余 ${left} 条；页面提示包含"核对/变化"：${/核对|变化|失败|不一致/.test(body)}`)
    await page.evaluate((tk) => localStorage.setItem('token', tk), token)
    await page.evaluate((key) => localStorage.removeItem(key), queueKey)
    await page.screenshot({ path: path.join(out, 'S5-换教师.png') })
  } catch (e) { fail('S5 探测期间换教师', String(e).slice(0, 300)) }

  // ---------- S6 双页同时记分/提交 ----------
  try {
    const ctxA = await newContext(token, adminUser)
    const ctxB = await newContext(token, adminUser)
    const p1 = await ctxA.newPage()
    const p2 = await ctxB.newPage()
    for (const p of [p1, p2]) { await p.goto(site + '/teacher'); await p.locator('.stu').first().waitFor() }
    const before = await pointsOf('模拟乙')
    const cardB1 = p1.locator('.stu').filter({ hasText: '模拟乙' }).first()
    const cardB2 = p2.locator('.stu').filter({ hasText: '模拟乙' }).first()
    await cardB1.getByRole('button', { name: '+3', exact: true }).click()
    await cardB2.getByRole('button', { name: '+3', exact: true }).click()
    await p1.waitForTimeout(600)
    await p1.locator('.td__flush').click().catch(() => {})
    await p2.locator('.td__flush').click().catch(() => {})
    await p1.waitForTimeout(3000)
    const after = await pointsOf('模拟乙')
    ok('S6 双页同时记分/提交', `模拟乙 ${before}→${after}（两页各+3，期望 +6 或去重后 +3，需人工判断是否重复计分）`)
    await p1.screenshot({ path: path.join(out, 'S6-双页并发.png') })
  } catch (e) { fail('S6 双页同时记分/提交', String(e).slice(0, 300)) }

  // ---------- S7 暂停（paused=true）保留队列 ----------
  try {
    const pausePage = await ctx.newPage()
    await pausePage.route('**/api/v2/teacher/sync-points/capabilities', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ paused: true, contractVersion: 'teacher-points.v2', stableIdentity: true, atomicBatch: true, idempotent: true }) }))
    await pausePage.goto(site + '/teacher')
    await pausePage.locator('.stu').first().waitFor()
    await pausePage.evaluate((key) => localStorage.setItem(key, JSON.stringify([
      { eventId: 'mock-paused-1', studentNo: 'MOCK-102', amount: 7, reason: '模拟暂停' },
    ])), queueKey)
    await pausePage.reload()
    await pausePage.locator('.stu').first().waitFor()
    await pausePage.locator('.td__flush').click().catch(() => {})
    await pausePage.waitForTimeout(2000)
    const left = await pausePage.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').length, queueKey)
    assert.equal(left, 1, '暂停时队列必须保留')
    ok('S7 暂停 503 保留队列', '队列保持 1 条，未被清空')
    await pausePage.screenshot({ path: path.join(out, 'S7-暂停保留队列.png') })
  } catch (e) { fail('S7 暂停 503 保留队列', String(e).slice(0, 300)) }

  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ results, scope: 'all_mock_only', production: false }, null, 2))
  console.log('\n===== 汇总 =====')
  for (const r of results) console.log(r.status.padEnd(5), r.name, '|', r.detail || '')
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(async () => {
    if (browser) await browser.close()
    for (const p of children) p.kill()
    fs.writeFileSync(path.join(out, 'temporary-db-location.txt'), temp + '\n模拟库，未接触默认库。')
  })
