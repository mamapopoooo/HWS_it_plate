const { chromium } = require(process.env.MOJING_PLAYWRIGHT_MODULE || 'playwright')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const Database = require('better-sqlite3')

const repo = path.resolve(__dirname, '../..')
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mojing-dsh-titles-'))
const databaseFile = path.join(temporary, 'simulated.db')
// 重跑不能覆盖交付方原始证据；由调用方指定独立输出，否则使用临时目录。
const out = process.env.MOJING_QA_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'mojing-dsh-title-evidence-'))
fs.mkdirSync(out, { recursive: true })
const api = 'http://127.0.0.1:19622/api'
const site = 'http://127.0.0.1:19621/pet-garden'
const children = []
const results = []
let browser
let db

function start(args, env, name) {
  const log = fs.openSync(path.join(temporary, name + '.log'), 'w')
  const child = spawn(process.execPath, args, {
    cwd: repo, env: { ...process.env, ...env }, windowsHide: true,
    stdio: ['ignore', log, log],
  })
  children.push(child)
}

async function ready(url) {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('模拟服务未启动 ' + url)
}

async function json(url, token, data) {
  const response = await fetch(api + url, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  })
  assert(response.ok, await response.clone().text())
  return response.json()
}

async function run() {
  for (const port of [19621, 19622]) {
    await new Promise((resolve, reject) => {
      const server = require('node:net').createServer()
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => server.close(resolve))
    })
  }
  start(['server/index.js'], {
    PORT: '19622', PET_GARDEN_DB: databaseFile,
    ADMIN_USERNAME: 'dsh-sim-admin', ADMIN_PASSWORD: 'Simulated-Dsh-Only-2026!',
  }, 'api')
  start(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '19621', '--strictPort'],
    { API_PROXY_TARGET: 'http://127.0.0.1:19622' }, 'vite')
  await ready(api + '/config')
  await ready(site + '/')
  const admin = await json('/v2/auth/admin/login', null, { username: 'dsh-sim-admin', password: 'Simulated-Dsh-Only-2026!' })
  await json('/v3/roster/students', admin.token, { studentNo: 'DSH-SIM-001', name: '模拟称号甲', className: '七年级模拟班' })
  const student = await json('/v2/auth/student/login', null, { studentNo: 'DSH-SIM-001', realName: '模拟称号甲' })
  db = new Database(databaseFile)
  const userId = student.user.id
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await context.addInitScript(({ token, user }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(user))
  }, student)
  const page = await context.newPage()
  await page.goto(site + '/character')
  const titleSection = page.getByRole('region', { name: '称号与境界' })
  await titleSection.getByText('修行境界 未定', { exact: false }).waitFor()
  const unknown = await json('/v2/trainer/titles', student.token)
  assert.equal(unknown.lifetimePoints, null)
  assert.equal(unknown.realmKey, null)
  results.push('真实模拟接口无获分证据为null，角色页未定')

  db.prepare('UPDATE users SET game_points=300 WHERE id=?').run(userId)
  db.prepare('INSERT INTO game_points_records(id,user_id,amount,reason,category,created_at) VALUES(?,?,?,?,?,?)')
    .run('dsh-sim-earned', userId, 300, '模拟获分', 'simulation', Date.now())
  await page.goto(site + '/gacha')
  await page.waitForFunction(() => document.querySelector('.gk__coin')?.textContent.includes('300'))
  const drawResponse = page.waitForResponse(response => response.url().endsWith('/gacha/draw'))
  await page.locator('.gk__draw').first().click()
  assert.equal((await drawResponse).status(), 200)
  const wallet = await json('/v2/wallet', student.token)
  assert(wallet.points < 300)
  const status = await json('/v2/trainer/titles', student.token)
  assert.equal(status.lifetimePoints, 300)
  assert.equal(status.realmKey, 'jindan')
  await page.goto(site + '/character')
  await titleSection.getByText('金丹', { exact: false }).waitFor()
  assert.equal(await page.locator('.chr__wallet').innerText(), '⛁ ' + wallet.points)
  results.push('真实模拟抽卡消费后余额减少，累计300和金丹保持')

  const locked = status.titles.find(title => !title.unlocked)
  const unlocked = status.titles.find(title => title.unlocked)
  assert(locked && unlocked)
  const lockedResponse = await fetch(api + '/v2/trainer/update-title', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + student.token },
    body: JSON.stringify({ title: locked.name }),
  })
  assert.equal(lockedResponse.status, 403)
  assert.equal((await json('/v2/trainer/titles', student.token)).current, status.current)
  assert(await titleSection.getByRole('button', { name: locked.name + ' · 未解锁', exact: true }).isDisabled())
  await titleSection.getByRole('button', { name: unlocked.name, exact: true }).click()
  await page.waitForFunction(name => document.querySelector('[aria-label="称号与境界"]')?.textContent.includes('当前称号 ' + name), unlocked.name)
  assert.equal((await json('/v2/trainer/titles', student.token)).current, unlocked.name)
  await titleSection.getByRole('button', { name: '取消佩戴', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="称号与境界"]')?.textContent.includes('当前称号 未佩戴'))
  assert.equal((await json('/v2/trainer/titles', student.token)).current, '')
  results.push('真实模拟称号锁定403零更新，可用称号保存与空串取消成功')

  let failedSaves = 0
  await page.route('**/api/v2/trainer/update-title', route => {
    failedSaves++
    return route.abort('failed')
  })
  await titleSection.getByRole('button', { name: unlocked.name, exact: true }).click()
  await titleSection.getByRole('alert').waitFor()
  assert((await titleSection.innerText()).includes('未确认'))
  assert((await titleSection.innerText()).includes('当前称号 未佩戴'))
  await page.waitForTimeout(300)
  assert.equal(failedSaves, 1)
  await page.unroute('**/api/v2/trainer/update-title')
  results.push('网络故障注入，保存未确认且无乐观更新/自动重试')

  await page.goto(site + '/lobby')
  await page.locator('.hud__sub').getByText('金丹', { exact: true }).waitFor()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    for (const name of ['镜头呼吸', '纯静态', '循环视频', '纯静态', '循环视频']) {
      const button = page.getByRole('button', { name, exact: true })
      await button.focus()
      await page.keyboard.press('Enter')
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
      assert.equal(await button.evaluate(element => document.activeElement === element), true)
      if (name === '循环视频') {
        await page.waitForFunction(() => {
          const video = document.querySelector('video')
          return video && video.readyState >= 2 && !video.paused
        })
      } else assert.equal(await page.locator('video').count(), 0)
    }
    assert(await page.locator('.hud__sub').isVisible())
    await page.screenshot({ path: path.join(out, 'lobby-' + width + '.png'), fullPage: true })
    results.push('Edge ' + width + '背景三态往返，视频实际恢复播放，Enter焦点保留，境界可见')
  }
  await page.goto(site + '/character')
  await titleSection.getByText('金丹', { exact: false }).waitFor()
  await page.screenshot({ path: path.join(out, 'character-390.png'), fullPage: true })
  await page.route('**/api/v2/trainer/titles', route => route.fulfill({
    json: { current: '', titles: [], realmKey: null, lifetimePoints: null },
  }))
  await page.reload()
  await titleSection.getByText('未定', { exact: false }).waitFor()
  await page.screenshot({ path: path.join(out, 'unknown-390.png'), fullPage: true })
  results.push('null响应注入复验，390px未定不采用余额')
}

run().then(() => {
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({
    scope: 'isolated_simulation_only', production: false, results,
    dependency: 'docs/handoffs/title-adapter-20261206.patch applied temporarily',
  }, null, 2))
  console.log(JSON.stringify(results, null, 2))
}).catch(error => {
  console.error(error)
  process.exitCode = 1
}).finally(async () => {
  if (db) db.close()
  if (browser) await browser.close()
  for (const child of children) child.kill()
})
