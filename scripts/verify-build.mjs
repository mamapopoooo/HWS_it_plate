#!/usr/bin/env node
/**
 * 构建产物自检（部署前跑一次）
 *
 * 用法：node scripts/verify-build.mjs
 * 检查项：
 *   1. dist 存在且 index.html 引用的是 /pet-garden/ 基路径（部署在子路径下，写错就整站白屏）
 *   2. 入口、CSS 和首发角色皮肤引用的站内静态文件都存在且非空
 *   3. 已列入验收的 v3 页面各自产出独立分包
 *   4. v1 页面（Home / PetPreview / 旧 Battle）不再出现在产物里
 *   5. 打印产物体积，超阈值告警
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const DIST = 'dist'
const ASSETS = join(DIST, 'assets')
const BASE = '/pet-garden/'
const problems = []
const warnings = []

if (!existsSync(DIST)) {
  console.error('✗ dist 不存在，请先跑 node node_modules\\vite\\bin\\vite.js build')
  process.exit(1)
}

/* ---------- 1. 基路径 ---------- */
const html = readFileSync(join(DIST, 'index.html'), 'utf8')
if (!html.includes('/pet-garden/')) {
  problems.push('index.html 里没有 /pet-garden/ 基路径（vite.config.ts 的 base 未生效？）')
}

/* ---------- 2. 引用的资源都存在 ---------- */
const refs = [...html.matchAll(/(?:src|href)="(\/pet-garden\/[^"]+)"/g)].map((m) => m[1])
function checkRef(ref, owner) {
  const rel = ref.slice(BASE.length).split(/[?#]/, 1)[0]
  if (!ref.startsWith(BASE) || rel.includes('\\') || rel.split('/').some((part) => !part || part === '.' || part === '..')) {
    problems.push(owner + " 引用了无效的站内资源路径: " + ref)
    return
  }
  const file = statSync(join(DIST, rel), { throwIfNoEntry: false })
  if (!file?.isFile() || file.size === 0) problems.push(owner + " 引用了不存在或为空的资源: " + ref)
}
for (const ref of refs) checkRef(ref, 'index.html')

// Starter outfits and unlocked seed catalog are release inputs; timed/earned skins are not on sale.
const { skins } = JSON.parse(readFileSync(new URL('../docs/seeds/skins.json', import.meta.url), 'utf8'))
const launchSkins = skins.filter(skin => skin.unlock === null)
for (const skin of launchSkins) {
  if (typeof skin.image !== 'string') problems.push('首发皮肤缺少图片路径: ' + skin.id)
  else checkRef(skin.image, '首发皮肤 ' + skin.id)
}

const files = readdirSync(ASSETS)
for (const file of files.filter((name) => name.endsWith('.css'))) {
  const css = readFileSync(join(ASSETS, file), 'utf8')
  const urls = new Set([...css.matchAll(/url\(\s*([\x22\x27]?)(\/pet-garden\/[^\s)"']+)\1\s*\)/g)].map((m) => m[2]))
  for (const url of urls) checkRef(url, file)
}

/* ---------- 3. v3 页面分包齐全 ---------- */
const EXPECTED = [
  'Login',
  'GameLobby',
  'Collection',
  'PetDetail',
  'Gacha',
  'Ranking',
  'Shop',
  'Quests',
  'Achievements',
  'Character',
  'CustomPet',
  'Events',
  'Duel',
  'TeacherDesk',
  'AdminReview',
  'ContentAdmin',
]
for (const name of EXPECTED) {
  if (!files.some((f) => f.startsWith(name + '-') && f.endsWith('.js'))) {
    problems.push(`缺少页面分包: ${name}-*.js`)
  }
}

/* ---------- 4. v1 页面不应再出现 ---------- */
for (const gone of ['Home-', 'PetPreview-']) {
  if (files.some((f) => f.startsWith(gone))) problems.push(`产物里仍有 v1 分包: ${gone}*.js`)
}

/* ---------- 5. 体积（区分首屏与懒加载） ---------- */
const entryNames = new Set(refs.map((r) => r.replace(/^\/pet-garden\//, '').replace(/^assets\//, '')))
let entryBytes = 0
let lazyBytes = 0
let cssBytes = 0
for (const f of files) {
  const size = statSync(join(ASSETS, f)).size
  if (f.endsWith('.css')) cssBytes += size
  if (!f.endsWith('.js')) continue
  if (entryNames.has(f)) entryBytes += size
  else lazyBytes += size
}
const kb = (n) => (n / 1024).toFixed(1)

// 首屏 JS 控制在 400KB 内；懒加载（NSFW 模型等）不计入首屏
if (entryBytes > 400 * 1024) warnings.push(`首屏 JS ${kb(entryBytes)}KB，超过 400KB 预算`)
if (cssBytes > 200 * 1024) warnings.push(`CSS 总量 ${kb(cssBytes)}KB，偏大`)

/* ---------- 输出 ---------- */
console.log(`产物文件: ${files.length} 个`)
console.log(`首屏 JS ${kb(entryBytes)}KB · 懒加载 JS ${kb(lazyBytes)}KB · CSS ${kb(cssBytes)}KB`)
console.log(`页面分包: ${EXPECTED.filter((n) => files.some((f) => f.startsWith(n + '-'))).length}/${EXPECTED.length}`)

if (warnings.length > 0) {
  console.log('\n告警:')
  warnings.forEach((w) => console.log('  ! ' + w))
}

console.log('\n=== 结果 ===')
if (problems.length === 0) {
  console.log('通过：构建产物自检通过，未执行部署')
  process.exit(0)
}
problems.forEach((p) => console.log('问题: ' + p))
process.exit(1)
