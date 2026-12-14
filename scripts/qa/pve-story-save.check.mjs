import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

assert.equal(process.platform,'win32')
const entry=fileURLToPath(new URL('./pve-story-slice.mjs',import.meta.url))
const env={...process.env,NODE_ENV:'development'}
const args=slot=>[entry,'--play','--save-slot='+slot]
const slot=randomUUID(), invalidSlot=randomUUID()
const folder=join(realpathSync(tmpdir()),'mojing-pve-story-qa-v1')
const fileFor=id=>join(folder,id+'.sqlite')
const workers=new Set()
async function launch(params){
 const worker=spawn(process.execPath,params,{env,windowsHide:true,stdio:['ignore','pipe','pipe']})
 workers.add(worker)
 let out='',err=''
 worker.stderr.on('data',s=>{err+=s})
 const url=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('no service URL')),10000)
  worker.once('exit',code=>{clearTimeout(timeout);reject(Error('service exit '+code+' '+err))})
  worker.once('error',e=>{clearTimeout(timeout);reject(e)})
  worker.stdout.on('data',s=>{
   out+=s
   const url=/http:\/\/127\.0\.0\.1:\d+(?=\r?\n)/.exec(out)?.[0]
   if(url){clearTimeout(timeout);resolve(url)}
  })
 })
 return {worker,url}
}
async function close(app){
 if(app.worker.exitCode===null&&app.worker.signalCode===null){
  const exit=once(app.worker,'exit');app.worker.kill();await exit
 }
 workers.delete(app.worker)
}
const read=app=>fetch(app.url+'/state').then(r=>r.json())
const post=async(app,route,data,status=200)=>{
 const r=await fetch(app.url+'/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 assert.equal(r.status,status,await r.clone().text())
 return r.json()
}
const choose=room=>{
 const target=room.state.pets.find(x=>x.side==='enemy'&&x.hp).id
 return {id:room.id,round:room.round,choices:room.state.pets.filter(x=>x.side==='player'&&x.hp).map(x=>({actor:x.id,move:'hit',target}))}
}
async function win(app,id){
 let {room}=await post(app,'start',{stage:id})
 for(let i=0;i<12&&!room.result;i++)({room}=await post(app,'turn',choose(room)))
 assert.equal(room.result,'win')
 return room
}
function fails(params,expected=/INVALID_STORY_SAVE/,options={}){
 const out=spawnSync(process.execPath,params,{env,windowsHide:true,timeout:10000,encoding:'utf8',...options})
 assert.ok(out.status!==0&&!out.error)
 assert.match(out.stderr,expected)
}
try{
 fails(args('..\\some-existing-db'))
 fails(args(slot),/Windows/, {env:{...env,NODE_ENV:'production'}})
 assert(!existsSync(fileFor(slot)))
 const local=await launch([entry,'--play'])
 assert.equal((await read(local)).saved,false)
 await win(local,'story-1')
 assert.equal((await read(local)).coin,10)
 await close(local)
 const fresh=await launch([entry,'--play'])
 assert.equal((await read(fresh)).coin,0)
 await close(fresh)
 const a=await launch(args(slot))
 assert.equal((await read(a)).saved,true)
 await post(a,'start',{stage:'story-1',account:'official-account'},400)
 await post(a,'start',{stage:'tower-1'},400)
 await win(a,'story-1')
 const boss=await win(a,'story-boss')
 assert.deepEqual(boss.reward,{coin:20,xp:30})
 const {room}=await post(a,'start',{stage:'tower-1'})
 const old=choose(room)
 await post(a,'turn',old)
 assert.equal((await read(a)).coin,30)
 await close(a)
 const b=await launch(args(slot))
 const restored=await read(b)
 assert.equal(restored.room,null,'unsettled fights do not persist')
 assert.equal(restored.coin,30)
 assert.deepEqual(restored.roster.map(x=>x.xp),[45,45,45])
 assert.deepEqual(restored.map.map(x=>[x.unlocked,x.cleared]),[[true,true],[true,true],[true,false]])
 await post(b,'turn',old,400)
 assert.equal((await win(b,'story-boss')).reward,null)
 const c=await launch(args(slot))
 const towerRaces=await Promise.all([win(b,'tower-1'),win(c,'tower-1')])
 assert.deepEqual(towerRaces.flatMap(r=>r.reward?[r.reward]:[]),[{coin:5,xp:15}])
 assert.deepEqual((await read(b)).roster.map(x=>x.xp),[60,60,60])
 assert.equal((await read(c)).coin,35)
 assert.equal((await win(c,'tower-1')).reward,null)
 await close(b);await close(c)
 const d=await launch(args(slot))
 assert.equal((await read(d)).coin,35)
 assert.deepEqual((await read(d)).roster.map(x=>x.xp),[60,60,60])
 assert.equal((await read(d)).room,null)
 await close(d)
 // Format mismatch and different QA identity both fail closed without changing file bytes.
 const wrongDb=new DatabaseSync(fileFor(slot))
 wrongDb.prepare('UPDATE qa_story_progress SET fixture=?').run('wrong-qa-identity')
 wrongDb.close()
 const wrong=readFileSync(fileFor(slot))
 fails(args(slot));assert.deepEqual(readFileSync(fileFor(slot)),wrong)
 const corrupt=Buffer.from('NOT A QA SAVE','utf8')
 writeFileSync(fileFor(invalidSlot),corrupt,{flag:'wx'})
 fails(args(invalidSlot));assert.deepEqual(readFileSync(fileFor(invalidSlot)),corrupt)
 console.log('PASS Windows independent processes: clears, 35 QA coins, 60 XP each, resume and no duplicate; memory default; invalid format/identity rejected unchanged')
}finally{
 for(const worker of [...workers])await close({worker})
 for(const id of [slot,invalidSlot])if(existsSync(fileFor(id)))unlinkSync(fileFor(id))
}
