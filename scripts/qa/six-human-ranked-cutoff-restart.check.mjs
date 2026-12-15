import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'
import { startHumanPvp } from './six-human-pvp.mjs'
import { openRankedSettlementReview } from './six-human-ranked-review.mjs'

const [phase,folder,scenario]=process.argv.slice(2)
assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
process.env.NODE_ENV='development'
const profiles={season:'fixture-season',ruleVersion:'fixture-rules',band:'GOLD',rank:1000}
const team=actor=>[0,1,2].map(i=>actor+'-pet-'+i)
const makePets=(ids,hp)=>ids.map(id=>({id,template:'fixture',profileVersion:'v1',hp,speed:40,skills:['hit']}))
const source={
 ...profiles,approved:true,account:'PRIVATE_MIRROR_ACCOUNT',draft:'PRIVATE_MIRROR_DRAFT',
 pets:makePets([1,2,3].map(i=>'PRIVATE_MIRROR_OWNED_'+i),33).map(p=>({...p,owner:'PRIVATE_MIRROR_OWNER'})),
}
const lookup=(actor,ids)=>['A','B'].includes(actor)&&JSON.stringify(team(actor))===JSON.stringify(ids)?
 {...profiles,pets:makePets(ids,90)}:null
const noSource=value=>assert.doesNotMatch(JSON.stringify(value),/PRIVATE_MIRROR_/)
const waits={'arrival-first-20':20000,'settle-first-20':20000,'arrival-first-30':30000,'settle-first-30':30000}
function clean(dir){
 for(const name of readdirSync(dir)){
  assert.match(name,/^(queue|scored-review|[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
  unlinkSync(join(dir,name))
 }
 rmdirSync(dir)
}

if(!phase){
 for(const order of Object.keys(waits)){
  const dir=mkdtempSync(join(tmpdir(),'six-human-ranked-review-cutoff-'))
  try{
   const run=phase=>{
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),phase,dir,order],{encoding:'utf8',timeout:20000})
    assert.equal(child.status,0,child.stderr)
    return JSON.parse(child.stdout.trim())
   }
   const admission=run('admit'), terminal=run('finish'), restored=run('replay')
   assert.equal(new Set([admission.pid,terminal.pid,restored.pid]).size,3)
   assert.equal(terminal.id,admission.id);assert.equal(restored.id,admission.id)
   assert.deepEqual(restored.last,terminal.last)
   assert.deepEqual(restored.receipt,terminal.receipt)
   assert.deepEqual(restored.rank,{...terminal.rank,replayed:true})
   assert.equal(restored.scoreHash,terminal.scoreHash)
   console.log('PASS '+order+' '+waits[order]/1000+'s cutoff: one match and terminal, one mirror Rank receipt (delta '+terminal.rank.report.rank[0].delta+'); two host restarts; source hidden; stale season no new score')
  }finally{clean(dir)}
 }
}else{
 const waitMs=waits[scenario]
 assert.ok(waitMs)
 const db=new Database(join(folder,'queue.sqlite'))
 let now=phase==='admit'?1000:1000+waitMs
 const match=openMatchedHumanPvp({
  enabled:true,db,lookup,directory:folder,turnMs:60000,
  deadlineMirror:{waitMs,select:()=>phase==='replay'?null:source},
  scheduler:{clock:()=>now,setTimer:()=>({unref(){}}),clearTimer:()=>{}},
 })
 const http=await startHumanPvp({enabled:true,accounts:['A','B'],lookupAccount:cookie=>({'qa=A':'A','qa=B':'B'})[cookie]??null,
  matchService:match,ownTeam:team})
 const request=async(actor,route,body)=>{
  const headers={Cookie:'qa='+actor,...(body?{'Content-Type':'application/json'}:{})}
  const response=await fetch(http.origin+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const value=await response.json();noSource(value)
  return {code:response.status,value}
 }
 const status=async actor=>(await request(actor,'/pvp/queue')).value
 const joinQ=async actor=>(await request(actor,'/pvp/queue',{teamPetIds:team(actor)})).value
 const snapshot=async()=>{const r=await request('A','/pvp/snapshot');assert.equal(r.code,200);return r.value}
 const checkPrivacy=async()=>{
  const items=db.prepare('SELECT room FROM six_human_admission').pluck().all().map(JSON.parse)
  assert.equal(items.length,1)
  assert.equal(items[0].mirror,true)
  assert.equal(items[0].player.account,'A')
  assert.equal(Object.hasOwn(items[0].enemy,'account'),false)
  noSource(items[0])
  assert.equal((await request('B','/pvp/snapshot')).code,409)
  return items[0].battleId
 }
 const play=async s=>{
  const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({
   actor:p.id,move:'hit',target:s.state.pets.find(q=>q.side!==s.side&&q.hp>0).id,
  }))
  const d=await request('A','/pvp/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions})
  assert.equal(d.code,200)
  const requestId='round-'+s.turn
  const body={battleId:s.battleId,turn:s.turn,revision:d.value.revision,requestId}
  const receipt=await request('A','/pvp/confirm',body)
  assert.equal(receipt.code,200)
  return {body,receipt:receipt.value}
 }
 try{
  if(phase==='admit'){
   assert.equal((await joinQ('A')).expiresAt,1000+waitMs)
   now=1000+waitMs
   if(scenario.startsWith('arrival-first-')){
    assert.equal((await joinQ('B')).status,'waiting')
    assert.equal((await status('A')).opponentKind,'ranked-ai')
   }else{
    assert.equal((await status('A')).opponentKind,'ranked-ai')
    assert.equal((await joinQ('B')).status,'waiting')
   }
   const id=await checkPrivacy()
   assert.equal((await status('B')).expiresAt,now+waitMs)
   const s=await snapshot();assert.equal(s.mirror,true);assert.equal(s.battleId,id)
   assert.equal((await play(s)).receipt.seq,1)
   assert.equal((await snapshot()).outcome,null)
   console.log(JSON.stringify({pid:process.pid,id}))
  }else{
   const id=await checkPrivacy()
   let s=await snapshot()
   assert.equal(s.battleId,id);assert.equal(s.mirror,true);assert.equal(s.rewardEnabled,false)
   if(phase==='finish'){
    assert.equal(s.seq,1)
    while(s.outcome===null&&s.seq<12){await play(s);s=await snapshot()}
    assert.ok(s.outcome)
   }else assert.equal(phase,'replay')
   const room=new Database(join(folder,id+'.sqlite'),{readonly:true,fileMustExist:true})
   try{
    const rows=room.prepare('SELECT payload FROM round_commits ORDER BY turn').pluck().all().map(JSON.parse)
    noSource(rows);assert.equal(rows.length,s.seq)
    assert.deepEqual(rows.filter(x=>x.outcome),[s.last]);assert.deepEqual(rows.at(-1),s.last)
    const stored=JSON.parse(room.prepare('SELECT payload FROM room WHERE slot=1').pluck().get())
    const requestId='round-'+s.last.turn
    const saved=stored.receipts[JSON.stringify(['player',requestId])]
    const [turn,revision]=JSON.parse(saved.signature)
    const retry=await request('A','/pvp/confirm',{battleId:id,turn,revision,requestId})
    assert.deepEqual(retry,{code:200,value:saved.value})
    assert.equal(room.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(),s.seq)
    const auditPath=join(folder,'scored-review.sqlite')
    if(phase==='replay'){
     const stale=openRankedSettlementReview({enabled:true,directory:folder,activeSeason:'next-fixture-season',qaRank:true})
     try{
      assert.deepEqual(stale.inspect(id),{status:'season_ineligible',rankWritten:false,rewardEnabled:false})
      assert.equal(stale.rankFor('next-fixture-season','A'),null)
      assert.equal(stale.rankFor(profiles.season,'A'),null)
     }finally{stale.close()}
    }
    const review=openRankedSettlementReview({enabled:true,directory:folder,activeSeason:profiles.season,qaRank:true})
    let rank
    try{
     rank=review.inspect(id);noSource(rank)
     assert.equal(rank.status,'ranked')
     assert.equal(rank.replayed,phase==='replay')
     assert.equal(rank.report.opponentKind,'ranked-ai')
     assert.equal(rank.report.terminalSeq,s.seq)
     assert.equal(rank.report.season,profiles.season)
     assert.equal(rank.report.ruleVersion,profiles.ruleVersion)
     const delta=s.outcome==='player'?16:s.outcome==='enemy'?-16:0
     assert.deepEqual(rank.report.rank,[{side:'player',before:1000,delta,after:1000+delta}])
     assert.equal(review.rankFor(profiles.season,'A'),1000+delta)
     assert.equal(review.rankFor(profiles.season,'B'),null)
     assert.deepEqual(review.inspect(id),{...rank,replayed:true})
    }finally{review.close()}
    const audit=new Database(auditPath,{readonly:true,fileMustExist:true})
    try{
     assert.equal(audit.prepare('SELECT COUNT(*) FROM qa_ranked_reviews').pluck().get(),1)
     assert.deepEqual(audit.prepare('SELECT battle,season,account,after_rank FROM qa_rank_receipts').all(),
       [{battle:id,season:profiles.season,account:'A',after_rank:rank.report.rank[0].after}])
    }finally{audit.close()}
    const scoreHash=createHash('sha256').update(readFileSync(auditPath)).digest('hex')
    console.log(JSON.stringify({pid:process.pid,id,last:s.last,receipt:retry.value,rank,scoreHash}))
   }finally{room.close()}
  }
 }finally{await http.close();db.close()}
}
