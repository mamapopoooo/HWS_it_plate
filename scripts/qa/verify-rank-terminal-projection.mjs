import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,realpathSync,rmSync} from 'node:fs'
import {dirname,basename,join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import Database from 'better-sqlite3'
import {openRankTerminalProjection} from './rank-terminal-projection.qa.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
const phase=process.argv[2],actors=['synthetic-a','synthetic-b']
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
 const balances=()=>db.prepare('SELECT points FROM pvp_rankings ORDER BY user_id').pluck().all()
 const total=table=>db.prepare('SELECT count(*) FROM '+table).pluck().get()
 const open=()=>openRankTerminalProjection({enabled:true,db,directory:root})
 try{
 if(phase==='terminal'){
  assert.throws(open,/RANK_RELEASE_SCHEMA_BLOCKED/)
  assert.equal(db.prepare("SELECT count(*) FROM sqlite_schema WHERE name LIKE 'qa_formal_rank_%'").pluck().get(),0)
  initDb();(await import('../../server/game/migrate-v2.js')).migrateV2()
  const season=db.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get()
  for(const id of [...actors,'pending-a','pending-b']){
   db.prepare("INSERT INTO users(id,username,password_hash) VALUES(?,?, '')").run(id,id)
   db.prepare("INSERT INTO pvp_rankings(user_id,season_id,points,tier) VALUES(?,?,1100,'silver')").run(id,season)
  }
  const q=new Database(join(root,'queue.sqlite')), f=new Database(join(root,'invites.sqlite'))
  const {openMatchedHumanPvp}=await import('./six-human-match-host.mjs')
  const {createFriendlyInvites}=await import('./six-friendly-invites.mjs')
  const team=id=>[0,1,2].map(i=>id+i)
  const host=openMatchedHumanPvp({enabled:true,db:q,directory:root,lookup:(account,ids)=>({
   season,rank:1100,band:'SILVER',ruleVersion:'formal-fixture-v1',
   pets:ids.map((id,i)=>({id,template:id,profileVersion:'v1',hp:37,speed:60-i,skills:['hit']}))
  })})
  try{
   const friendly=createFriendlyInvites(f,{enabled:true,lookupTarget:()=> 'normal-friend-b'})
   const invited=friendly.send('normal-friend-a',{recipientCode:'QA-FRIEND-0001'})
   assert.equal(friendly.accept('normal-friend-b',{inviteId:invited.value.inviteId}).status,200)
   for(const a of ['pending-a','pending-b',...actors])host.join(a,{teamPetIds:team(a)})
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
  }finally{host.close();q.close();f.close()}
  console.log('PASS first authoritative terminal persisted before any Rank projector or terminal player refresh')
 }else{
  const projector=open()
  try{
   if(phase==='capture'){
    assert.equal(projector.capture(),1);assert.equal(total('qa_formal_rank_work'),1)
    assert.equal(total('qa_formal_rank_receipts'),0)
    assert.deepEqual(balances(),[1100,1100,1100,1100])
    console.log('PASS cold capture queued unique work, no player refresh; no score write yet')
   }else if(phase==='apply'){
    assert.equal(total('qa_formal_rank_work'),1)
    db.exec("CREATE TRIGGER stop_second BEFORE UPDATE ON pvp_rankings WHEN NEW.user_id='synthetic-b' BEGIN SELECT RAISE(ABORT,'injected transaction failure'); END")
    assert.throws(()=>projector.drain(),/injected transaction failure/)
    assert.equal(total('qa_formal_rank_receipts'),0);assert.deepEqual(balances(),[1100,1100,1100,1100])
    db.exec('DROP TRIGGER stop_second')
    assert.equal(projector.drain(),1);assert.equal(total('qa_formal_rank_receipts'),1)
    assert.deepEqual(balances().toSorted((a,b)=>a-b),[1084,1100,1100,1116])
    console.log('PASS applying second-side storage failure rolled back both scores/receipt; recovery applies once')
   }else if(phase==='replay'){
    const before=balances(), row=db.prepare('SELECT * FROM qa_formal_rank_receipts').get(), changes=db.prepare('SELECT total_changes()').pluck().get()
    assert.equal(projector.capture(),0);assert.equal(projector.drain(),0)
    assert.deepEqual(db.prepare('SELECT * FROM qa_formal_rank_receipts').get(),row)
    assert.deepEqual(balances(),before);assert.equal(db.prepare('SELECT total_changes()').pluck().get(),changes)
    console.log('PASS independent process replay has no Rank/receipt updates')
   }else throw Error('Bad phase')
  }finally{projector.close()}
 }
 }finally{db.close()}
}
