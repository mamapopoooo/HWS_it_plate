// Windows Node.js 22: node verify-pve-cross-build.mjs --run-qa "<old archive>" "<new archive>" "<other archive>"
// Only trusted offline PvE archives; no browser. A disposable synthetic save is shared across child processes.
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {mkdtempSync,realpathSync,rmSync,mkdirSync,readFileSync,writeFileSync,lstatSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
assert.equal(process.platform,'win32')
const file='mojing-pve-story-qa-v1'
const marker='mojing-cross-build-'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const entryRel='scripts/qa/pve-story-slice.mjs'
function approve(directory){
 const root=realpathSync(directory)
 assert(lstatSync(root).isDirectory())
 const manifestPath=join(root,'manifest.json')
 assert.equal(realpathSync(manifestPath),manifestPath)
 const manifest=JSON.parse(readFileSync(manifestPath,'utf8'))
 assert.match(manifest.commit,/^[a-f0-9]{40}$/)
 assert.match(manifest.scope,/Windows localhost PvE playtest; synthetic only/i)
 assert(Array.isArray(manifest.files)&&manifest.files.length<=64)
 const seen=new Set()
 for(const row of manifest.files){
  const rel=row.path
  assert(typeof rel==='string'&&rel.split('/').every(part=>/^[a-zA-Z0-9_.-]+$/.test(part)&&part!=='.'&&part!=='..'))
  assert(!seen.has(rel.toLowerCase()));seen.add(rel.toLowerCase())
  assert(Number.isSafeInteger(row.bytes)&&row.bytes>=0&&row.bytes<=20*1024*1024)
  assert.match(row.sha256,/^[a-f0-9]{64}$/)
  const path=join(root,...rel.split('/'));assert.equal(realpathSync(path),path)
  const item=lstatSync(path);assert(item.isFile()&&!item.isSymbolicLink())
  assert.equal(item.size,row.bytes)
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),row.sha256)
 }
 for(const rel of [entryRel,'scripts/qa/pve-story-save.mjs'])assert(seen.has(rel))
 return {root,commit:manifest.commit,entry:join(root,...entryRel.split('/'))}
}
if(process.argv[2]==='--child-qa'){
 const [archive,slot,task]=process.argv.slice(3)
 const cwd=realpathSync(process.cwd())
 assert(basename(cwd).startsWith(marker)&&realpathSync(tmpdir())===cwd)
 assert.equal(process.env.TEMP,cwd);assert.equal(process.env.TMP,cwd)
 assert.equal(process.env.NODE_ENV,'development');assert.equal(process.env.PET_GARDEN_DB,':memory:')
 assert.match(slot,uuid);assert(['first','second','reopen','read','damaged'].includes(task))
 const {entry}=approve(archive)
 const {startStorySlice}=await import(pathToFileURL(entry))
 const app=await startStorySlice({enabled:true,saveSlot:slot})
 try{
  assert.equal(new URL(app.url).hostname,'127.0.0.1')
  const call=async(path,body)=>{
   const r=await fetch(app.url+path,{signal:AbortSignal.timeout(5000),method:body?'POST':'GET',
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
   assert.equal(r.status,200)
   return r.json()
  }
  const win=async stage=>{
   let {room}=await call('/start',{stage})
   for(let i=0;i<12&&!room.result;i++){
    const target=room.state.pets.find(x=>x.side==='enemy'&&x.hp>0)?.id
    const choices=room.state.pets.filter(x=>x.side==='player'&&x.hp>0).map(x=>({actor:x.id,move:'hit',target}))
    ;({room}=await call('/turn',{id:room.id,round:room.round,choices}))
   }
   assert.equal(room.result,'win')
   return room.reward
  }
  const check=async coin=>{
   const s=await call('/state');assert.equal(s.coin,coin);assert.equal(s.saved,true)
   assert(s.roster.every(p=>p.xp===coin*1.5))
   assert.equal(s.map.find(x=>x.id==='story-1').cleared,coin>0)
   assert.equal(s.map.find(x=>x.id==='story-focus').cleared,coin===20)
  }
  if(task==='first'){await check(0);assert.deepEqual(await win('story-1'),{coin:10,xp:15});await check(10)}
  else if(task==='second'){await check(10);assert.deepEqual(await win('story-focus'),{coin:10,xp:15});await check(20)}
  else if(task==='reopen'){await check(20);assert.equal(await win('story-1'),null);await check(20)}
  else if(task==='read'){await check(20)}
  else throw Error('invalid fixture accepted')
 }finally{await app.close()}
}else{
 assert(process.argv[2]==='--run-qa'&&process.argv.length===6,'Usage: node verify-pve-cross-build.mjs --run-qa "<old archive>" "<new archive>" "<other archive>"')
 const archives=process.argv.slice(3).map(approve)
 assert.equal(new Set(archives.map(x=>x.commit)).size,3)
 const base=realpathSync(tmpdir()), root=mkdtempSync(join(base,marker)), identity=lstatSync(root)
 const slot=randomUUID(), bad=randomUUID()
 assert.notEqual(slot,bad)
 const inherited=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(?:systemroot|windir|comspec|path|pathext|systemdrive)$/i.test(key)))
 const run=(version,task,id=slot)=>spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child-qa',archives[version].root,id,task],{
  env:{...inherited,NODE_ENV:'development',TEMP:root,TMP:root,PET_GARDEN_DB:':memory:'},cwd:root,
  windowsHide:true,encoding:'utf8',timeout:25000})
 try{
  for(const [version,task] of [[0,'first'],[1,'second'],[0,'reopen'],[2,'read']]){
   const r=run(version,task);assert.equal(r.status,0,r.stderr||r.error?.message)
  }
  const folder=join(root,file);assert.equal(dirname(realpathSync(folder)),root)
  const broken=join(folder,bad+'.sqlite')
  writeFileSync(broken,'irreparably synthetic bad SQLite fixture',{flag:'wx'})
  const hash=()=>createHash('sha256').update(readFileSync(broken)).digest('hex')
  const before=hash()
  for(let v=0;v<3;v++){
   const r=run(v,'damaged',bad);assert.equal(r.status,1,r.stderr)
   assert.match(r.stderr,/INVALID_STORY_SAVE/)
   assert.equal(hash(),before)
  }
  console.log('PASS cold three-build PvE save: old/new/old awards and replay; third build reads both; invalid fixture unchanged after three rejected starts.')
 }finally{
  const resolved=realpathSync(root);assert.equal(dirname(resolved),base)
  assert.equal(resolved,root);assert(basename(resolved).startsWith(marker))
  const atCleanup=lstatSync(resolved)
  assert(!atCleanup.isSymbolicLink());assert.equal(atCleanup.dev,identity.dev);assert.equal(atCleanup.ino,identity.ino)
  rmSync(resolved,{recursive:true,force:true})
 }
}
