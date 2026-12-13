import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, unlinkSync, existsSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'
import { createHumanPvpQueue } from './six-human-queue.mjs'

const accounts = ['A','B','C','D','E','F']
const ids = account => [0,1,2].map(i => account + i)
const request = account => ({teamPetIds:ids(account)})
function setup(t, file=':memory:') {
  const db = new Database(file)
  t.after(()=>{ if(db.open) db.close() })
  let now=1000
  const state = new Map(accounts.map(a=>[a,{season:'S1',band:'SILVER',rank:1100,ruleVersion:'r1'}]))
  const lookup = (a, roster) => {
    const p=state.get(a)
    if(!p || !roster.every(id=>ids(a).includes(id))) return null
    return {...p,pets:roster.map(id=>({id,template:'template-'+id,profileVersion:p.ruleVersion,hp:37}))}
  }
  const make = () => createHumanPvpQueue(db,{lookup,clock:()=>now})
  return {db,make,state,advance:amount=>{now+=amount}}
}
test('two distinct humans only; earliest eligible same-band opponent; no plan or profile exposure',t=>{
  const {make,state}=setup(t), q=make()
  assert.equal(q.join('',request('A')).code,'LOGIN_REQUIRED')
  assert.equal(q.join('A',{...request('A'),rank:9999}).code,'INVALID_TEAM')
  assert.equal(q.join('A',{...request('A'),opponent:'B'}).code,'INVALID_TEAM')
  assert.equal(q.join('A',{teamPetIds:['A0','A0','A1']}).code,'INVALID_TEAM')
  assert.equal(q.join('A',request('B')).code,'ADMISSION_UNAVAILABLE')
  for(const [user,change] of [['B',{band:'GOLD'}],['C',{rank:1181}],['D',{season:'S2'}],['E',{ruleVersion:'r2'}]])
    Object.assign(state.get(user),change)
  for (const a of ['B','C','D','E','A']) assert.equal(q.join(a,request(a)).status,'waiting')
  const original=q.status('A')
  assert.deepEqual(q.join('A',request('A')),original)
  assert.equal(q.join('A',{teamPetIds:ids('A').reverse()}).code,'CANCEL_BEFORE_CHANGING_TEAM')
  const f=q.join('F',request('F'))
  assert.deepEqual(Object.keys(f).sort(),['battleId','ok','side','status'])
  assert.equal(f.side,'enemy')
  assert.deepEqual(q.status('A'),{...f,side:'player'})
  for (const a of ['B','C','D','E']) assert.equal(q.status(a).status,'waiting')
  const match=q.loadAdmission(f.battleId)
  assert.equal(match.player.role,'human'); assert.equal(match.enemy.role,'human')
  assert.equal(match.player.account,'A'); assert.equal(match.enemy.account,'F')
  assert.deepEqual(match.player.pets.map(p=>p.id),ids('A'))
  state.get('A').ruleVersion='r2'
  match.player.pets[0].hp=999
  assert.equal(q.loadAdmission(f.battleId).player.pets[0].hp,37)
  assert.equal(q.cancel('A').code,'MATCH_ALREADY_STARTED')
  assert.deepEqual(q.join('F',request('F')),f)
  assert.equal(q.release(f.battleId),2)
  assert.equal(q.release(f.battleId),0)
  assert.equal(q.status('A').status,'idle')
  assert.ok(q.loadAdmission(f.battleId))
})
test('waiting cannot renew its deadline; expired or revoked members are never matched',t=>{
  const {make,state,advance}=setup(t),q=make()
  const a=q.join('A',request('A'))
  advance(60000)
  assert.deepEqual(q.join('A',request('A')),a)
  advance(60000)
  assert.equal(q.status('A').status,'idle')
  assert.equal(q.join('B',request('B')).status,'waiting')
  state.delete('B')
  assert.equal(q.join('C',request('C')).status,'waiting')
  assert.equal(q.status('B').status,'idle')
  assert.equal(q.cancel('C').status,'idle')
  assert.equal(q.join('D',request('D')).status,'waiting')
})
test('recorded room and matched handles are durable and can be loaded through another DB connection',t=>{
  const dir=mkdtempSync(join(tmpdir(),'six-human-queue-')), file=join(dir,'synthetic.sqlite')
  try {
    const a=new Database(file)
    const make=db=>createHumanPvpQueue(db,{clock:()=>1000,lookup:(account,team)=>({
      season:'S1',band:'SILVER',rank:1100,ruleVersion:'r1',
      pets:team.map(id=>({id,template:'test-'+id,profileVersion:'r1'})),
    })})
    let b, first
    try {
      first=make(a)
      assert.equal(first.join('A',request('A')).status,'waiting')
      b=new Database(file)
      const second=make(b), found=second.join('B',request('B'))
      assert.equal(found.status,'matched')
      assert.equal(first.status('A').battleId,found.battleId)
      assert.equal(first.loadAdmission(found.battleId).enemy.account,'B')
      assert.equal(a.prepare('SELECT count(*) AS n FROM six_human_admission').get().n,1)
      a.close()
      assert.equal(second.status('A').battleId,found.battleId)
      assert.equal(second.loadAdmission(found.battleId).player.account,'A')
    } finally { if(a.open)a.close();if(b?.open)b.close() }
  } finally { for(const f of [file,file+'-journal',file+'-wal',file+'-shm']) if(existsSync(f)) unlinkSync(f); rmdirSync(dir) }
})
