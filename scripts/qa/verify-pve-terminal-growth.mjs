import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, existsSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import Sqlite from 'better-sqlite3'
import { fixture, worker, plan, sides } from './six-replay-fixture.mjs'
import { planGrowth, trialRules } from './pve-trial-planner.mjs'

// Local synthetic fixtures only. No HTTP route, production tables or client-supplied award fields.
const source = 'qa-six-pve-terminal-v1'
const eventId = (battle, seq) => source + ':' + createHash('sha256').update(JSON.stringify([battle, seq])).digest('hex')
const location = 'six-pve-growth-synthetic.sqlite'
const firstCase = 'qa-a-trial1'
const amount = db => db.prepare("SELECT exp FROM pets WHERE id='qa-a-p0'").pluck().get()

function consume(db, battle, fail = false) {
 return db.transaction(() => {
  const row = db.prepare(`SELECT a.account,a.mode,a.trial,a.version,a.participants,f.event,f.seq,f.outcome,c.body
    FROM admission a JOIN terminal f USING(battle) JOIN checkpoint c USING(battle) WHERE battle=?`).get(battle)
  if (!row || row.mode!=='trial' || row.version!==source || row.outcome!=='player' || !trialRules.has(row.trial)) return null
  const frozen = JSON.parse(row.participants), checkpoint = JSON.parse(row.body)
  const terminal = checkpoint.events.at(-1)
  if (row.event!==eventId(battle,row.seq) || terminal?.kind!=='finished' || terminal.seq!==row.seq ||
      terminal.outcome!==row.outcome || checkpoint.outcome!==row.outcome ||
      frozen.length!==3 || new Set(frozen.map(p=>p.id)).size!==3) return null
  const roster = db.prepare('SELECT id FROM pets WHERE account=? AND id IN (?,?,?)').all(row.account,...frozen.map(p=>p.id))
  if (roster.length!==3) return null
  const existing = db.prepare('SELECT receipt FROM awards WHERE event=?').pluck().get(row.event)
  if (existing) return JSON.parse(existing)
  const cleared = db.prepare('SELECT trial FROM first_clears WHERE account=?').pluck().all(row.account)
  const evaluation = planGrowth({
    lookupResult:id=>id===row.event ? {eventId:row.event,accountId:row.account,completed:true,outcome:'win',
      mode:'trial',trialId:row.trial,participants:frozen.map(p=>p.id)} : null,
    trialRules, clearedTrials:new Map([[row.account,new Set(cleared)]])
  },{id:row.account,pets:frozen},{eventId:row.event})
  if (!evaluation?.firstClear) return null
  const award = { eventId:row.event, account:row.account, trial:row.trial, perPet:evaluation.firstClear.perPet,
    participants:evaluation.firstClear.pets }
  db.prepare('INSERT INTO awards VALUES(?,?)').run(row.event,JSON.stringify(award))
  db.prepare('INSERT INTO first_clears VALUES(?,?,?)').run(row.account,row.trial,row.event)
  const line = db.prepare('INSERT INTO xp_ledger VALUES(?,?,?)')
  const update = db.prepare('UPDATE pets SET exp=exp+? WHERE account=? AND id=?')
  for (const pet of award.participants) {
   line.run(row.event,pet,award.perPet)
   assert.equal(update.run(award.perPet,row.account,pet).changes,1)
  }
  if(fail) throw Error('simulate XP transaction interruption')
  return award
 }).immediate()
}

