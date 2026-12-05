// 只打包本批钱包路由、构建入口与hash assets；不发送数据库、配置、凭据或既有公开素材。
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mojing-wallet-release-'))
const stage = path.join(dir, 'payload')
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const base = '06f38bdcd2ea91b83bf119457da37d09c7abd690'
const original = execFileSync('git', ['show', `${base}:server/routes/game-v2.js`], { cwd: root })
const candidate = fs.readFileSync(path.join(root, 'server/routes/game-v2.js'))
const normalized = b => b.toString('utf8').replace(/\r\n/g, '\n')
const block = normalized(candidate).match(/\/\/ 钱包属于登录身份[\s\S]*?\n\}\)\n/)
assert(block, '缺少本批钱包路由')
assert(normalized(candidate).replace(block[0] + '\n', '') === normalized(original), '后端除钱包段外必须完全不变')
const list = []
function add(source, relative) {
  assert(!relative.includes('..') && /^(web\/(index\.html|assets\/[\w.-]+)|backend\/routes\/game-v2\.js)$/.test(relative))
  assert(fs.lstatSync(source).isFile(), '拒绝目录或符号链接')
  const bytes = fs.readFileSync(source), dest = path.join(stage, relative)
  fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, bytes)
  list.push({ path: relative, sha256: sha(bytes), bytes: bytes.length })
}
add(path.join(root, 'dist/index.html'), 'web/index.html')
for (const name of fs.readdirSync(path.join(root, 'dist/assets'))) add(path.join(root, 'dist/assets', name), `web/assets/${name}`)
add(path.join(root, 'server/routes/game-v2.js'), 'backend/routes/game-v2.js')
const manifest = {
  base, files: list,
  expectedLiveIndexSha256: '7bc7aafb4750c5db7d6ab20068ac76430f1592f01552f7d725dd3e1926031dd8',
  expectedLiveRouteGitBlob: '70ce6285c3a834b6c461621203ce1251f2aa6f8d',
  expectedLiveRouteSha256: '82e168bf099752b3487d8533e2c99f59ab426ff7188f400c4eeb2ae697884569',
  originalBackendSha256: sha(original),
  productionDeployed: false,
}
fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
fs.writeFileSync(path.join(stage, 'checksums.txt'), [...list, { path: 'manifest.json', sha256: sha(fs.readFileSync(path.join(stage, 'manifest.json'))) }].map(f => `${f.sha256}  ${f.path}`).join('\n') + '\n')
const bundle = path.join(dir, 'wallet-release.tgz')
execFileSync('tar', ['-czf', bundle, '-C', stage, '.'])
const receipt = { bundle, sha256: sha(fs.readFileSync(bundle)), count: list.length, manifest: path.join(stage, 'manifest.json') }
fs.writeFileSync(path.join(root, 'docs/deploy-wallet-20261206/package-receipt.json'), JSON.stringify(receipt, null, 2) + '\n')
console.log(JSON.stringify(receipt))
