import assert from 'node:assert/strict'
import { mkdtempSync, unlinkSync, readdirSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'
import { startHumanPvp } from './six-human-pvp.mjs'
assert.equal(process.platform,'win32')
assert.equal(process.env.NODE_ENV,'test')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
process.env.NODE_ENV='development' // existing host requires its separate DEV gate
const ids=['A','B','C'],team=a=>[0,1,2].map(i=>a+'-pet-'+i)
const dir=mkdtempSync(join(tmpdir(),'mojing-requeue-qa-'))
const db=new Database(':memory:')
let now=1000,season='old',mirrorCalls=0,host,match
const timers=[]
try{
 match=openMatchedHumanPvp({enabled:true,db,directory:dir,turnMs:60000,
  lookup:(actor,ids)=>({season,ruleVersion:'fixture',rank:actor==='C'?800:1000,band:actor==='C'?'SILVER':'GOLD',
   pets:ids.map(id=>({id,template:'fixture',profileVersion:'v1',hp:90,speed:40,skills:['hit']}))}),
  deadlineMirror:{waitMs:20000,select:()=>{mirrorCalls++;return null}},
  scheduler:{clock:()=>now,setTimer:(callback,ms)=>{const t={callback,at:now+ms,unref(){}};timers.push(t);return t},clearTimer:t=>{if(t)t.cancelled=true}},
 })
 host=await startHumanPvp({enabled:true,accounts:ids,lookupAccount:c=>ids.find(a=>c==='qa='+a),matchService:match,ownTeam:team})
 assert.equal(new URL(host.origin).hostname,'127.0.0.1')
 async function req(actor,route,body,status=200){
  const r=await fetch(host.origin+route,{headers:{Cookie:'qa='+actor,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return v
 }
 const queue=(a)=>req(a,'/pvp/queue'),joinQ=(a)=>req(a,'/pvp/queue',{teamPetIds:team(a)})
 assert.equal((await joinQ('A')).expiresAt,21000)
 const original=timers.at(-1);assert.equal(original.at,21000)
 now=2000;assert.equal((await req('A','/pvp/queue/cancel',{})).status,'idle');assert(original.cancelled)
 now=3000;season='new';assert.equal((await joinQ('A')).expiresAt,23000)
 const current=timers.at(-1);assert.equal(current.at,23000)
 now=21000;original.callback() // model a callback already queued as the old timer was cancelled
 assert.equal(mirrorCalls,0);assert.equal((await queue('A')).expiresAt,23000)
 assert.equal((await joinQ('C')).status,'waiting')
 assert.equal((await queue('A')).status,'waiting')
 now=22000;const newest=await joinQ('B');assert.equal(newest.status,'matched')
 const [a,b]=await Promise.all(['A','B'].map(id=>req(id,'/pvp/snapshot')))
 assert.equal(a.battleId,newest.battleId);assert.equal(b.battleId,newest.battleId)
 assert.notEqual(a.qaRank,true);assert.notEqual(b.qaRank,true)
 now=23000;current.callback();assert.equal(mirrorCalls,0)
 assert.equal((await queue('A')).battleId,newest.battleId)
 await req('C','/pvp/snapshot',undefined,409)
 const rows=db.prepare('SELECT room FROM six_human_admission').pluck().all().map(JSON.parse)
 assert.equal(rows.length,1);assert.equal(rows[0].season,'new');assert.notEqual(rows[0].mirror,true)
 assert.equal(db.prepare("SELECT count(*) FROM sqlite_master WHERE name IN ('pvp_rankings','game_points_records','wallet')").pluck().get(),0)
 console.log('PASS cancel old season then requeue: stale callback ignored before new deadline; cross-band waits; one current human room; no mirror or Rank ledger')
}finally{
 if(host)await host.close()
 match?.close();db.close()
 for(const f of readdirSync(dir)){assert.match(f,/^[a-f0-9-]{36}\.sqlite(?:-(journal|wal|shm))?$/);unlinkSync(join(dir,f))}
 rmdirSync(dir)
}
