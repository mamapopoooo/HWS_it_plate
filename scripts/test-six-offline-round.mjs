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

function fixture() {
  const pets = [
    ['p1',24,78,62,['hit','cleave']], ['p2',62,62,58,['heal','wave']], ['p3',86,86,48,['hit','ward']],
    ['e1',65,65,89,['bite']], ['e2',72,72,73,['thorn']], ['e3',55,55,52,['swoop']],
  ].map(([id,hp,max,speed,skills],i) => ({id,hp,max,speed,skills,shield:0,side:i<3?'player':'enemy'}))
  const choices = [
    ['p1','hit','e1'], ['p2','heal','p1'], ['p3','ward','p1'],
    ['e1','bite','p1'], ['e2','thorn','p3'], ['e3','swoop','p3'],
  ].map(([actor,move,target]) => ({actor,move,target}))
  return { state:{pets,energy:{player:40,enemy:0}}, choices }
}

test('fast ward absorbs 28 before the bite; charged heal resolves last',()=>{
  const {state,choices}=fixture()
  const r=resolve(state,choices)
  assert.equal(r.ok,true)
  assert.deepEqual(Array.from(r.events,e=>[e.actor,e.initiative]),[
    ['p3',103],['e1',89],['e2',73],['p1',62],['e3',52],['p2',32],
  ])
  assert.equal(r.events[0].amount,28)
  assert.equal(r.events[1].absorbed,28)
  assert.equal(r.events[1].loss,4)
  assert.equal(r.events.at(-1).amount,34)
  assert.equal(r.state.pets[0].hp,54)
  assert.equal(r.state.energy.player,0)
})

test('without ward, a KO cancels the actor and late healing cannot revive it',()=>{
  const {state,choices}=fixture()
  choices[2]={actor:'p3',move:'hit',target:'e1'}
  const r=resolve(state,choices)
  assert.equal(r.events[0].ko,true)
  assert.equal(r.events.find(e=>e.actor==='p1').kind,'cancelled')
  assert.equal(r.events.at(-1).kind,'target_down')
  assert.equal(r.events.at(-1).target,'p1')
  assert.equal(r.state.pets[0].hp,0)
  assert.equal(r.state.energy.player,15)
})

for(const [move,index,loss,initiative] of [['cleave',0,13,48],['wave',1,12,40]]) {
  test(move+' hits each enemy once and respects its own shield',()=>{
    const {state,choices}=fixture()
    state.energy.player=100
    state.pets[4].shield=5
    choices[index]={actor:state.pets[index].id,move,target:null}
    const r=resolve(state,choices)
    const hits=Array.from(r.events).filter(e=>e.move===move)
    assert.deepEqual(hits.map(e=>[e.target,e.absorbed,e.loss,e.initiative]),[
      ['e1',0,loss,initiative],['e2',5,loss-5,initiative],['e3',0,loss,initiative],
    ])
  })
}

test('equal initiative uses starting slots despite reversed submissions',()=>{
  const {state,choices}=fixture()
  state.pets[0].speed=89
  const r=resolve(state,choices.reverse())
  assert.deepEqual(Array.from(r.events).filter(e=>e.initiative===89).map(e=>e.actor),['p1','e1'])
})

test('39 cannot fund 25 + 15; reject the whole plan without mutation',()=>{
  const {state,choices}=fixture()
  state.energy.player=39
  const before=structuredClone(state)
  const r=resolve(state,choices)
  assert.equal(r.code,'ENERGY_INSUFFICIENT')
  assert.equal(r.state,state)
  assert.equal(r.events.length,0)
  assert.deepEqual(state,before)
})
