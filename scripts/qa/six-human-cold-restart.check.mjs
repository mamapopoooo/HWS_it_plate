import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdtempSync,readdirSync,rmdirSync,unlinkSync,writeSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import Database from 'better-sqlite3'
import {openMatchedHumanPvp} from './six-human-match-host.mjs'
import {startHumanPvp} from './six-human-pvp.mjs'

assert.equal(process.platform,'win32')
const accounts=['qa-cold-left','qa-cold-right'], turnMs=4200
const team=account=>[0,1,2].map(i=>account+'-'+i)
const lookup=(account,ids)=>accounts.includes(account)&&JSON.stringify(ids)===JSON.stringify(team(account))?{
 season:'synthetic-season',band:'SILVER',rank:1100,ruleVersion:'synthetic-v1',
 pets:ids.map((id,i)=>({id,template:'template-'+i,profileVersion:'v1',hp:1000,speed:80-i,skills:['hit','ward']}))
}:null
const confirm=(s,requestId)=>({battleId:s.battleId,turn:s.turn,revision:1,requestId})
const draft=(s,count)=>({battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions:[0,1,2].slice(0,count).map(i=>({
 actor:s.side+i,move:'hit',target:(s.side==='player'?'enemy':'player')+i
}))})
const authOnly=s=>{
 assert(!Object.hasOwn(s,'opponentActions'));assert(!Object.hasOwn(s,'options'))
 assert(!Object.hasOwn(s.tie,'seed')||s.outcome!==null)
}
function stopAtCommit(roomFile,phase,intent){
 const original=Database.prototype.transaction
 const park=inTransaction=>{
  writeSync(1,'QA_FAULT_PARKED '+phase+' '+process.pid+' '+Number(inTransaction)+'\n')
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)
 }
 Database.prototype.transaction=function(fn){
  if(resolve(this.name)!==resolve(roomFile))return original.call(this,fn)
  const room=this
  const relevant=args=>args[1]==='confirm'&&args[2]?.requestId===intent.requestId
  const before=phase==='crash-before'
  const native=original.call(room,function(...args){
   const value=fn.apply(this,args)
   if(before&&relevant(args)){
    assert.equal(value.status,200);assert.equal(value.value.seq,intent.turn);assert.equal(room.inTransaction,true)
    park(room.inTransaction)
   }
   return value
  })
  const call=method=>function(...args){
   const value=native[method].apply(this,args)
   if(!before&&relevant(args)){
    assert.equal(value.status,200);assert.equal(value.value.seq,intent.turn);assert.equal(room.inTransaction,false)
    park(room.inTransaction)
   }
   return value
  }
  const wrapped=call('default')
  return Object.assign(wrapped,{default:wrapped,deferred:call('deferred'),immediate:call('immediate'),exclusive:call('exclusive'),database:room})
 }
 return ()=>{Database.prototype.transaction=original}
}

