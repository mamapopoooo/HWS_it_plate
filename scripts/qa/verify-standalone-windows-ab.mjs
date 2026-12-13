import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, lstat, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
const args=process.argv.slice(2)
assert.equal(process.platform,'win32','Windows-only isolated release proof')
assert.equal(args.length,4,'Usage: node scripts/qa/verify-standalone-windows-ab.mjs <A slot> <A manifest SHA-256> <B slot> <B manifest SHA-256>')
for (const hash of [args[1],args[3]]) assert.match(hash,/^[a-f0-9]{64}$/i)
const sha=b=>createHash('sha256').update(b).digest('hex')
const cmp=s=>path.resolve(s).toLowerCase()
const tmp=await realpath(tmpdir())
const pair=await mkdtemp(path.join(tmp,'mojing-paired-actual-winrc-'))
assert.equal(cmp(path.dirname(await realpath(pair))),cmp(tmp))
const pointer=path.join(pair,'active.txt')
await writeFile(pointer,'A\n',{flag:'wx'})
const choose=async id=>{
 assert(['A','B'].includes(id))
 assert((await lstat(pointer)).isFile()&&cmp(await realpath(pointer))===cmp(pointer))
 const next=path.join(pair,'active-'+randomUUID()+'.next')
 await writeFile(next,id+'\n',{flag:'wx'}); await rename(next,pointer)
}
const current=async()=> (await readFile(pointer,'utf8')).trim()
const types=new Map([['.js','text/javascript'],['.css','text/css'],['.html','text/html'],['.png','image/png'],['.webp','image/webp'],['.jpg','image/jpeg'],['.mp4','video/mp4'],['.svg','image/svg+xml']])
const apiPaths=['/api/health','/api/v3/config','/api/v2/shop/items']
const stored=new Map(), children=[], servers=[]
let stableFault
const validRel=r=>typeof r==='string'&&r.split('/').every(s=>/^[a-zA-Z0-9_@+.-]+$/.test(s)&&!s.startsWith('.')&&!s.endsWith('.'))
async function verifySlot(root,anchor) {
 assert(root&&/^mojing-actual-winrc-slot-[a-z0-9]+$/i.test(path.basename(path.dirname(root)))&&path.basename(root)==='release')
 assert.equal(cmp(path.dirname(path.dirname(root))),cmp(tmp))
 assert.equal(cmp(await realpath(root)),cmp(root))
 const m=await readFile(path.join(root,'release-manifest.json'))
 assert.equal(sha(m),anchor.toLowerCase(),'manifest anchor changed')
 const manifest=JSON.parse(m)
 assert.equal(manifest.node,process.version);assert.equal(manifest.modules,process.versions.modules)
 assert.equal(manifest.os,process.platform);assert.equal(manifest.arch,process.arch)
 assert(!manifest.files.some(e=>/^(?:dist\/(?:art-review|art-delivery)\/|server\/package-lock\.json$)/i.test(e.path)))
 const expected=new Map()
 for(const e of manifest.files){
  assert(validRel(e.path)&&!expected.has(e.path.toLowerCase()))
  expected.set(e.path.toLowerCase(),e)
 }
 let visited=0
 async function descend(d,sub=''){
  assert.equal(cmp(await realpath(d)),cmp(d))
  for(const ent of await readdir(d,{withFileTypes:true})){
   const r=sub+ent.name,f=path.join(d,ent.name)
   if(r==='release-manifest.json'){assert(ent.isFile());continue}
   assert(validRel(r)&&!ent.isSymbolicLink())
   if(ent.isDirectory()){await descend(f,r+'/');continue}
   const v=expected.get(r.toLowerCase());assert(ent.isFile()&&v&&v.path===r,'unexpected tree entry '+r)
   assert.equal(cmp(await realpath(f)),cmp(f))
   const b=await readFile(f);assert.equal(b.length,v.size);assert.equal(sha(b),v.sha256,'file changed '+r);visited++
  }
 }
 await descend(root);assert.equal(visited,expected.size)
 return manifest
}
async function start(id,root,hash) {
 root=path.resolve(root)
 const manifest=await verifySlot(root,hash)
 const dbPath=path.join(pair,'fixture-'+id+'.sqlite')
 const cp=spawn(process.execPath,['qa-loopback-launch.mjs'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{
  SystemRoot:process.env.SystemRoot,windir:process.env.windir,PATH:process.env.PATH,NODE_ENV:'production',
  PET_GARDEN_DB:dbPath,ADMIN_USERNAME:'qa-'+id.toLowerCase(),ADMIN_PASSWORD:randomBytes(24).toString('hex'),
  PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),
 }})
 children.push(cp)
 let stderr=''
 cp.stderr.on('data',b=>{stderr=(stderr+String(b)).slice(-1400)})
 const port=await new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('child '+id+' startup timeout')),10000)
  cp.once('exit',code=>{clearTimeout(t);reject(Error('child '+id+' startup exit '+code+' '+stderr))})
  cp.once('error',e=>{clearTimeout(t);reject(e)})
  createInterface({input:cp.stdout}).on('line',s=>{
   const m=/^STAGED_RC_PORT (\d+) 127\.0\.0\.1$/.exec(s)
   if(m){clearTimeout(t);resolve(Number(m[1]))}
  })
 })
 assert((await lstat(dbPath)).isFile())
 const publicFiles=manifest.files.filter(e=>e.path.startsWith('dist/'))
 const byUrl=new Map(publicFiles.map(e=>['/pet-garden/'+e.path.slice(5),e]))
 const index=byUrl.get('/pet-garden/index.html');assert(index)
 byUrl.set('/pet-garden/',index)
 stored.set(id,{id,root,hash,manifest,index,dbPath,publicFiles,byUrl,port})
}
async function router(pinned) {
 const s=createServer(async(req,res)=>{
  try{
   const id=pinned??await current(), slot=stored.get(id)
   const send=(status,type,data)=>res.writeHead(status,{'content-type':type,'x-qa-release':id}).end(data)
   const entry=slot.byUrl.get(req.url)
   if(entry)return send(200,types.get(path.extname(entry.path)),await readFile(path.join(slot.root,entry.path)))
   if(!apiPaths.includes(req.url))return send(404,'application/json','{"error":"fixture path not allowed"}')
   if(!pinned&&stableFault===id&&req.url==='/api/health')return send(503,'application/json','{"status":"injected stable fault"}')
   const r=await fetch('http://127.0.0.1:'+slot.port+req.url,{signal:AbortSignal.timeout(2500),redirect:'error'})
   return send(r.status,r.headers.get('content-type')||'application/octet-stream',Buffer.from(await r.arrayBuffer()))
  }catch{return res.writeHead(502).end()}
 })
 s.listen(0,'127.0.0.1');await once(s,'listening');servers.push(s)
 return 'http://127.0.0.1:'+s.address().port
}
async function health(base,slotId,{full=false}={}){
 const slot=stored.get(slotId)
 async function get(pathname){
  const r=await fetch(base+pathname,{signal:AbortSignal.timeout(4500),redirect:'error'})
  assert.equal(r.headers.get('x-qa-release'),slotId,'stable router served wrong slot')
  if(r.status!==200)throw Object.assign(Error('HTTP '+r.status+' '+pathname),{status:r.status})
  return r
 }
 const first=await get('/pet-garden/');assert.equal(first.headers.get('content-type'),'text/html')
 const body=Buffer.from(await first.arrayBuffer());assert.equal(sha(body),slot.index.sha256)
 for(const name of apiPaths){
  const a=await get(name);assert.match(a.headers.get('content-type'),/^application\/json/)
  const j=await a.json()
  if(name.endsWith('health'))assert.equal(j.status,'ok')
  else if(name.endsWith('config'))assert(j.tiers.length>0&&j.economy&&j.rankings.length>0)
  else assert(Array.isArray(j.items))
 }
 if(full)for(let i=0;i<slot.publicFiles.length;i+=8){
  await Promise.all(slot.publicFiles.slice(i,i+8).map(async e=>{
   const r=await get('/pet-garden/'+e.path.slice(5));assert.equal(r.headers.get('content-type'),types.get(path.extname(e.path)));assert.equal(sha(Buffer.from(await r.arrayBuffer())),e.sha256)
  }))
 }
}
try{
 await start('A',args[0],args[1]);await start('B',args[2],args[3])
 const A=stored.get('A'),B=stored.get('B')
 assert.notEqual(A.hash.toLowerCase(),B.hash.toLowerCase());assert.notEqual(A.index.sha256,B.index.sha256);assert.notEqual(A.port,B.port);assert.notEqual(A.dbPath,B.dbPath)
 const stable=await router(), probeB=await router('B')
 await health(stable,'A',{full:true})
 await health(probeB,'B',{full:true})
 assert.equal(await current(),'A')
 await choose('B');assert.equal(await current(),'B')
 await health(stable,'B')
 stableFault='B'
 await assert.rejects(health(stable,'B'),{status:503})
 await choose('A')
 const bytesAfter=await verifySlot(A.root,A.hash)
 assert.equal(bytesAfter.files.length,A.manifest.files.length)
 await health(stable,'A',{full:true})
 assert.equal(await current(),'A')
 await verifySlot(B.root,B.hash)
 console.log(JSON.stringify({workspace:pair,manifestA:A.hash,manifestB:B.hash,indexA:A.index.sha256,indexB:B.index.sha256,filesA:A.manifest.files.length,filesB:B.manifest.files.length,publicA:A.publicFiles.length,publicB:B.publicFiles.length,dbSeparate:true,forcedPostSwitchB503:true,verifiedFullAAfterRestore:true,pointer:'A',realWindowsCopiedPackages:true}))
}finally{
 for(const s of servers){s.closeAllConnections();await new Promise(resolve=>s.close(resolve))}
 for(const cp of children){if(cp.exitCode===null){cp.kill();await once(cp,'exit').catch(()=>{})}}
}
