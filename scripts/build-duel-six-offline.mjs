import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { offlineRoundSource } from '../shared/six/round-offline-source.mjs'

const source = new URL('../docs/previews/mojing-six-tactics-v8.html', import.meta.url)
const page = fs.readFileSync(source, 'utf8')
for (const marker of ['<main class="game"', '<div id="arena"', 'class="hud-bottom"', 'data-tile', 'shield-orb', 'const resolveSixRound']) {
  assert.ok(page.includes(marker), `Six-on-field preview missing ${marker}`)
}
assert.doesNotMatch(page, /<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|import\s+[^;]*from\s+['"]/i, 'The preview must be self-contained')
const begin = 'const resolveSixRound ='
const end = 'function lockRound()'
const first = page.indexOf(begin), last = page.indexOf(end)
assert(first >= 0 && last > first && first === page.lastIndexOf(begin) && last === page.lastIndexOf(end), 'Ambiguous six-round anchors')
const moduleText = offlineRoundSource(fs.readFileSync(new URL('../shared/six/round.mjs', import.meta.url), 'utf8'))
assert(moduleText.startsWith('export ' + begin), 'Missing resolver export')
const rules = moduleText.slice('export '.length)
const synced = page.slice(0, first) + rules + page.slice(last)
if (process.argv[2] === '--sync') {
  if (page !== synced) fs.writeFileSync(source, synced)
  process.exit(0)
}
assert.ok(page === synced, 'Static resolver drift: regenerate with --sync')
const html = synced
  .replace(/<title>[^<]*<\/title>/, '<title>墨境 · 六宠同场全屏试玩</title>')
  .replace('<h1>墨境 · 六宠演练</h1>', '<h1>墨境 · 六宠同场</h1>')
assert.ok(html.includes('<h1>墨境 · 六宠同场</h1>'), 'Missing six-pet heading')
const output = path.resolve(process.argv[2] ?? path.join(tmpdir(), '墨境-六宠同场全屏试玩-20261213.html'))
fs.writeFileSync(output, html, { flag: 'wx' })
console.log(output)