async function run({phase,root,cookies,prior,mode}){
 assert(process.env.NODE_ENV==='development')
 const database=new Database(join(root,'queue.sqlite'))
 const restoreProbe=phase.startsWith('crash-')?stopAtCommit(join(root,prior.battleId+'.sqlite'),phase,prior.bRequest):()=>{}
 const host=openMatchedHumanPvp({enabled:true,db:database,lookup,directory:root,turnMs:mode==='crash'?12000:turnMs})
 const server=await startHumanPvp({enabled:true,accounts,matchService:host,ownTeam:team,
  lookupAccount:header=>accounts[cookies.indexOf(header)]??null})
 const api=async(i,p,body,discard=false)=>{
  const url=new URL('/pvp/'+p,server.origin)
  assert.equal(url.hostname,'127.0.0.1')
  const response=await fetch(url,{method:body===undefined?'GET':'POST',headers:{
    ...(Number.isInteger(i)?{Cookie:cookies[i]}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})
   },body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(3000)})
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  if(discard){await response.body?.cancel();return {status:response.status}}
  return {status:response.status,body:await response.json()}
 }
 const good=async(...args)=>{const r=await api(...args);assert.equal(r.status,200);return r.body}
 const snapshot=async i=>{const s=await good(i,'snapshot');authOnly(s);return s}
 const commits=battleId=>{
  const d=new Database(join(root,battleId+'.sqlite'),{readonly:true,fileMustExist:true})
  try{return d.prepare('SELECT payload FROM round_commits ORDER BY turn').pluck().all().map(JSON.parse)}finally{d.close()}
 }
 try{
  assert.equal((await api(null,'snapshot')).status,401)
  if(phase==='before'){
   assert.equal((await good(0,'queue',{teamPetIds:team(accounts[0])})).status,'waiting')
   assert.equal((await good(1,'queue',{teamPetIds:team(accounts[1])})).status,'matched')
   const a=await snapshot(0), b=await snapshot(1)
   assert.equal(a.battleId,b.battleId);assert.equal(a.deadline,b.deadline);assert.notEqual(a.side,b.side)
   assert.equal((await good(0,'draft',draft(a,3))).revision,1)
   assert.equal((await good(1,'draft',draft(b,mode==='crash'?3:1))).revision,1)
   const aRequest=confirm(a,'cold-round1-left'), aReceipt=await good(0,'confirm',aRequest)
   assert.equal(aReceipt.seq,0)
   const pending=await snapshot(1)
   assert.equal(pending.opponentLocked,true);assert.equal(pending.own.locked,false)
   assert.equal(pending.own.actions.length,mode==='crash'?3:1);assert.equal(pending.last,null)
   return {battleId:a.battleId,deadline:a.deadline,aRequest,aReceipt,bRequest:confirm(b,'crash-round1-right')}
  }
  if(phase==='crash-before'||phase==='crash-after'){
   const r=await api(1,'confirm',prior.bRequest)
   assert.fail('Probe did not hold before HTTP response; status '+r.status)
  }
  if(phase==='inspect-before'){
   const a=await snapshot(0), b=await snapshot(1)
   assert.equal(a.battleId,prior.battleId);assert.equal(b.battleId,prior.battleId)
   assert.equal(a.deadline,prior.deadline);assert.equal(b.deadline,prior.deadline)
   assert.equal(a.own.locked,true);assert.equal(b.own.locked,false)
   assert.equal(a.own.actions.length,3);assert.equal(b.own.actions.length,3)
   assert.equal(b.last,null);assert.equal(commits(prior.battleId).length,0)
   const committed=await good(1,'confirm',prior.bRequest)
   assert.equal(committed.seq,1);assert.deepEqual(await good(1,'confirm',prior.bRequest),committed)
   assert.deepEqual(commits(prior.battleId).map(c=>c.turn),[1])
   const a2=await snapshot(0), b2=await snapshot(1)
   await good(0,'draft',draft(a2,3));await good(1,'draft',draft(b2,3))
   await good(0,'confirm',confirm(a2,'crash-round2-left'))
   return {battleId:prior.battleId,deadline:b2.deadline,bRequest:confirm(b2,'crash-round2-right')}
  }
  if(phase==='inspect-after'){
   const a=await snapshot(0), b=await snapshot(1)
   assert.equal(a.battleId,prior.battleId);assert.equal(b.battleId,prior.battleId)
   assert.equal(a.deadline,b.deadline);assert.equal(a.deadline,prior.persistedDeadline)
   const nextDeadline=a.deadline
   assert.deepEqual(commits(prior.battleId).map(c=>c.turn),[1,2])
   const confirmed=await good(1,'confirm',prior.bRequest);assert.equal(confirmed.seq,2)
   assert.deepEqual(await good(1,'confirm',prior.bRequest),confirmed)
   assert.deepEqual(commits(prior.battleId).map(c=>c.turn),[1,2])
   assert.equal((await snapshot(0)).deadline,nextDeadline)
   return {battleId:a.battleId,unavailableResponse:prior.bRequest}
  }

  if(phase==='during'){
   const a=await snapshot(0), b=await snapshot(1)
   assert.equal(a.battleId,prior.battleId);assert.equal(b.battleId,prior.battleId)
   assert.equal(a.deadline,prior.deadline);assert.equal(b.deadline,prior.deadline)
   assert.equal(a.own.locked,true);assert.equal(a.own.actions.length,3)
   assert.equal(b.own.locked,false);assert.deepEqual(b.own.actions,draft(b,1).actions)
   assert.equal(b.last,null);assert.equal(b.opponentLocked,true)
   assert.deepEqual(await good(0,'confirm',prior.aRequest),prior.aReceipt)
   // Observe disk only: no client traffic is needed for the original deadline to advance.
   while(Date.now()<prior.deadline+1600&&!commits(prior.battleId).length)await wait(40)
   const [first]=commits(prior.battleId)
   assert.equal(first.reason,'timeout');assert.deepEqual(first.skipped,['enemy1','enemy2'])
   assert(first.events.some(e=>e.actor==='enemy0'));assert(first.events.some(e=>e.actor==='player0'))
   const a2=await snapshot(0), b2=await snapshot(1)
   assert.equal(a2.turn,2);assert.equal(b2.turn,2)
   await good(0,'draft',draft(a2,3));await good(1,'draft',draft(b2,3))
   await good(0,'confirm',confirm(a2,'cold-round2-left'))
   const unavailableResponse=confirm(b2,'cold-round2-right')
   // Send confirmation but never pass its response to the controller; next client retries from saved intent.
   const r=await api(1,'confirm',unavailableResponse,true);assert.equal(r.status,200)
   return {battleId:prior.battleId,unavailableResponse}
  }
  if(phase==='finish'){
   const receipt=await good(1,'confirm',prior.unavailableResponse)
   assert.equal(receipt.seq,2)
   assert.deepEqual(await good(1,'confirm',prior.unavailableResponse),receipt)
   assert.equal(commits(prior.battleId).filter(c=>c.turn===2).length,1)
   for(let turn=3;turn<=12;turn++){
    const a=await snapshot(0),b=await snapshot(1);assert.equal(a.turn,turn);assert.equal(b.turn,turn)
    await good(0,'draft',draft(a,3));await good(1,'draft',draft(b,3))
    await good(0,'confirm',confirm(a,'terminal-left-'+turn))
    await good(1,'confirm',confirm(b,'terminal-right-'+turn))
   }
   const terminal=await snapshot(0), final=commits(prior.battleId)
   assert(terminal.outcome);assert.equal(terminal.deadline,null)
   assert.deepEqual(final.map(x=>x.seq),Array.from({length:12},(_,i)=>i+1))
   assert.equal(final.at(-1).outcome,terminal.outcome);assert.equal(final.filter(x=>x.outcome).length,1)
   assert.deepEqual(database.prepare('SELECT name FROM sqlite_master WHERE type=? ORDER BY name').pluck().all('table'),
     ['six_human_admission','six_human_queue','sqlite_sequence'])
   return {battleId:prior.battleId,outcome:terminal.outcome}
  }
  assert.equal(phase,'after');const terminal=await snapshot(1)
  assert.equal(terminal.battleId,prior.battleId);assert.equal(terminal.outcome,prior.outcome)
  assert.equal(terminal.deadline,null);assert.equal(commits(prior.battleId).length,12)
  return {ok:true}
 }finally{restoreProbe();await server.close();database.close()}
}

