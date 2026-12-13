import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import {createRequire} from 'node:module'
const cmp=s=>path.resolve(s).toLowerCase(), sha=b=>createHash('sha256').update(b).digest('hex')
const dataDeny=/(?:^|\/)(?:art-review|art-delivery|logs?|keys?|secrets?|credentials?)(?:\/|$)|(?:^|\/)(?:\.|[^/]+\.(?:db|sqlite|sqlite3|pem|key|pfx|p12|env|log|backup)(?:[.-]|$))/i
const safeName=s=>typeof s==='string'&&/^[a-zA-Z0-9_.@+-]+$/.test(s)&&!s.startsWith('.')&&!s.endsWith('.')&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)
const knownExt=new Map([['.js','text/javascript'],['.css','text/css'],['.html','text/html'],['.png','image/png'],['.webp','image/webp'],['.jpg','image/jpeg'],['.mp4','video/mp4'],['.svg','image/svg+xml']])
const publicDirs=['assets','backgrounds','characters','gacha','pets']
const runtimePackages=['express','cors','uuid','better-sqlite3']
const seedFiles=['achievements','economy','events','pets','quests','realms','shop','skill_effects','skins','tiers','titles','trigrams']
async function plain(p,dir){
 const l=await lstat(p);if(l.isSymbolicLink()||!(dir?l.isDirectory():l.isFile())||cmp(await realpath(p))!==cmp(p))throw Error('Not an ordinary '+(dir?'directory':'file')+': '+p)
 return l
}
async function ensureBelow(root,segments){
 let cur=root
 for(const name of segments){
  assert(safeName(name));cur=path.join(cur,name)
  try{await mkdir(cur,{recursive:false})}catch(e){if(e.code!=='EEXIST')throw e}
  await plain(cur,true)
 }
 return cur
}
async function walk(dir,rel,accept,emit){
 await plain(dir,true)
 for(const d of await readdir(dir,{withFileTypes:true})){
  if(!safeName(d.name)){if(d.name.startsWith('.'))continue;throw Error('Unexpected relative name '+d.name)}
  const next=rel+'/'+d.name
  if(!accept(next,d))continue
  if(d.isDirectory())await walk(path.join(dir,d.name),next,accept,emit)
  else {const source=path.join(dir,d.name);await plain(source,false);await emit(next,source)}
 }
}
assert.equal(process.platform,'win32','Windows loopback package proof only')
assert.equal(process.argv.length,4,'Usage: node scripts/qa/verify-real-windows-slot.mjs <built candidate> <physical root-lock dependencies>')
const source=await realpath(path.resolve(process.argv[2])), depSource=await realpath(path.resolve(process.argv[3]))
await plain(source,true);await plain(depSource,true)
const temp=await realpath(tmpdir());await plain(temp,true)
const run=await mkdtemp(path.join(temp,'mojing-actual-winrc-slot-'))
assert.equal(cmp(path.dirname(await realpath(run))),cmp(temp));await plain(run,true)
const slot=path.join(run,'release');await mkdir(slot,{recursive:false});await plain(slot,true)
const verified=new Map()
async function put(rel,sourceFile){
 if(dataDeny.test(rel)||!rel.split('/').every(safeName)||verified.has(rel.toLowerCase()))throw Error('Refuse nonunique/unsafe path: '+rel)
 const bits=rel.split('/'),last=bits.pop(),parent=await ensureBelow(slot,bits),dest=path.join(parent,last)
 await plain(sourceFile,false)
 const from=await readFile(sourceFile)
 await copyFile(sourceFile,dest,constants.COPYFILE_EXCL)
 await plain(dest,false)
 const got=await readFile(dest);assert.equal(sha(got),sha(from))
 verified.set(rel.toLowerCase(),{path:rel,sha256:sha(got),size:got.length})
}
const rootLock=JSON.parse(await readFile(path.join(source,'package-lock.json'),'utf8')),packages=rootLock.packages
const runtimeLock=new Map(), queue=runtimePackages.map(x=>'node_modules/'+x)
function lookup(from,name) {
 for(let cur=from;;){
  const trial=(cur?cur+'/':'')+'node_modules/'+name
  if(packages[trial])return trial
  if(!cur)return null
  const split=cur.lastIndexOf('/node_modules/');cur=split<0?'':cur.slice(0,split)
 }
}
while(queue.length){
 const k=queue.shift()
 if(runtimeLock.has(k))continue
 const m=packages[k], physical=path.join(depSource,k.slice('node_modules/'.length))
 await plain(physical,true)
 const local=JSON.parse(await readFile(path.join(physical,'package.json'),'utf8'))
 assert.equal(local.version,m.version,'root dependency mismatch '+k)
 assert.equal(Number.isInteger(Number(m.version.split('.')[0])),true)
 assert.equal(typeof m.integrity,'string','missing original lock metadata '+k)
 runtimeLock.set(k,{version:local.version,integrity:m.integrity})
 for(const section of ['dependencies','optionalDependencies','peerDependencies']){
  for(const name of Object.keys(m[section]??{})){
   const dep=lookup(k,name)
   if(!dep&&section==='dependencies')throw Error('Missing required '+k+': '+name)
   if(!dep)continue
   try{await plain(path.join(depSource,dep.slice('node_modules/'.length)),true)}
   catch(e){if(e.code==='ENOENT'&&section!=='dependencies')continue;throw e}
   queue.push(dep)
  }
 }
 await walk(physical,k,(rel,d)=>d.name!=='node_modules'&&!dataDeny.test(rel),put)
}
await put('package.json',path.join(source,'package.json'))
await put('package-lock.json',path.join(source,'package-lock.json'))
// Copy root lock only. A minimal nested package marker restores ESM without carrying the conflicting server lock.
await ensureBelow(slot,['server'])
for(const f of ['index.js','db.js'])await put('server/'+f,path.join(source,'server',f))
for(const name of ['game','routes','middleware','utils']){
 await walk(path.join(source,'server',name),'server/'+name,(rel,d)=>d.isDirectory()||rel.endsWith('.js')&&!/\.test\.js$/i.test(rel),put)
}
for(const f of seedFiles)await put('docs/seeds/'+f+'.json',path.join(source,'docs','seeds',f+'.json'))
await put('dist/index.html',path.join(source,'dist','index.html'))
const entryHtml=await readFile(path.join(source,'dist','index.html'),'utf8')
if(entryHtml.includes('/pet-garden/favicon.svg'))await put('dist/favicon.svg',path.join(source,'dist','favicon.svg'))
for(const name of publicDirs){
 await walk(path.join(source,'dist',name),'dist/'+name,(rel,d)=>d.isDirectory()||knownExt.has(path.extname(rel)),put)
}
const launcher=String.raw`import assert from 'node:assert/strict'
import http from 'node:http'
import {createRequire} from 'node:module'
import path from 'node:path'
const native=requireFromSlot()
const probe=new native(':memory:');assert.equal(probe.prepare('select 1 as n').get().n,1);probe.close();
function requireFromSlot(){
 const req=createRequire(import.meta.url)
 for(const name of ['express','cors','uuid','better-sqlite3']){
  const rel=path.relative(process.cwd(),req.resolve(name))
  assert(rel.startsWith('node_modules'+path.sep)&&!rel.startsWith('..'),'dependency escaped copied package')
 }
 return req('better-sqlite3')
}
const listen=http.Server.prototype.listen
http.Server.prototype.listen=function(port,...args){
 if(typeof port!=='number'||args.length!==1||typeof args[0]!=='function')throw Error('Unexpected listen signature')
 http.Server.prototype.listen=listen
 this.once('listening',()=>console.log('STAGED_RC_PORT '+this.address().port+' '+this.address().address))
 return listen.call(this,0,'127.0.0.1',args[0])
}
await import('./server/index.js')
`;
await writeFile(path.join(slot,'qa-loopback-launch.mjs'),launcher,{flag:'wx'})
verified.set('qa-loopback-launch.mjs',{path:'qa-loopback-launch.mjs',sha256:sha(launcher),size:Buffer.byteLength(launcher)})
const metadata={format:'winrc-sha256-v1',node:process.version,modules:process.versions.modules,os:process.platform,arch:process.arch,npmRootLockSha256:verified.get('package-lock.json').sha256,runtimePackages:[...runtimeLock].sort(),files:[...verified.values()].sort((a,b)=>a.path.localeCompare(b.path))}
await writeFile(path.join(slot,'release-manifest.json'),JSON.stringify(metadata,null,2)+'\n',{flag:'wx'})
// Verify exact tree and documented copied paths before executing the first package process.
const saved=JSON.parse(await readFile(path.join(slot,'release-manifest.json'),'utf8'))
assert.deepEqual(saved,metadata,'serialized manifest differs')
const visible=new Set()
for(const e of await readdir(slot,{withFileTypes:true})){
 const top=e.name
 if(e.isDirectory())await walk(path.join(slot,top),top,()=>true,async(rel,f)=>{const entry=verified.get(rel.toLowerCase());assert(entry&&entry.path===rel,'Manifest path escape: '+rel);assert.equal(sha(await readFile(f)),entry.sha256);visible.add(rel.toLowerCase())})
 else if(top!=='release-manifest.json'){await plain(path.join(slot,top),false);assert.equal(sha(await readFile(path.join(slot,top))),verified.get(top).sha256);visible.add(top)}
}
assert.equal(visible.size,verified.size)
assert(!verified.has('server/package-lock.json')&&!verified.has('server/package.json'))
assert(verified.has('node_modules/better-sqlite3/build/release/better_sqlite3.node'))
const apiFixture=path.join(run,'qa-only.sqlite')
assert.equal(await lstat(apiFixture).then(()=>true,()=>false),false)
const cp=spawn(process.execPath,['qa-loopback-launch.mjs'],{cwd:slot,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{
 SystemRoot:process.env.SystemRoot,windir:process.env.windir,PATH:process.env.PATH,NODE_ENV:'production',
 PET_GARDEN_DB:apiFixture,ADMIN_USERNAME:'synthetic-stage-admin',ADMIN_PASSWORD:randomBytes(24).toString('hex'),
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex')
}})
let gateway
let childErrors=''
cp.stderr.on('data',b=>{childErrors=(childErrors+String(b)).slice(-1800)})
try{
 const port=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('staged backend timed out')),10000)
  cp.once('exit',code=>{clearTimeout(timer);reject(Error('staged backend exited '+code+' '+childErrors))})
  cp.once('error',e=>{clearTimeout(timer);reject(e)})
  createInterface({input:cp.stdout}).on('line',line=>{
   const m=/^STAGED_RC_PORT (\d+) 127\.0\.0\.1$/.exec(line)
   if(m){clearTimeout(timer);resolve(Number(m[1]))}
  })
 })
 const publicFiles=metadata.files.filter(o=>o.path.startsWith('dist/'))
 const route=new Map(publicFiles.map(o=>['/pet-garden/'+o.path.slice(5),o]))
 route.set('/pet-garden/',route.get('/pet-garden/index.html'))
 gateway=createServer(async(req,res)=>{
  try{
   const o=route.get(req.url)
   if(o){const data=await readFile(path.join(slot,o.path));return res.writeHead(200,{'content-type':knownExt.get(path.extname(o.path))}).end(data)}
   if(['/api/health','/api/v3/config','/api/v2/shop/items'].includes(req.url)){
    const backend=await fetch('http://127.0.0.1:'+port+req.url,{redirect:'error',signal:AbortSignal.timeout(2500)})
    return res.writeHead(backend.status,{'content-type':backend.headers.get('content-type')||'application/octet-stream'}).end(Buffer.from(await backend.arrayBuffer()))
   }
   return res.writeHead(404).end()
  }catch{return res.writeHead(502).end()}
 })
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening')
 const base='http://127.0.0.1:'+gateway.address().port
 const index=await fetch(base+'/pet-garden/');assert.equal(index.status,200);assert.equal(sha(Buffer.from(await index.arrayBuffer())),verified.get('dist/index.html').sha256)
 for(let i=0;i<publicFiles.length;i+=6){
  await Promise.all(publicFiles.slice(i,i+6).map(async o=>{
   const r=await fetch(base+'/pet-garden/'+o.path.slice(5),{signal:AbortSignal.timeout(4000),redirect:'error'})
   assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),knownExt.get(path.extname(o.path)))
   assert.equal(sha(Buffer.from(await r.arrayBuffer())),o.sha256)
  }))
 }
 const api=async u=>{const r=await fetch(base+u);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/^application\/json/);return r.json()}
 assert.equal((await api('/api/health')).status,'ok')
 const config=await api('/api/v3/config');assert(config.tiers.length>0&&config.economy&&config.rankings.length>0)
 assert(Array.isArray((await api('/api/v2/shop/items')).items))
 for(const forbidden of ['/pet-garden/art-review/','/pet-garden/art-delivery/','/package-lock.json','/qa-only.sqlite'])assert.equal((await fetch(base+forbidden)).status,404)
 const db=await plain(apiFixture,false);assert(db.size>0);assert.equal(await lstat(path.join(slot,'qa-only.sqlite')).then(()=>true,()=>false),false)
 console.log(JSON.stringify({slot,manifestFiles:metadata.files.length,bytes:metadata.files.reduce((n,o)=>n+o.size,0),runtimePackages:runtimeLock.size,publicFiles:publicFiles.length,node:process.version,abi:process.versions.modules,version11:runtimeLock.get('node_modules/better-sqlite3').version,token:'actual-copied-slot-local-only',api:['health','config','shop/items'],noReviewAssets:true,noInSlotDb:true}))
}finally{
 if(gateway){gateway.closeAllConnections();await new Promise(resolve=>gateway.close(resolve))}
 if(cp.exitCode===null){cp.kill();await once(cp,'exit').catch(()=>{})}
}
