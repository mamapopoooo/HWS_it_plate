import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { join } from 'node:path'

const [major,minor]=process.versions.node.split('.').map(Number)
if(process.platform!=='win32'||major<22||(major===22&&minor<13))throw Error('Windows Node 22.13 or newer is required')
process.env.NODE_ENV='development'
const [{startStorySlice},{validStorySlot}]=await Promise.all([import('./pve-story-slice.mjs'),import('./pve-story-save.mjs')])
const args=process.argv.slice(2)
if(args.length>1||args.some(arg=>arg!=='--check'&&arg!=='--new-save'&&
 !(arg.startsWith('--save-slot=')&&validStorySlot(arg.slice(12)))))throw Error('Usage: Launch-PvE.cmd [--check|--new-save|--save-slot=UUID]')
const saveSlot=args[0]==='--new-save'?randomUUID():args[0]?.startsWith('--save-slot=')?args[0].slice(12):undefined
const app=await startStorySlice({enabled:true,saveSlot})
if(args[0]==='--check'){
 try{
  assert.match(app.url,/^http:\/\/127\.0\.0\.1:\d+$/)
  const root=await fetch(app.url)
  assert.equal(root.status,200);assert.match(await root.text(),/chapter-archive/)
  const state=await fetch(app.url+'/state').then(r=>{assert.equal(r.status,200);return r.json()})
  assert.equal(state.map.length,20);assert.equal(state.map.filter(x=>x.unlocked).length,1)
  assert.equal(state.coin,0);assert.equal(state.saved,false)
  assert.deepEqual(state.roster.map(p=>p.xp),[0,0,0])
  const files=['kunlun-gate','kunlun-seal-wind-pass','tower-battle','guanshan-mid-cloister','zhange-battle','pet-chiru-form1','pet-zheng-form1','pet-luwu-form1','zhujiajiao-huitangzong','stonefoe','windfoe','bossfoe']
  for(const f of files){
   const r=await fetch(app.url+'/art/'+f+'.webp');assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/webp')
   assert.equal(Buffer.from(await r.arrayBuffer()).subarray(8,12).toString(),'WEBP')
  }
  assert.equal((await fetch(app.url+'/api/config')).status,404)
  console.log('PASS Windows standalone PvE: 20 stages, twelve local assets, clean memory, no platform backend')
 }finally{await app.close()}
}else{
 console.log('墨境本机试玩（测试档，不是正式站）：'+app.url)
 if(saveSlot)console.log('续玩：Launch-PvE.cmd --save-slot='+saveSlot)
 console.log('正在打开浏览器。若没有新页面，请手动打开上面的本机地址。Ctrl+C 退出。')
 // Only open the loopback URL returned by our own stage server; do not run a shell.
 assert.match(app.url,/^http:\/\/127\.0\.0\.1:\d+$/)
 const systemOpener=join(process.env.SystemRoot??'C:\\Windows','System32','rundll32.exe')
 execFile(systemOpener,['url.dll,FileProtocolHandler',app.url],{windowsHide:true,timeout:10_000},error=>{
  if(error)console.error('无法自动打开浏览器，请手动打开：'+app.url)
 })
}
