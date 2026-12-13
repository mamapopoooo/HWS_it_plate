import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'

const team=account=>['a','b','c'].map(slot=>account+'-'+slot)
const lookup=(account,ids)=>{
 if(!['qa-a','qa-b','qa-c'].includes(account)||ids.some(id=>!team(account).includes(id))) return null
 return {season:'QA-season',band:'SILVER',rank:1130,ruleVersion:'qa-v1',
  pets:ids.map((id,i)=>({id,template:'synthetic-slot-'+i,profileVersion:'v1',hp:80,speed:60-i,skills:['hit','ward']}))}
}
test('matched two humans get the same live timer room; hidden picks, early lock, and offline restart',async()=>{
 const prior=process.env.NODE_ENV;process.env.NODE_ENV='development'
 const dir=mkdtempSync(join(tmpdir(),'human-pvp-host-')), data=join(dir,'queue.sqlite')
 const db=new Sqlite(data)
 const open=()=>openMatchedHumanPvp({enabled:true,db,lookup,directory:dir,turnMs:1500})
 let host
 try{
  host=open()
  assert.equal(host.join('qa-a',{teamPetIds:team('qa-a')}).status,'waiting')
  assert.equal(host.snapshot('qa-a').value.code,'MATCH_NOT_READY')
  const paired=host.join('qa-b',{teamPetIds:team('qa-b')})
  const original=host.snapshot('qa-a').value
  const other=host.snapshot('qa-b').value
  assert.equal(paired.battleId,original.battleId)
  assert.equal(original.battleId,other.battleId);assert.equal(original.deadline,other.deadline)
  assert.equal(original.side,'player');assert.equal(other.side,'enemy')
  assert.deepEqual(original.state.pets.map(p=>p.id),['player0','player1','player2','enemy0','enemy1','enemy2'])
  assert.equal(host.snapshot('qa-c').status,409)
  const draft=(account,enemy,view)=>({battleId:view.battleId,turn:view.turn,revision:view.own.revision,
   actions:[0,1,2].map(i=>({actor:view.side+i,move:'hit',target:(view.side==='player'?'enemy':'player')+i}))})
  assert.equal(host.draft('qa-a',draft('qa-a','qa-b',original)).status,200)
  const before=host.snapshot('qa-b').value
  assert.deepEqual(before.own.actions,[]);assert.equal(before.last,null)
  const lock=(view,requestId)=>({battleId:view.battleId,turn:view.turn,revision:1,requestId})
  assert.equal(host.confirm('qa-a',lock(original,'lock-a')).value.seq,0)
  assert.equal(host.snapshot('qa-b').value.opponentLocked,true)
  assert.equal(host.draft('qa-b',draft('qa-b','qa-a',other)).status,200)
  const confirmed=host.confirm('qa-b',lock(other,'lock-b'))
  assert.equal(confirmed.value.seq,1)
  assert.deepEqual(host.confirm('qa-b',lock(other,'lock-b')),confirmed)
  assert.equal(host.snapshot('qa-a').value.last.reason,'confirmed')
  host.close();host=open()
  // Both browsers are absent: a real host timer writes the next round after restarting the owner.
  await wait(1900)
  host.close()
  const roomDb=new Sqlite(join(dir,paired.battleId+'.sqlite'),{readonly:true})
  try {
   const second=JSON.parse(roomDb.prepare('SELECT payload FROM round_commits WHERE turn=2').pluck().get())
   assert.equal(second.reason,'timeout');assert.equal(second.skipped.length,6)
  } finally {roomDb.close()}
  host=open()
  assert.equal(host.snapshot('qa-a').value.battleId,paired.battleId)
 } finally {
  host?.close();db.close()
  for(const name of readdirSync(dir))unlinkSync(join(dir,name))
  rmdirSync(dir)
  if(prior===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=prior
 }
})
