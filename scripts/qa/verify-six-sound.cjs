const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const qaRequire = process.env.MOJING_PLAYWRIGHT_ROOT
  ? createRequire(path.resolve(process.env.MOJING_PLAYWRIGHT_ROOT, 'package.json')) : require
const { chromium } = qaRequire('playwright-core')
const file = pathToFileURL(path.resolve(process.argv[2] || path.join(__dirname, '../../docs/previews/mojing-six-tactics-v8.html'))).href

;(async () => {
  assert.equal(process.platform, 'win32', 'This Edge smoke runs on Windows')
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    const errors = [], external = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      if (route.request().url() === file) return route.continue()
      external.push(route.request().url())
      return route.abort()
    })
    await page.addInitScript(() => {
      const scheduled = window.scheduled = []
      const startBuffer = AudioBufferSourceNode.prototype.start
      const startTone = OscillatorNode.prototype.start
      const setFrequency = AudioParam.prototype.setValueAtTime
      const initialFrequency = new WeakMap()
      AudioParam.prototype.setValueAtTime = function (value, time) {
        initialFrequency.set(this, value); return setFrequency.call(this, value, time)
      }
      AudioBufferSourceNode.prototype.start = function (...args) {
        scheduled.push(['rip', this.buffer.duration]); return startBuffer.apply(this, args)
      }
      OscillatorNode.prototype.start = function (...args) {
        scheduled.push(['tone', this.type, initialFrequency.get(this.frequency)]); return startTone.apply(this, args)
      }
    })
    await page.goto(file)
    const byId = id => page.locator('#' + id)
    const start = async (area = null) => {
      await page.locator('details').filter({ has: byId('save') }).locator('summary').click()
      await byId('save').click()
      if (area) {
        await page.locator('[data-tab="p2"]').click()
        await page.locator('[data-tile="' + (area === 'wave' ? 'wave' : 'hit') + '"]').click()
        if (area === 'cleave') {
          await page.locator('[data-tab="p1"]').click()
          await page.locator('[data-tile="cleave"]').click()
        }
      }
      await byId('rest').click()
      await page.waitForFunction(() => !running)
    }
    assert.equal(await byId('sound').getAttribute('aria-pressed'), 'true')
    await start()
    const cues = await page.evaluate(() => scheduled)
    for (const frequency of [185, 240, 523]) {
      assert(cues.some(([kind, , hz]) => kind === 'tone' && Math.abs(hz - frequency) <= 1), 'Missing actual basic/shield/heal cue ' + frequency)
    }
    await page.evaluate(() => { scheduled.length = 0 })
    await start('cleave')
    const rips = await page.evaluate(() => scheduled.filter(([type]) => type === 'rip').map(([, duration]) => duration))
    assert.equal(rips.filter(d => d > 0.53 && d < 0.55).length, 1, 'A three-target cleave starts one long rip buffer')

    await page.evaluate(() => { scheduled.length = 0 })
    await start('wave')
    const waves = await page.evaluate(() => scheduled)
    assert(waves.some(([kind, , hz]) => kind === 'tone' && hz === 530), 'Area spell sounds distinct from cleave')
    assert(!waves.some(([kind, duration]) => kind === 'rip' && duration > 0.53), 'Area spell does not play the cleave rip')

    await byId('sound').click()
    assert.equal(await byId('sound').getAttribute('aria-pressed'), 'false')
    await page.reload()
    assert.equal(await byId('sound').getAttribute('aria-pressed'), 'false')
    await start('cleave')
    assert.deepEqual(await page.evaluate(() => scheduled), [], 'Muted round schedules no audio')

    await byId('sound').click()
    await start()
    assert((await page.evaluate(() => scheduled.length)) > 0, 'Unmute re-enables audio')
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
    console.log('PASS Windows Edge file preview: basic, shield, heal, area spell, single 540ms cleave rip, mute after reload, unmute')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
