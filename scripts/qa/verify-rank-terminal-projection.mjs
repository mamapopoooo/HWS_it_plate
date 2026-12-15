import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,realpathSync,rmSync} from 'node:fs'
import {dirname,basename,join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import Database from 'better-sqlite3'
import {openRankTerminalProjection} from './rank-terminal-projection.qa.mjs'
import {openRankAdmissionGate} from './rank-admission-gate.qa.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
const phase=process.argv[2],actors=['synthetic-a','synthetic-b'],voidActors=['void-0a','void-0b','void-1a','void-1b']
if(!phase){
 const base=realpathSync(tmpdir()), root=mkdtempSync(join(base,'six-human-ranked-review-formal-'))
 try{
  for(const step of ['terminal','capture','apply','replay']){
   const windows=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(?:systemroot|windir|path|TEMP|TMP)$/i.test(k)))
   const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url),step,root],
    {env:{...windows,NODE_ENV:'development',PET_GARDEN_DB:join(root,'rank-target.sqlite')},windowsHide:true,stdio:'inherit',timeout:30000})
   if(result.error)throw result.error
   assert.equal(result.status,0)
  }
  console.log('PASS rank terminal recovery: no refresh, durable work restart, transactional dual rank once, friendly/pending excluded; runtime remains QA-only')
 }finally{
  const resolved=realpathSync(root);assert.equal(dirname(resolved),base);assert.match(basename(resolved),/^six-human-ranked-review-formal-/)
  rmSync(resolved,{recursive:true,force:true})
 }
}else{
 const root=realpathSync(process.argv[3]);assert.equal(dirname(root),realpathSync(tmpdir()))
 assert.match(basename(root),/^six-human-ranked-review-formal-/)
 assert.equal(process.env.PET_GARDEN_DB,join(root,'rank-target.sqlite'))
 const {db,initDb}=await import('../../server/db.js')
 const balances=()=>db.prepare("SELECT points FROM pvp_rankings WHERE user_id NOT LIKE 'void-%' ORDER BY user_id").pluck().all()
 const voidBalances=()=>db.prepare("SELECT points,wins,losses,last_battle_at FROM pvp_rankings WHERE user_id LIKE 'void-%' ORDER BY user_id").all()
 const zeroVoid=()=>assert.deepEqual(voidBalances(),voidActors.map(()=>({points:1100,wins:0,losses:0,last_battle_at:null})))
 const total=table=>db.prepare('SELECT count(*) FROM '+table).pluck().get()
 const open=()=>openRankTerminalProjection({enabled:true,db,directory:root})
 const revoked=new Set(), team=id=>[0,1,2].map(i=>id+i)
 const admissionLookup=(id,ids)=>!revoked.has(id)&&ids.join()===team(id).join()?{
  season:db.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get(),
  rank:1100,band:'SILVER',ruleVersion:'formal-fixture-v1',
  pets:ids.map((pet,i)=>({id:pet,template:pet,profileVersion:'v1',hp:37,speed:60-i,skills:['hit']}))
 }:null
 const gate=()=>openRankAdmissionGate({enabled:true,db,directory:root,lookup:admissionLookup})
 function expectPending(){
  const guard=gate()
  try{
   for(const id of [...actors,...voidActors]){assert.equal(guard.readiness(id,team(id)).code,'RANK_SETTLEMENT_PENDING');assert.equal(guard.lookup(id,team(id)),null)}
   assert.equal(guard.lookup('pending-a',team('pending-a')).rank,1100)
   revoked.add(actors[0]);assert.equal(guard.readiness(actors[0],team(actors[0])).code,'ADMISSION_UNAVAILABLE');revoked.clear()
  }finally{guard.close()}
 }
 try{
 if(phase==='terminal'){
  assert.throws(open,/RANK_RELEASE_SCHEMA_BLOCKED/)
  assert.equal(db.prepare("SELECT count(*) FROM sqlite_schema WHERE name LIKE 'qa_formal_rank_%'").pluck().get(),0)
  initDb();(await import('../../server/game/migrate-v2.js')).migrateV2()
  const season=db.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get()
  for(const id of [...actors,'pending-a','pending-b',...voidActors]){
   db.prepare("INSERT INTO users(id,username,password_hash) VALUES(?,?, '')").run(id,id)
   db.prepare("INSERT INTO pvp_rankings(user_id,season_id,points,tier) VALUES(?,?,1100,'silver')").run(id,season)
  }
  const q=new Database(join(root,'queue.sqlite')), f=new Database(join(root,'invites.sqlite'))
  const {openMatchedHumanPvp}=await import('./six-human-match-host.mjs')
  const {createFriendlyInvites}=await import('./six-friendly-invites.mjs')
  const team=id=>[0,1,2].map(i=>id+i)
  const host=openMatchedHumanPvp({enabled:true,db:q,directory:root,turnMs:280,lookup:(account,ids)=>({
   season,rank:1100,band:'SILVER',ruleVersion:'formal-fixture-v1',
   pets:ids.map((id,i)=>({id,template:id,profileVersion:'v1',hp:37,speed:60-i,skills:['hit']}))
  })})
  try{
   const friendly=createFriendlyInvites(f,{enabled:true,lookupTarget:()=> 'normal-friend-b'})
   const invited=friendly.send('normal-friend-a',{recipientCode:'QA-FRIEND-0001'})
   assert.equal(friendly.accept('normal-friend-b',{inviteId:invited.value.inviteId}).status,200)
   for(const a of actors)host.join(a,{teamPetIds:team(a)})
   const battle=host.snapshot(actors[0]).value.battleId
   for(let turn=0;turn<12;turn++){
    const stored=new Database(join(root,battle+'.sqlite'),{readonly:true,fileMustExist:true})
    let ended
    try{ended=JSON.parse(stored.prepare('SELECT payload FROM room WHERE slot=1').pluck().get()).outcome}finally{stored.close()}
    if(ended)break
    for(const a of actors){
     const s=host.snapshot(a).value,target=s.state.pets.find(x=>x.side!==s.side&&x.hp>0).id
     const actions=s.state.pets.filter(x=>x.side===s.side&&x.hp>0).map(x=>({actor:x.id,move:'hit',target}))
     const d=host.draft(a,{battleId:battle,turn:s.turn,revision:s.own.revision,actions});assert.equal(d.status,200)
     assert.equal(host.confirm(a,{battleId:battle,turn:s.turn,revision:d.value.revision,requestId:randomUUID()}).status,200)
    }
   }
   assert.deepEqual(balances(),[1100,1100,1100,1100])
   for(const a of actors)assert.equal(host.leave(a,battle).status,200)
   for(let i=0;i<2;i++){
    const pair=voidActors.slice(i*2,i*2+2), [a,b]=pair
    assert.equal(host.join(a,{teamPetIds:team(a)}).status,'waiting')
    const entry=host.join(b,{teamPetIds:team(b)});assert.equal(entry.status,'matched')
    if(i===1){
     const s=host.snapshot(a).value
     const attacker=s.state.pets.find(p=>p.side===s.side)
     const target=s.state.pets.find(p=>p.side!==s.side)
     assert.equal(host.draft(a,{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions:[{actor:attacker.id,move:'hit',target:target.id}]}).status,200)
    }
    const stored=new Database(join(root,entry.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
    try{
     let state
     const until=Date.now()+15000
     do{
      state=JSON.parse(stored.prepare('SELECT payload FROM room WHERE slot=1').pluck().get())
      if(!state.outcome)await wait(50)
     }while(!state.outcome&&Date.now()<until)
     assert(state.outcome);assert.equal(state.last.reason,'timeout');assert.equal(state.last.outcome,state.outcome)
    }finally{stored.close()}
    for(const actor of pair)assert.equal(host.leave(actor,entry.battleId).status,200)
   }
   for(const a of ['pending-a','pending-b'])host.join(a,{teamPetIds:team(a)})
   zeroVoid()
  }finally{host.close();q.close();f.close()}
  expectPending()
  const reopenedFriend=new Database(join(root,'invites.sqlite'))
  try{
   const friend=createFriendlyInvites(reopenedFriend,{enabled:true,lookupTarget:()=>actors[1]})
   const invited=friend.send(actors[0],{recipientCode:'QA-AFTER-RANK-01'})
   assert.equal(invited.status,201)
   const joined=friend.accept(actors[1],{inviteId:invited.value.inviteId})
   assert.equal(joined.status,200);assert.equal(joined.value.ranked,false);assert.equal(joined.value.rewardEnabled,false)
  }finally{reopenedFriend.close()}
  console.log('PASS previously completed accounts cannot requeue before capture; uncompleted unrelated account and permission remain independent')
  console.log('PASS first authoritative terminal persisted before any Rank projector or terminal player refresh')
 }else{
  const projector=open()
  try{
   if(phase==='capture'){
    assert.equal(projector.capture(),3);assert.equal(total('qa_formal_rank_work'),3)
    expectPending()
    assert.equal(total('qa_formal_rank_receipts'),0)
    assert.deepEqual(balances(),[1100,1100,1100,1100])
    console.log('PASS cold capture queued unique work, no player refresh; no score write yet')
   }else if(phase==='apply'){
    assert.equal(total('qa_formal_rank_work'),3)
    db.exec("CREATE TRIGGER stop_second BEFORE UPDATE ON pvp_rankings WHEN NEW.user_id='synthetic-b' BEGIN SELECT RAISE(ABORT,'injected transaction failure'); END")
    assert.throws(()=>projector.drain(),/injected transaction failure/)
    assert.equal(total('qa_formal_rank_receipts'),0);assert.deepEqual(balances(),[1100,1100,1100,1100])
    expectPending()
    db.exec('DROP TRIGGER stop_second')
    assert.equal(projector.drain(),3);assert.equal(total('qa_formal_rank_receipts'),3)
    zeroVoid()
    assert.deepEqual(balances().toSorted((a,b)=>a-b),[1084,1100,1100,1116])
    console.log('PASS applying second-side storage failure rolled back both scores/receipt; recovery applies once')
   }else if(phase==='replay'){
    const before=balances(), rows=db.prepare('SELECT * FROM qa_formal_rank_receipts ORDER BY battle').all(), changes=db.prepare('SELECT total_changes()').pluck().get()
    assert.equal(projector.capture(),0);assert.equal(projector.drain(),0)
    assert.deepEqual(db.prepare('SELECT * FROM qa_formal_rank_receipts ORDER BY battle').all(),rows)
    const voids=rows.map(row=>({digest:row.digest,...JSON.parse(row.payload)})).filter(x=>x.decision==='void')
    assert.equal(voids.length,2)
    assert.deepEqual(voids.map(x=>x.participation).sort(),[0,1])
    assert(voids.every(x=>x.baseline.join()==='1100,1100'&&x.reason==='insufficient_effective_participation'&&/^[a-f0-9]{64}$/.test(x.digest)&&x.terminalSeq>=1))
    const audit=new Database(join(root,'scored-review.sqlite'),{readonly:true,fileMustExist:true})
    try{assert.equal(audit.prepare('SELECT count(*) FROM qa_ranked_voids').pluck().get(),2)}
    finally{audit.close()}
    zeroVoid()
    console.log('PASS 0/1 participant authoritative timeouts have immutable independent void receipts, unchanged Rank and win/loss rows')
    assert.deepEqual(balances(),before);assert.equal(db.prepare('SELECT total_changes()').pluck().get(),changes)
    console.log('PASS independent process replay has no Rank/receipt updates')
    const current=db.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get()
    const winner=db.prepare("SELECT user_id FROM pvp_rankings WHERE points=1116").pluck().get()
    const peers=[['window-too-far',1020],['window-accepted',1036]]
    for(const [id,pts] of peers){
     db.prepare("INSERT INTO users(id,username,password_hash) VALUES(?,?, '')").run(id,id)
     db.prepare("INSERT INTO pvp_rankings(user_id,season_id,points,tier) VALUES(?,?,?,'silver')").run(id,current,pts)
    }
    const check=gate(), queueDb=new Database(join(root,'queue.sqlite'))
    let host
    try{
     const archive=queueDb.prepare('INSERT INTO six_human_admission VALUES(?,?,?)')
     const insertOld=queueDb.transaction(()=>{
      for(let i=0;i<128;i++){
       const battle=randomUUID()
       archive.run(battle,i,JSON.stringify({battleId:battle,season:'archived-season',ruleVersion:'old-fixture',
        player:{role:'human',account:winner},enemy:{role:'human',account:'archived-peer-'+i}}))
      }
     })
     insertOld()
     assert.equal(check.lookup(winner,team(winner)).rank,1116)
     console.log('PASS 128 prior-season human admissions do not block the account in the active season')
     for(const a of voidActors)assert.equal(check.lookup(a,team(a)).rank,1100)
     const {openMatchedHumanPvp}=await import('./six-human-match-host.mjs')
     host=openMatchedHumanPvp({enabled:true,db:queueDb,directory:root,lookup:check.lookup})
     assert.equal(host.join(peers[0][0],{teamPetIds:team(peers[0][0])}).status,'waiting')
     assert.equal(host.join(winner,{teamPetIds:team(winner)}).status,'waiting')
     assert.equal(host.cancel(peers[0][0]).status,'idle')
     revoked.add(peers[1][0]);assert.equal(host.join(peers[1][0],{teamPetIds:team(peers[1][0])}).code,'ADMISSION_UNAVAILABLE')
     revoked.clear()
     const matched=host.join(peers[1][0],{teamPetIds:team(peers[1][0])})
     assert.equal(matched.status,'matched')
     assert.equal(host.status(winner).battleId,matched.battleId)
     const admitted=JSON.parse(queueDb.prepare('SELECT room FROM six_human_admission WHERE battle=?').pluck().get(matched.battleId))
     assert.deepEqual([admitted.player.rank,admitted.enemy.rank],[1116,1036])
     assert.equal(total('qa_formal_rank_receipts'),3)
     assert.equal(host.join(voidActors[0],{teamPetIds:team(voidActors[0])}).status,'waiting')
     assert.equal(host.join(voidActors[1],{teamPetIds:team(voidActors[1])}).status,'matched')
     const late=['queued-before-revocation','later-authorized-peer']
     for(const id of late){
      db.prepare("INSERT INTO users(id,username,password_hash) VALUES(?,?, '')").run(id,id)
      db.prepare("INSERT INTO pvp_rankings(user_id,season_id,points,tier) VALUES(?,?,1100,'silver')").run(id,current)
     }
     assert.equal(host.join(late[0],{teamPetIds:team(late[0])}).status,'waiting')
     revoked.add(late[0])
     assert.equal(host.join(late[1],{teamPetIds:team(late[1])}).status,'waiting')
     revoked.clear()
     const rematched=host.join(late[0],{teamPetIds:team(late[0])})
     assert.equal(rematched.status,'matched')
     assert.equal(host.status(late[1]).battleId,rematched.battleId)
     console.log('PASS queued peer was reread and excluded while revoked; fresh authorized join pairs once')

    }finally{host?.close();queueDb.close();check.close()}
    console.log('PASS actual ranked queue rejoin uses 1116 not 1100 (1020 rejected, 1036 accepted); revoked account stays denied')
   }else throw Error('Bad phase')
  }finally{projector.close()}
 }
 }finally{db.close()}
}