if(process.argv.includes('--cold-worker')){
 process.once('message',message=>run(message).then(result=>process.send({result,pid:process.pid},()=>process.disconnect()),
   error=>{console.error(error);process.exitCode=1;process.disconnect()}))
}else{
 const root=mkdtempSync(join(tmpdir(),'six-human-cold-process-'))
 const cookies=accounts.map(()=> 'qa_synthetic='+randomUUID())
 const seen=new Set()
 async function worker(phase,prior,mode){
  const child=fork(new URL(import.meta.url),['--cold-worker'],{windowsHide:true,
   env:{SYSTEMROOT:process.env.SYSTEMROOT,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'development'}})
  let packet
  const done=new Promise((resolve,reject)=>{
   child.once('message',m=>packet=m);child.once('error',reject)
   child.once('exit',code=>code===0&&packet?.result?resolve(packet):reject(Error('Cold phase failed: '+phase)))
  })
  const timer=setTimeout(()=>child.kill(),16000);child.send({phase,prior,root,cookies,mode})
  try{
   const msg=await done;assert(!seen.has(msg.pid));seen.add(msg.pid)
   return msg.result
  }finally{clearTimeout(timer)}
 }
 async function crash(phase,prior){
  const child=fork(new URL(import.meta.url),['--cold-worker'],{windowsHide:true,
   stdio:['ignore','pipe','inherit','ipc'],
   env:{SYSTEMROOT:process.env.SYSTEMROOT,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'development'}})
  const pid=child.pid
  assert(Number.isSafeInteger(pid)&&pid>0&&pid!==process.pid&&!seen.has(pid))
  const expected='QA_FAULT_PARKED '+phase+' '+pid+' '+Number(phase==='crash-before')
  let stdout='',parked=false,killSent=false,replied=false
  const stopped=new Promise((resolve,reject)=>{
   child.once('message',()=>{replied=true})
   child.once('error',reject)
   child.stdout.on('data',chunk=>{
    stdout+=chunk.toString('utf8')
    if(!parked&&stdout.split(/\r?\n/).includes(expected)){
     parked=true
     // Never enumerate Windows processes or target a detached process by name or PID.
     assert.equal(child.pid,pid);killSent=child.kill('SIGKILL')
    }
   })
   child.once('exit',(code,signal)=>{
    if(!parked||!killSent||replied||!(signal||code!==0))reject(Error('Unproved child kill: '+phase))
    else resolve()
   })
  })
  const timer=setTimeout(()=>child.kill('SIGKILL'),12000)
  child.send({phase,prior,root,cookies,mode:'crash'})
  try{await stopped;seen.add(pid)}finally{clearTimeout(timer)}
 }

 try {
  if(process.argv.includes('--crash')){
   let evidence=await worker('before',undefined,'crash');await crash('crash-before',evidence)
   evidence=await worker('inspect-before',evidence,'crash');await crash('crash-after',evidence)
   const artifact=new Database(join(root,evidence.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
   try{
    const persisted=JSON.parse(artifact.prepare('SELECT payload FROM room WHERE slot=1').pluck().get())
    assert.equal(persisted.id,evidence.battleId);assert.equal(persisted.seq,2)
    evidence={...evidence,persistedDeadline:persisted.deadline}
   }finally{artifact.close()}
   evidence=await worker('inspect-after',evidence,'crash');evidence=await worker('finish',evidence,'crash')
   assert.deepEqual(await worker('after',evidence,'crash'),{ok:true})
   console.log('PASS Windows forced child exit on both sides of COMMIT: rollback once, committed replay once, persisted deadline, unique terminal')
  }else{
   let evidence=await worker('before');evidence=await worker('during',evidence)
   evidence=await worker('finish',evidence);assert.deepEqual(await worker('after',evidence),{ok:true})
   console.log('PASS Windows four cold processes: authenticated dual-party admission, original deadline/private drafts, unattended timeout, confirmation replay, one terminal, QA tables only')
  }
 }finally{
  for(const name of readdirSync(root))unlinkSync(join(root,name))
  if(existsSync(root))rmdirSync(root)
 }
}
