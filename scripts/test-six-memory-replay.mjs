import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

// Test the resolver shipped inside the offline page, without running its UI.
const html = readFileSync(new URL('../docs/previews/mojing-six-tactics-v8.html', import.meta.url), 'utf8')
const start = 'const resolveSixRound ='
const end = 'function lockRound()'
const first = html.indexOf(start)
const last = html.indexOf(end, first)
assert(first >= 0 && last > first && html.indexOf(start, first + 1) === -1, 'Offline resolver boundary changed')
assert.match(html.slice(last, html.indexOf('function action(step)', last)), /resolveSixRound\(input, order\(\)\)/)
const resolve = runInNewContext(html.slice(first, last) + '\nresolveSixRound', { structuredClone })

const sides = ['player','enemy']
function fixture(delta=0) {
  const pets=sides.flatMap(side=>[0,1,2].map(i=>({
    side,id:side+i,hp:30-(side==='enemy'&&i===0?delta:0),max:30,
    speed:60-i,shield:0,skills:['ward'],
  })))
  return {turn:1,state:{pets,energy:{player:100,enemy:100}},locks:{},receipts:{},events:[],outcome:null}
}
const plan=side=>[0,1,2].map(i=>({actor:side+i,move:'ward',target:side+i}))
const clone=x=>JSON.parse(JSON.stringify(x))

// db.row is the entire fake transaction boundary; the worker owns no recovery state.
function worker(db) {
  return function submit(side,turn,id,actions,cut) {
    assert(sides.includes(side))
    const key=JSON.stringify([side,id]), body=JSON.stringify([turn,actions])
    let row=db.row
    if(Object.hasOwn(row.receipts,key)){
      const old=row.receipts[key]
      assert.equal(old.body,body,'conflicting retry')
      return old.receipt
    }
    assert(!row.outcome && turn===row.turn,'closed turn')
    const expected=plan(side)
    assert.deepEqual(actions,expected,'only self-ward fixture plans accepted')
    const lock={key,body,actions:clone(actions)}
    if(row.locks[side]) assert.deepEqual(row.locks[side],lock,'already locked')
    else {
      row=clone(row)
      row.locks[side]=lock
      if(!sides.every(s=>row.locks[s]))row.receipts[key]={body,receipt:{turn,status:'locked'}}
      db.row=row
    }
    if(row.receipts[key])return row.receipts[key].receipt

    const resolved=resolve(row.state,sides.flatMap(s=>row.locks[s].actions))
    assert(resolved.ok)
    const next=clone(row)
    next.state=clone(resolved.state)
    const append=event=>next.events.push({...event,seq:next.events.length+1,turn})
    append({kind:'round_locked'})
    resolved.events.forEach(append)
    if(turn===12){
      const hp=sides.map(s=>next.state.pets.filter(p=>p.side===s).reduce((n,p)=>n+p.hp,0))
      next.outcome=hp[0]===hp[1]?'draw':hp[0]>hp[1]?'player':'enemy'
      append({kind:'finished',reason:'turn_limit',outcome:next.outcome})
    }else{
      for(const s of sides)next.state.energy[s]=Math.min(100,next.state.energy[s]+45)
      for(const p of next.state.pets)p.shield=0
      next.turn++
    }
    next.locks={}
    const receipt={turn,status:'committed',seq:next.events.length}
    next.receipts[key]={body,receipt}
    if(cut==='before_commit')throw Error(cut)
    db.row=next
    if(cut==='before_reply')throw Error(cut)
    return receipt
  }
}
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
