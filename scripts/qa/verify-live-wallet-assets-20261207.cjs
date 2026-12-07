// 只读取线上静态资源，API 全部隔离为模拟响应；不验证真实账号余额、不发生产写请求。
const { chromium } = require('D:/工作/codex-tools/browser-qa/node_modules/playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const out = process.env.MOJING_QA_OUT || path.join(require('node:os').tmpdir(), 'mojing-live-assets-20261207')
fs.mkdirSync(out, { recursive: true })

;(async () => {
  const site = 'http://sherryworkspace.cn'
  const entries = []
  for (const pathname of ['/pet-garden/', '/pet-garden/gacha/']) {
    const response = await fetch(site + pathname)
    assert.equal(response.status, 200)
    const html = await response.text()
    const entry = html.match(/src="([^"]+\.js)"/)?.[1]
    assert(entry)
    const asset = await fetch(site + entry)
    assert.equal(asset.status, 200)
    assert(/javascript/.test(asset.headers.get('content-type') || ''))
    entries.push({ pathname, entry, sha256: require('node:crypto').createHash('sha256').update(html).digest('hex') })
  }
  assert.equal(entries[0].sha256, entries[1].sha256)
  const health = await fetch(site + '/api/health')
  assert.equal(health.status, 200)
  const wallet = await fetch(site + '/api/v2/wallet')
  assert.equal(wallet.status, 401)
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const results = []
  try {
    for (const width of [1440, 390]) for (const mode of ['zero', 'unavailable', 'insufficient']) {
      let posts = 0
      const context = await browser.newContext({ viewport: { width, height: 960 } })
      await context.addInitScript(() => {
        localStorage.setItem('token', 'SIM-ADMIN-NOT-A-REAL-TOKEN')
        localStorage.setItem('user', JSON.stringify({ id: 'SIM-ADMIN', role: 'admin' }))
      })
      await context.route('**/api/**', route => {
        const request = route.request()
        const url = new URL(request.url()).pathname
        if (request.method() === 'POST') posts++
        if (url.endsWith('/v2/wallet')) return route.fulfill({
          status: mode === 'unavailable' ? 503 : 200,
          json: mode === 'unavailable' ? { error: 'SIM unavailable' }
            : { points: mode === 'insufficient' ? 50 : 0, shards: 0, prices: { single: 5, ten: 45 } },
        })
        if (url.endsWith('/v2/pets/my')) return route.fulfill({ json: { pets: [] } })
        if (url.endsWith('/v2/gacha/draw')) return route.fulfill({
          status: 400, json: { status: 400, error: '积分不足', required: 5, current: 0 },
        })
        return route.fulfill({ status: 404, json: { error: 'SIM no trainer' } })
      })
      const page = await context.newPage()
      page.on('pageerror', error => console.error('pageerror:', error.message))
      await page.goto('http://sherryworkspace.cn/pet-garden/gacha')
      console.log(JSON.stringify({ width, mode, url: page.url() }))
      const coin = page.locator('.gk__coin').first()
      await coin.filter({ hasText: mode === 'unavailable' ? '未获取' : mode === 'insufficient' ? '50' : '0' }).waitFor()
      if (mode === 'insufficient') {
        await page.locator('.gk__draw').first().click()
        await page.getByText('积分不足，本次抽卡未执行，请刷新余额或联系老师。', { exact: true }).waitFor()
        assert.equal(posts, 1)
        await coin.filter({ hasText: '0' }).waitFor()
        assert(!(await page.locator('body').innerText()).includes('请求未确认'))
      } else assert.equal(posts, 0)
      for (const button of await page.locator('.gk__draw').all()) assert(await button.isDisabled())
      assert(!(await page.locator('.gk__wallet').innerText()).includes('1250'))
      await page.screenshot({ path: path.join(out, `${mode}-${width}.png`), fullPage: true })
      results.push({ width, mode, posts, disabled: true, noDemo1250: true })
      await context.close()
    }
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({
      scope: 'public_readonly_GET_and_production_static_assets_with_mocked_API',
      timeUtc: new Date().toISOString(), publicGet: { entries, health: health.status, walletUnauthenticated: wallet.status },
      realAdminSessionVerified: false, productionWrites: 0, results,
    }, null, 2) + '\n')
    console.log(JSON.stringify({ passed: results.length, out }))
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
