
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {copyFile,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {promote,probe,verifyPackage} from './win-release-rollback.mjs'
assert.equal(process.platform,'win32','This rehearsal is Windows-only');
assert.equal(process.argv.length,4,'Usage: node scripts/qa/verify-real-ab.mjs <old candidate checkout> <new candidate checkout>');
const root=await mkdtemp(path.join(tmpdir(),'mojing-true-ab-window-')), ptr=path.join(root,'current.txt')
await writeFile(ptr,'A\n')
const current=async()=> (await readFile(ptr,'utf8')).trim()
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const clients=new Map(), children=[],servers=[]
try{
 await slot('A',path.resolve(process.argv[2]))
 await slot('B',path.resolve(process.argv[3]))
 assert.notEqual(clients.get('A').manifest.files[0].sha256,clients.get('B').manifest.files[0].sha256)
 let bad
 async function gateway(fixed) {
  const server=createServer(async(req,res)=>{
   try{
    const id=fixed??await current(),info=clients.get(id)
    const send=(status,mime,body)=>res.writeHead(status,{'content-type':mime,'x-release-id':id}).end(body)
    if(req.url==='/api/health'&&id===bad)return send(503,'application/json','{"status":"fault-injected"}')
    const file=info.routes.get(req.url)
    if(file)return send(200,file.type,await readFile(file.path))
    if(!['/api/health','/api/v3/config'].includes(req.url))return send(404,'text/plain','not found')
    const r=await fetch('http://127.0.0.1:'+info.apiPort+req.url,{redirect:'error',signal:AbortSignal.timeout(2000)})
    return send(r.status,r.headers.get('content-type')??'',Buffer.from(await r.arrayBuffer()))
   }catch{return res.writeHead(502).end()}
  })
  servers.push(server);server.listen(0,'127.0.0.1');await once(server,'listening')
  return 'http://127.0.0.1:'+server.address().port
 }
 const stable=await gateway(), b=await gateway('B'), a=await gateway('A')
 const candidate={root,candidate:'B',slotOrigins:{B:b},stableOrigin:stable,timeout:3000}
 bad='B'
 await assert.rejects(promote(candidate),/HTTP/);assert.equal(await current(),'A')
 bad=undefined
 const result=await promote({...candidate,onSwitch:async id=>{assert.equal(await current(),'B');bad=id}})
 assert.equal(result.status,'rolled-back');assert.equal(await current(),'A')
 await probe(stable,'A',await verifyPackage(root,'A'),3000)
 bad=undefined
 assert.equal((await promote(candidate)).status,'promoted');assert.equal(await current(),'B')
 assert.equal((await promote({...candidate,candidate:'A',slotOrigins:{A:a}})).status,'promoted')
 assert.equal(await current(),'A')
 for(const id of ['A','B']){
  const info=clients.get(id);console.log(id+' index '+info.manifest.files[0].sha256+' assets='+ (info.routes.size-1))
 }
 console.log('Windows actual A/B built entries + real APIs: failed preflight leaves A, failed stable B restores verified A, B healthy promotes, then A healthy promotes back.')
 console.log('Scope: entry CSS/JS and actual API health/config; not full package manifests or shared DB migration.')
} catch(e){console.error(e.message);process.exitCode=1}
finally{
 for(const s of servers){s.closeAllConnections();await new Promise(resolve=>s.close(resolve))}
 for(const cp of children){if(cp.exitCode===null){cp.kill();await once(cp,'exit').catch(()=>{})}}
}
async function slot(id,src){
 const dir=path.join(root,'releases',id),routes=new Map(),manifest={releaseId:id,files:[]}
 const staged=async (rel,p,mime,u)=>{
  const f=path.join(dir,rel);await mkdir(path.dirname(f),{recursive:true});await copyFile(p,f)
  const sha256=sha(await readFile(f));manifest.files.push({path:rel,sha256})
  if(u)routes.set(u,{type:mime,path:f})
 }
 const indexSrc=path.join(src,'dist/index.html')
 await staged('dist/index.html',indexSrc,'text/html','/pet-garden/')
 const index=await readFile(indexSrc,'utf8')
 const assets=[...index.matchAll(/(?:src|href)=["']\/pet-garden\/(assets\/[A-Za-z0-9_.-]+\.(?:js|css))["']/g)].map(x=>x[1])
 assert(assets.length>=2);for(const r of new Set(assets))await staged('dist/'+r,path.join(src,'dist',r),r.endsWith('.js')?'text/javascript':'text/css','/pet-garden/'+r)
 const main=path.join(src,'server/index.js')
 await staged('backend/index.js',main)
 await writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest))
 const loader=path.join(root,'launch-'+id+'.mjs');
 await writeFile(loader,'import http from "node:http";const listen=http.Server.prototype.listen;http.Server.prototype.listen=function(port,...args){if(typeof port!=="number"||args.length!==1||typeof args[0]!=="function") throw Error("unexpected listen contract");http.Server.prototype.listen=listen;this.once("listening",()=>console.log("MOJING_QA_LISTEN "+this.address().port+" "+this.address().address));return listen.call(this,0,"127.0.0.1",args[0])};await import('+JSON.stringify(pathToFileURL(main).href)+');\n')
 const cp=spawn(process.execPath,[loader],{cwd:src,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{
  SystemRoot:process.env.SystemRoot,windir:process.env.windir,PATH:process.env.PATH,
  PET_GARDEN_DB:path.join(root,'synthetic-'+id+'.db'),ADMIN_USERNAME:'qa-release-fixture',ADMIN_PASSWORD:randomBytes(18).toString('hex'),
 }});
 children.push(cp)
 const lines=createInterface({input:cp.stdout})
 const apiPort=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Timeout starting '+id)),8000)
  cp.once('exit',code=>{clearTimeout(timer);reject(Error('RC '+id+' exited before stage, code '+code))})
  cp.once('error',e=>{clearTimeout(timer);reject(e)})
  lines.on('line',line=>{const m=/^MOJING_QA_LISTEN (\d+) 127\.0\.0\.1$/.exec(line);if(m){clearTimeout(timer);resolve(Number(m[1]))}})
 })
 assert.equal(sha(await readFile(main)),manifest.files.at(-1).sha256)
 clients.set(id,{src,routes,manifest,apiPort})
}
