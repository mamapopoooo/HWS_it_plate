import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const source = new URL('../docs/previews/mojing-six-tactics-v8.html', import.meta.url)
const page = fs.readFileSync(source, 'utf8')
for (const marker of ['<main class="game"', '<div id="arena"', 'class="hud-bottom"', 'data-tile', 'shield-orb', 'const resolveSixRound']) {
  assert.ok(page.includes(marker), `Six-on-field preview missing ${marker}`)
}
assert.doesNotMatch(page, /<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|import\s+[^;]*from\s+['"]/i, 'The preview must be self-contained')
const html = page
  .replace(/<title>[^<]*<\/title>/, '<title>墨境 · 六宠同场全屏试玩</title>')
  .replace('<h1>墨境 · 六宠演练</h1>', '<h1>墨境 · 六宠同场</h1>')
assert.ok(html.includes('<h1>墨境 · 六宠同场</h1>'), 'Missing six-pet heading')
const output = path.resolve(process.argv[2] ?? path.join(tmpdir(), '墨境-六宠同场全屏试玩-20261213.html'))
fs.writeFileSync(output, html, { flag: 'wx' })
console.log(output)
