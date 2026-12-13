import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sides, fixture, plan, clone, worker } from './qa/six-replay-fixture.mjs'

function play(delta,cut) {
  const db={row:fixture(delta)}
  let submit=worker(db)
  for(let turn=1;turn<=12;turn++){
    const send=(side,fault)=>submit(side,turn,'request-'+turn,plan(side),fault)
    const locked=send('player')
    assert.deepEqual(send('player'),locked)
    if(turn===12&&cut){
      const oldSeq=db.row.events.length
      assert.throws(()=>send('enemy',cut),new RegExp(cut))
      assert.equal(db.row.events.length,oldSeq+(cut==='before_commit'?0:8))
      if(cut==='before_commit')assert.deepEqual(Object.keys(db.row.locks).sort(),['enemy','player'])
      db.row=clone(db.row)
      submit=worker(db)
    }
    const receipt=send('enemy')
    const snapshot=clone(db.row)
    assert.deepEqual(send('enemy'),receipt)
    assert.deepEqual(db.row,snapshot)
  }
  assert.equal(db.row.turn,12)
  assert.equal(db.row.events.length,85)
  assert.equal(db.row.events.filter(e=>e.kind==='shield').length,72)
  assert.equal(db.row.events.filter(e=>e.kind==='finished').length,1)
  assert.deepEqual(db.row.events.map(e=>e.seq),Array.from({length:85},(_,i)=>i+1))
  assert.deepEqual(db.row.state.energy,{player:55,enemy:55})
  assert.throws(()=>submit('player',13,'new',plan('player')),/closed turn/)
  return db.row
}
for(const delta of [0,1]){
  test('12 turns; enemy HP deficit '+delta,()=>{
    const clean=play(delta)
    assert.equal(clean.outcome,delta?'player':'draw')
    assert.deepEqual(sides.map(s=>clean.state.pets.filter(p=>p.side===s).reduce((n,p)=>n+p.hp,0)),[90,90-delta])
    for(const cut of ['before_commit','before_reply'])assert.deepEqual(play(delta,cut),clean)
  })
}