if(process.argv[2]==='--resume-fixture'){
 const db=new Sqlite(location,{fileMustExist:true})
 try{
  assert.equal(db.prepare('SELECT marker FROM fixture_marker').pluck().get(),source)
  const receipt=consume(db,firstCase)
  assert.ok(receipt);assert.equal(amount(db),30)
  assert.equal(db.prepare('SELECT total_changes()').pluck().get(),0)
  console.log(JSON.stringify(receipt))
 } finally {db.close()}
}else{
 assert.equal(process.platform,'win32')
 const temporary=mkdtempSync(join(tmpdir(),'mojing-pve-terminal-')), file=join(temporary,location)
 const db=new Sqlite(file)
 try {
  db.exec(`CREATE TABLE fixture_marker(marker TEXT PRIMARY KEY);
    CREATE TABLE admission(battle TEXT PRIMARY KEY,account TEXT NOT NULL,mode TEXT NOT NULL,trial TEXT NOT NULL,version TEXT NOT NULL,participants TEXT NOT NULL);
    CREATE TABLE checkpoint(battle TEXT PRIMARY KEY,body TEXT NOT NULL);
    CREATE TABLE terminal(battle TEXT PRIMARY KEY,event TEXT UNIQUE NOT NULL,seq INTEGER NOT NULL,outcome TEXT NOT NULL);
    CREATE TABLE pets(id TEXT PRIMARY KEY,account TEXT,role TEXT,stage INTEGER,exp INTEGER NOT NULL);
    CREATE TABLE xp_ledger(event TEXT,pet TEXT,amount INTEGER,PRIMARY KEY(event,pet));
    CREATE TABLE awards(event TEXT PRIMARY KEY,receipt TEXT NOT NULL);
    CREATE TABLE first_clears(account TEXT,trial TEXT,event TEXT,PRIMARY KEY(account,trial));
    CREATE TABLE balances(account TEXT PRIMARY KEY,rank INTEGER,study INTEGER,legacy INTEGER);
    INSERT INTO balances VALUES('qa-a',1900,85,40),('qa-b',0,0,0);`)
  db.prepare('INSERT INTO fixture_marker VALUES (?)').run(source)
  const insertPet=db.prepare('INSERT INTO pets VALUES(?,?,?,?,0)')
  for (const account of ['qa-a','qa-b']) {
   insertPet.run(account+'-p0',account,'guard',1)
   insertPet.run(account+'-p1',account,'guard',2)
   insertPet.run(account+'-p2',account,'support',1)
   insertPet.run(account+'-reserve',account,'guard',1)
  }
  const setup=(battle,account,trial,outcome='player',override)=>{
   const team=db.prepare('SELECT id,role,stage FROM pets WHERE account=? AND id NOT LIKE ? ORDER BY id').all(account,'%-reserve')
   const state=fixture()
   // Start at the known terminal round fixture; the resolver still executes the actions that determine the result.
   state.turn=12
   if(outcome!=='draw') state.state.pets.find(p=>p.id===outcome+'0').skills.push('hit')
   const steps=side=>plan(side).map((move,i)=>{
    if(side===outcome&&i===0) return {actor:move.actor,move:'hit',target:sides.find(s=>s!==side)+'2'}
    return { ...move,target:side+'0' }
   })
   db.transaction(()=>{
    db.prepare('INSERT INTO admission VALUES(?,?,?,?,?,?)').run(battle,account,'trial',trial,source,JSON.stringify(override??team))
    db.prepare('INSERT INTO checkpoint VALUES(?,?)').run(battle,JSON.stringify(state))
   })()
   const storage={
    get row(){return JSON.parse(db.prepare('SELECT body FROM checkpoint WHERE battle=?').pluck().get(battle))},
    set row(next){
     db.transaction(()=>{
      db.prepare('UPDATE checkpoint SET body=? WHERE battle=?').run(JSON.stringify(next),battle)
      const end=next.events.at(-1)
      if(end?.kind==='finished'){
       assert.equal(end.outcome,outcome)
       db.prepare('INSERT INTO terminal VALUES(?,?,?,?)').run(battle,eventId(battle,end.seq),end.seq,end.outcome)
      }
     })()
    }
   }
   return { state:state.state, steps, submit:worker(storage,steps) }
  }
  const play=result=>{
   result.submit('player',12,'p',result.steps('player'))
   result.submit('enemy',12,'e',result.steps('enemy'))
  }
  const read=x=>db.prepare('SELECT * FROM '+x+' ORDER BY rowid').all()
  const awards=()=>['pets','xp_ledger','awards','first_clears','balances'].map(read)
  const balances=read('balances')
  const a=setup(firstCase,'qa-a','first-guard')
  const b=setup('qa-b-trial1','qa-b','first-guard')
  assert.deepEqual(a.state,b.state,'Rank and 学币 must not set combat stats')
  const before=awards()
  a.submit('player',12,'p',a.steps('player'))
  assert.equal(consume(db,firstCase),null)
  assert.deepEqual(awards(),before)
  a.submit('enemy',12,'e',a.steps('enemy'))
  assert.throws(()=>consume(db,firstCase,true),/transaction interruption/)
  assert.deepEqual(awards(),before)
  const paid=consume(db,firstCase)
  assert.equal(paid.perPet,30);assert.equal(amount(db),30)
  assert.deepEqual(paid.participants,['qa-a-p0','qa-a-p1','qa-a-p2'])
  const posted=awards()
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--resume-fixture'],{cwd:temporary,encoding:'utf8'})
  assert.equal(child.status,0,child.stderr)
  assert.deepEqual(JSON.parse(child.stdout),paid)
  const replayRows=awards()
  assert.deepEqual(replayRows,posted)
  assert.equal(consume(db,paid.eventId),null,'a terminal event ID is not an admission handle')
  assert.equal(consume(db,'qa-client-invented-same-trial'),null)
  for(const [battle,trial,outcome,roster] of [
   ['same-trial','first-guard','player'],['loss','second-guard','enemy'],['draw','second-guard','draw'],
   ['empty','second-guard','player',[]],['unknown-trial','fake-trial','player'],
   ['foreign','second-guard','player',[{id:'qa-b-p1',role:'guard',stage:2},{id:'qa-a-p0',role:'guard',stage:1},{id:'qa-a-p2',role:'support',stage:1}]],
  ]){
   play(setup(battle,'qa-a',trial,outcome,roster))
   assert.equal(consume(db,battle),null,battle)
   assert.deepEqual(awards(),posted,battle)
  }
  play(setup('qa-a-trial2','qa-a','second-guard'))
  assert.equal(consume(db,'qa-a-trial2').perPet,30)
  play(b)
  assert.equal(consume(db,'qa-b-trial1').perPet,30)
  assert.deepEqual(read('pets').map(x=>x.exp),[60,60,60,0,30,30,30,0])
  assert.equal(read('xp_ledger').length,9)
  assert.deepEqual(read('first_clears').map(x=>[x.account,x.trial]),[['qa-a','first-guard'],['qa-a','second-guard'],['qa-b','first-guard']])
  assert.deepEqual(read('balances'),balances)
  if(process.argv[2]==='--loadout-proof-json'){
   const support=db.prepare("SELECT id,account,role FROM pets WHERE account=? AND role='support'").get(paid.account)
   assert.ok(support&&paid.participants.includes(support.id))
   assert.equal(db.prepare('SELECT event FROM first_clears WHERE account=? AND trial=?').pluck().get(paid.account,paid.trial),paid.eventId)
   assert.equal(db.prepare('SELECT amount FROM xp_ledger WHERE event=? AND pet=?').pluck().get(paid.eventId,support.id),paid.perPet)
   console.log(JSON.stringify({receipt:paid,support}))
  }else if(process.argv[2]==='--view-json'){
   const receipt=JSON.parse(child.stdout)
   assert.equal(receipt.eventId,paid.eventId)
   const rows=read('xp_ledger')
   const lossEvent=db.prepare("SELECT event FROM terminal WHERE battle='loss'").pluck().get()
   const deltas=replayRows[1].filter(row=>!posted[1].some(old=>old.event===row.event&&old.pet===row.pet))
   const cards=(ledger,event)=>read('pets').filter(pet=>pet.account==='qa-a').map(pet=>({
    participated:paid.participants.includes(pet.id),
    xp:ledger.filter(row=>row.event===event&&row.pet===pet.id).reduce((sum,row)=>sum+row.amount,0),
   }))
   console.log(JSON.stringify({first:cards(rows,paid.eventId),replay:cards(deltas,receipt.eventId),loss:cards(rows,lossEvent)}))
  }else console.log('PASS resolver-owned terminal → durable XP, per account+trial, different process replay with zero writes, atomic interruption, all negatives unchanged.')
 }finally{
  db.close()
  for(const x of [file,file+'-wal',file+'-shm',file+'-journal'])if(existsSync(x))unlinkSync(x)
  rmdirSync(temporary)
 }
}
