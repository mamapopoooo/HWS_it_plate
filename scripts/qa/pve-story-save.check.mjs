import { zhangeBossPractice } from "./pve-story-zhange-practice.fixture.mjs"
import assert from 'node:assert/strict'
import { kunlunBossPractice } from './pve-story-kunlun-practice.fixture.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { openStorySave, validStorySlot } from './pve-story-save.mjs'
import { createStorySlice } from './pve-story-slice.mjs'

assert.equal(process.platform,'win32')
const entry=fileURLToPath(new URL('./pve-story-slice.mjs',import.meta.url))
const env={...process.env,NODE_ENV:'development'}
const args=slot=>[entry,'--play','--save-slot='+slot]
const slot=randomUUID(), invalidSlot=randomUUID(), legacySlot=randomUUID(), invalidLegacySlot=randomUUID(), legacyChapterSlot=randomUUID()
const folder=join(realpathSync(tmpdir()),'mojing-pve-story-qa-v1')
const fileFor=id=>join(folder,id+'.sqlite')
if(process.argv[2]==='--write-v1-fixture'){
 const [, , , id, count]=process.argv
 assert(validStorySlot(id));assert(/^[0-4]$/.test(count))
 mkdirSync(folder,{recursive:true})
 writeFileSync(fileFor(id),'',{flag:'wx'})
 const old=new DatabaseSync(fileFor(id))
 old.exec("PRAGMA application_id=0x4d4f5056; PRAGMA user_version=1; CREATE TABLE qa_story_progress(fixture TEXT PRIMARY KEY, cleared INTEGER NOT NULL CHECK(cleared>=0)) STRICT")
 old.prepare('INSERT INTO qa_story_progress VALUES(?,?)').run('mojing-standalone-story-qa-v1',Number(count))
 old.close()
 process.exit(0)
}
function legacy(id,count){
 const written=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--write-v1-fixture',id,String(count)],{env,encoding:'utf8',timeout:10000,windowsHide:true})
 assert.equal(written.status,0,written.stderr)
}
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
 return {id:room.id,round:room.round,choices:kunlunBossPractice(room)??zhangeBossPractice(room)??room.state.pets.filter(x=>x.side==='player'&&x.hp).map(x=>({actor:x.id,move:'hit',target}))}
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
 await post(a,'start',{stage:'story-boss'},400)
 const newChapterStages=['story-focus','story-ward','story-heal']
 for(const id of newChapterStages)assert.deepEqual((await win(a,id)).reward,{coin:10,xp:15})
 const boss=await win(a,'story-boss')
 assert.deepEqual(boss.reward,{coin:20,xp:30})
 const {room}=await post(a,'start',{stage:'tower-1'})
 const old=choose(room)
 await post(a,'turn',old)
 assert.equal((await read(a)).coin,60)
 await close(a)
 const b=await launch(args(slot))
 const restored=await read(b)
 assert.equal(restored.room,null,'unsettled fights do not persist')
 assert.equal(restored.coin,60)
 assert.deepEqual(restored.roster.map(x=>x.xp),[90,90,90])
 assert.deepEqual(restored.map.filter(x=>!x.id.startsWith('zhange-')&&(!x.id.startsWith('tower-')||x.id==='tower-1')).map(x=>[x.unlocked,x.cleared]),[...[1,2,3,4,5].map(()=>[true,true]),[true,false]])
 assert.deepEqual(restored.map.filter(x=>x.id.startsWith('zhange-')).map(x=>[x.unlocked,x.cleared]),[[true,false],[false,false],[false,false],[false,false],[false,false]])
 assert(restored.map.filter(x=>x.id.startsWith('tower-')&&x.id!=='tower-1').every(x=>!x.unlocked&&!x.cleared))
 await post(b,'turn',old,400)
 assert.equal((await win(b,'story-boss')).reward,null)
 const c=await launch(args(slot))
 const towerRaces=await Promise.all([win(b,'tower-1'),win(c,'tower-1')])
 assert.deepEqual(towerRaces.flatMap(r=>r.reward?[r.reward]:[]),[{coin:5,xp:15}])
 assert.deepEqual((await read(b)).roster.map(x=>x.xp),[105,105,105])
 assert.equal((await read(c)).coin,65)
 assert.equal((await win(c,'tower-1')).reward,null)
 await close(b);await close(c)
 const d=await launch(args(slot))
 assert.equal((await read(d)).coin,65)
 assert.deepEqual((await read(d)).roster.map(x=>x.xp),[105,105,105])
 assert.equal((await read(d)).room,null)
 await close(d)
 legacy(legacySlot,3)
 const [inherited, otherReader]=await Promise.all([launch(args(legacySlot)),launch(args(legacySlot))])
 assert.equal((await read(inherited)).coin,35)
 assert.deepEqual((await read(inherited)).roster.map(x=>x.xp),[60,60,60])
 assert.deepEqual((await read(inherited)).map.filter(x=>x.cleared).map(x=>x.id),['story-1','story-boss','tower-1'])
 assert.equal((await win(inherited,'story-boss')).reward,null)
 assert.equal((await read(otherReader)).coin,35); await close(otherReader); await close(inherited)
 // New map inserted a stage and changed old prices; receipts, not current catalog prices, own past rewards.
 process.env.NODE_ENV='development'
 const ledger=openStorySave(legacySlot)
 try{
  const history=ledger.read().map(({stage,coin,xp})=>[stage,coin,xp])
  assert.deepEqual(history,[['story-1',10,15],['story-boss',20,30],['tower-1',5,15]])
  const stage=(id,coin,xp)=>({id,label:id,coin,xp,enemies:[5,5,5]})
  const newMap=[stage('story-1',999,999),stage('story-inserted',7,9),stage('story-boss',999,999),stage('tower-1',999,999)]
  const story=createStorySlice(ledger,newMap)
  assert.equal(story.view().coin,35)
  assert.deepEqual(story.view().map.map(x=>[x.id,x.unlocked,x.cleared]),
   [['story-1',true,true],['story-inserted',true,false],['story-boss',true,true],['tower-1',true,true]])
  const finish=id=>{
   let {room}=story.start(id)
   for(let i=0;i<12&&!room.result;i++)({room}=story.turn(choose(room)))
   assert.equal(room.result,'win')
   return room.reward
  }
  assert.equal(finish('story-1'),null)
  assert.deepEqual(finish('story-inserted'),{coin:7,xp:9})
  assert.equal(finish('story-inserted'),null)
  assert.equal(finish('tower-1'),null)
  assert.equal(story.view().coin,42)
  assert.deepEqual(story.view().roster.map(x=>x.xp),[69,69,69])
 }finally{ledger.close()}
 const upgraded=await launch(args(legacySlot))
 assert.equal((await read(upgraded)).coin,42)
 assert.deepEqual((await read(upgraded)).roster.map(x=>x.xp),[69,69,69])
 await close(upgraded)
 legacy(legacyChapterSlot,3)
 const returning=await launch(args(legacyChapterSlot))
 assert.equal((await read(returning)).coin,35)
 for(const id of newChapterStages)assert.deepEqual((await win(returning,id)).reward,{coin:10,xp:15})
 assert.equal((await win(returning,'story-boss')).reward,null)
 assert.equal((await win(returning,'tower-1')).reward,null)
 assert.equal((await read(returning)).coin,65)
 assert.deepEqual((await read(returning)).roster.map(x=>x.xp),[105,105,105])
 const zhange=(await read(returning)).map.filter(x=>x.id.startsWith('zhange-'))
 assert(zhange[0].unlocked&&zhange.every(x=>!x.cleared))
 for(const level of zhange)await win(returning,level.id)
 assert.equal((await read(returning)).coin,125)
 assert.deepEqual((await read(returning)).roster.map(x=>x.xp),[195,195,195])
 await close(returning)
 const chapterTwoCold=await launch(args(legacyChapterSlot))
 assert.equal((await win(chapterTwoCold,'zhange-boss')).reward,null)
 assert.equal((await read(chapterTwoCold)).coin,125)
 await close(chapterTwoCold)
 legacy(invalidLegacySlot,4)
 const badLegacy=readFileSync(fileFor(invalidLegacySlot))
 fails(args(invalidLegacySlot));assert.deepEqual(readFileSync(fileFor(invalidLegacySlot)),badLegacy)
 // Format mismatch and different QA identity both fail closed without changing file bytes.
 const wrongDb=new DatabaseSync(fileFor(slot))
 wrongDb.prepare('UPDATE qa_story_identity SET fixture=?').run('wrong-qa-identity')
 wrongDb.close()
 const wrong=readFileSync(fileFor(slot))
 fails(args(slot));assert.deepEqual(readFileSync(fileFor(slot)),wrong)
 const corrupt=Buffer.from('NOT A QA SAVE','utf8')
 writeFileSync(fileFor(invalidSlot),corrupt,{flag:'wx'})
 fails(args(invalidSlot));assert.deepEqual(readFileSync(fileFor(invalidSlot)),corrupt)
 console.log('PASS Windows independent processes: clears, 65 QA coins, 105 XP each, old receipts preserved and no duplicate; v1 receipt migration and inserted/repriced catalog; invalid format/identity rejected unchanged')
}finally{
 for(const worker of [...workers])await close({worker})
 for(const id of [slot,invalidSlot,legacySlot,invalidLegacySlot,legacyChapterSlot])if(existsSync(fileFor(id)))unlinkSync(fileFor(id))
}
