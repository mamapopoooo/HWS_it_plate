
import { createHash, randomUUID } from 'node:crypto'
import { lstat, open, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const validId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)
const reject = message => { throw Error(message) }
function safeRelative(rel) {
  return typeof rel === 'string' && rel.split('/').every(s => /^[A-Za-z0-9_.-]+$/.test(s) && s !== '.' && s !== '..' && !s.endsWith('.') &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(s)) &&
    !/(?:^|\/)(?:\.env(?:\.|$)|[^/]+\.(?:db|sqlite|sqlite3|pem|key)(?:-|$))/i.test(rel)
}
async function canonicalDir(p) {
  const stat = await lstat(p)
  if (!stat.isDirectory() || stat.isSymbolicLink()) reject('directory must not be a link or junction')
  const canonical = await realpath(p)
  if (path.relative(path.resolve(p), canonical)) reject('directory must not resolve outside its declared path')
  return canonical
}
export async function verifyPackage(root, id) {
  if (!validId(id)) reject('invalid release id')
  const releases = await canonicalDir(path.join(root, 'releases'))
  const dir = await canonicalDir(path.join(releases, id))
  const manifestPath = path.join(dir, 'manifest.json')
  if (!(await lstat(manifestPath)).isFile()) reject('manifest must be a regular file')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (manifest.releaseId !== id || !Array.isArray(manifest.files)) reject('manifest identity')
  const verified = new Map(), insensitive = new Set()
  for (const item of manifest.files) {
    const rel = item?.path
    if (!safeRelative(rel) || !/^(?:dist|backend)\//.test(rel) || !/^[a-f0-9]{64}$/.test(item.sha256) || insensitive.has(rel.toLowerCase())) reject('manifest entry')
    insensitive.add(rel.toLowerCase())
    const parts = rel.split('/')
    let cur = dir
    for (const parent of parts.slice(0, -1)) cur = await canonicalDir(path.join(cur, parent))
    const file = path.join(cur, parts.at(-1))
    if (!(await lstat(file)).isFile() || digest(await readFile(file)) !== item.sha256) reject('package hash mismatch: '+rel)
    verified.set(rel, item.sha256)
  }
  if (!verified.has('dist/index.html') || ![...verified.keys()].some(x=>x.startsWith('backend/'))) reject('package missing frontend or backend')
  const walk = async (where, prefix) => {
    for (const ent of await readdir(where, { withFileTypes: true })) {
      const rel = prefix + ent.name
      if (rel === 'manifest.json' && ent.isFile()) continue
      if (ent.isDirectory()) await walk(await canonicalDir(path.join(where, ent.name)), rel + '/')
      else if (!ent.isFile() || !verified.has(rel)) reject('untracked package entry: '+rel)
    }
  }
  await walk(dir, '')
  return { dir, verified }
}
function loopback(value) {
  const u = new URL(value)
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || u.username || u.password || u.pathname !== '/' || u.search || u.hash) reject('HTTP target must be dedicated IPv4 loopback origin')
  return u.origin
}
export async function probe(origin, id, pkg, timeout = 700) {
  origin = loopback(origin)
  const signal = AbortSignal.timeout(timeout)
  const fetchOne = async (url, mime) => {
    const r = await fetch(origin + url, { redirect:'error', cache:'no-store', signal })
    if (r.status !== 200 || r.headers.get('x-release-id') !== id || !mime.test(r.headers.get('content-type') ?? '')) reject('release/HTTP/content-type mismatch: '+url)
    return Buffer.from(await r.arrayBuffer())
  }
  const index = await fetchOne('/pet-garden/', /^text\/html\b/i)
  if(digest(index)!==pkg.verified.get('dist/index.html')) reject('served index differs from manifest')
  const assets = [...index.toString().matchAll(/(?:src|href)=["']\/pet-garden\/(assets\/[^"']+\.(?:js|css))["']/g)].map(x=>x[1])
  if(!assets.length) reject('index declares no hashed package assets')
  for(const rel of new Set(assets)){
    if(!safeRelative(rel)) reject('unsafe asset reference')
    const bytes = await fetchOne('/pet-garden/'+rel, rel.endsWith('.js') ? /javascript/i : /^text\/css\b/i)
    if(digest(bytes)!==pkg.verified.get('dist/'+rel)) reject('served asset differs from manifest: '+rel)
  }
  const health = JSON.parse((await fetchOne('/api/health',/^application\/json\b/i)).toString())
  const config = JSON.parse((await fetchOne('/api/v3/config',/^application\/json\b/i)).toString())
  if (health.status!=='ok'||!Array.isArray(config.tiers)||!config.economy||typeof config.economy!=='object') reject('API contract')
}

export async function promote({root,candidate,slotOrigins,stableOrigin,timeout, onSwitch}) {
  root = await canonicalDir(root)
  loopback(stableOrigin)
  const ptr = path.join(root,'current.txt')
  const idAt = async () => {
    if (!(await lstat(ptr)).isFile()) reject('pointer must be a regular file')
    const id=(await readFile(ptr,'utf8')).trim();if(!validId(id)) reject('invalid current pointer');return id
  }
  const lock = path.join(root,'promotion.lock')
  const lockHandle = await open(lock,'wx')
  async function select(id) {
    const next = path.join(root,'current.'+randomUUID()+'.new')
    try { await writeFile(next,id+'\n',{flag:'wx'}); await rename(next,ptr) }
    finally { await rm(next,{force:true}) }
  }
  try {
    const previous = await idAt()
    if (candidate === previous) reject('candidate already current')
    const a = await verifyPackage(root, previous), b = await verifyPackage(root, candidate)
    await probe(stableOrigin,previous,a,timeout)
    await probe(slotOrigins[candidate],candidate,b,timeout)
    await select(candidate)
    try {
      // Test hook injects a failure after the pointer changes; not wired to a deployment system.
      await onSwitch?.(candidate)
      await probe(stableOrigin,candidate,b,timeout)
    } catch (error) {
      await select(previous)
      await probe(stableOrigin,previous,a,timeout)
      return {status:'rolled-back',current:previous,failed:candidate,error:String(error)}
    }
    return {status:'promoted',current:candidate,previous}
  } finally {
    await lockHandle.close()
    await rm(lock)
  }
}
