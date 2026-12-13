
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { promote } from './win-release-rollback.mjs'

const sha = s => createHash('sha256').update(s).digest('hex')
async function setup(t) {
  const root=await mkdtemp(path.join(tmpdir(),'mojing-local-release-fixture-'))
  const pointer=path.join(root,'current.txt')
  const current=async()=> (await readFile(pointer,'utf8')).trim()
  await writeFile(pointer,'A\n')
  const hashes={}, bad=new Set()
  for (const id of ['A','B']) {
    const files={
      'dist/index.html':'<!doctype html><script type="module" src="/pet-garden/assets/index-'+id+'.js"></script>',
      ['dist/assets/index-'+id+'.js']:'console.log("release '+id+'")',
      'backend/build.txt':'synthetic backend '+id,
    }
    const dir=path.join(root,'releases',id)
    for(const [rel,text] of Object.entries(files)){
      const f=path.join(dir,rel);await mkdir(path.dirname(f),{recursive:true});await writeFile(f,text)
    }
    const manifest={releaseId:id,files:Object.entries(files).map(([path,text])=>({path,sha256:sha(text)}))}
    await writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest))
    hashes[id]=manifest.files.map(x=>x.sha256)
  }
  async function listener(which) {
    const s=createServer(async(req,res)=>{
      try {
        const id=which??await current()
        const dir=path.join(root,'releases',id)
        const send=(type,body,status=200)=>res.writeHead(status,{'content-type':type,'x-release-id':id}).end(body)
        const u=req.url
        if (u==='/pet-garden/')return send('text/html',await readFile(path.join(dir,'dist/index.html')))
        if (u==='/pet-garden/assets/index-'+id+'.js')return send('text/javascript',await readFile(path.join(dir,'dist/assets/index-'+id+'.js')))
        if (u==='/api/health')return send('application/json',JSON.stringify({status:bad.has(id)?'broken':'ok'}),bad.has(id)?500:200)
        if (u==='/api/v3/config')return send('application/json',JSON.stringify({tiers:[],economy:{}}))
        send('text/plain','not found',404)
      } catch { res.writeHead(500).end() }
    })
    await new Promise((resolve,reject)=>s.once('error',reject).listen(0,'127.0.0.1',resolve))
    t.after(()=>{s.closeAllConnections(); return new Promise(resolve=>s.close(resolve))})
    return 'http://127.0.0.1:'+s.address().port
  }
  const stableOrigin=await listener(), b=await listener('B')
  return {p:{root,candidate:'B',slotOrigins:{B:b},stableOrigin},current,bad,hashes}
}
test('verified package is promoted through stable frontend and API',async t=>{
  const {p,current}=await setup(t);assert.deepEqual(await promote(p),{status:'promoted',current:'B',previous:'A'});assert.equal(await current(),'B')
})
test('bad artifact or pre-switch candidate health leaves A alive',async t=>{
  const {p,current,bad}=await setup(t)
  bad.add('B');await assert.rejects(promote(p),/HTTP/);assert.equal(await current(),'A')
  await writeFile(path.join(p.root,'releases','B','backend','build.txt'),'corrupted')
  await assert.rejects(promote(p),/hash mismatch/);assert.equal(await current(),'A')
  assert.equal((await fetch(p.stableOrigin+'/api/health')).headers.get('x-release-id'),'A')
})
test('post-switch failure recovers A and rechecks stable frontend + API',async t=>{
  const {p,current,bad}=await setup(t)
  const receipt=await promote({...p,onSwitch:async id=>{assert.equal(await current(),'B');bad.add(id)}})
  assert.equal(receipt.status,'rolled-back'); assert.equal(receipt.current,'A');assert.equal(await current(),'A')
  assert.equal((await fetch(p.stableOrigin+'/api/health')).headers.get('x-release-id'),'A')
  assert.equal((await readFile(path.join(p.root,'releases','B','backend','build.txt'),'utf8')),'synthetic backend B')
})
test('non-loopback target and equivalent-path aliases are refused without changing A',async t=>{
  const {p,current}=await setup(t)
  await assert.rejects(promote({...p,stableOrigin:'https://example.com'}),/loopback/)
  await assert.rejects(promote({...p,candidate:'../B'}),/invalid release/)
  assert.equal(await current(),'A')
})
