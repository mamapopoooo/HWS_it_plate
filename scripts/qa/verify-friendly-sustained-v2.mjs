import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import express from 'express'
import Sqlite from 'better-sqlite3'
import {setTimeout as pause} from 'node:timers/promises'
import {openClassGameSwitch} from '../../candidates/beta/class-game-switch.mjs'
import { createFriendlyPvpService } from '../../candidates/friendly-pvp/friendly-pvp-service.mjs'
import { createFriendlyRouter } from '../../candidates/friendly-pvp/friendly-http-router.mjs'

assert.equal(process.platform, 'win32')
assert.equal(process.env.NODE_ENV, 'test', 'Explicit NODE_ENV=test required')
assert.deepEqual(process.argv.slice(2), ['--run-qa'])
const ids = Array.from({ length: 50 }, (_, i) => 'fixture-friendly-' + i)
const pairs = new Map(ids.filter((_, i) => i % 2 === 0).map((id, i) => [id, ids[i * 2 + 1]]))
const issued = new Map([...pairs].map(([sender, recipient]) => [sender, { recipient, code: 'QA-CAP-' + randomUUID().slice(0, 12).toUpperCase() }]))
const directory = await mkdtemp(join(tmpdir(), 'mojing-friendly-capacity-'))
const session = new Map(ids.map(id => [id, randomUUID()]))
let actors, host, origin, service, rosterRefresh = 0, count = 0
const timings={}
const gateDb=new Sqlite(':memory:');const scope={allowed:true,campusId:'qa-campus',termId:'qa-term',classId:'qa-class'}
const gate=openClassGameSwitch(gateDb,{enabled:true,readTeacherControl:(id,c)=>id==='qa-teacher'&&c===scope.classId?scope:null,readStudentScope:id=>session.has(id)?scope:null})
let inflight=0,maxInflight=0

const config = {
  enabled: true, directory, mapVersion: 'fixture-friendly-capacity',
  lookupSubject: req => actors.get(req.headers.authorization),
  canPlay: id => session.has(id),
  allowNewAction:id=>gate.admit(id,()=>true)===true,
  allowNewRoom: (sender, recipient) => pairs.get(sender) === recipient,
  lookupContact: (actor, code) => issued.get(actor)?.code === code ? issued.get(actor).recipient : null,
  readOwnRoster: id => [0, 1, 2].map(i => ({
    id: id + '-private-owned-' + i, hp: 40 + rosterRefresh, max: 40 + rosterRefresh,
    shield: 0, speed: 60 - i, skills: ['hit'],
  })),
  allowOrigin: req => req.headers.origin === origin,
}
async function start() {
  actors = new Map([...session].map(([id, token]) => [token, id]))
  service = createFriendlyPvpService(config)
  const app = express()
  app.use('/friendly', createFriendlyRouter({
    pilotApproved: true, service,
    capability: ({ context }) => config.lookupSubject(context)
      ? { status: 200, value: { friendly: true } } : { status: 401, value: null },
  }))
  host = app.listen(0, '127.0.0.1')
  await once(host, 'listening')
  origin = 'http://127.0.0.1:' + host.address().port
}
async function stop() {
  if (host) { await new Promise(done => host.close(done)); host = null }
  if (service) { service.close(); service = null }
}
async function request(phase, id, path, body, status = 200) {
  const start = performance.now()
  maxInflight=Math.max(maxInflight,++inflight);try{
  const headers = { Authorization: session.get(id), Origin: origin }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const reply = await fetch(origin + '/friendly' + path, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000),
  })
  const value = await reply.json()
  ;(timings[phase] ??= []).push(performance.now() - start)
  count++
  assert.equal(reply.status, status, phase + ': ' + JSON.stringify(value))
  assert.equal(reply.headers.get('cache-control'), 'private, no-store')
  assert(!JSON.stringify(value).includes('-private-owned-'))
  return value
  }finally{inflight--}
}
const senders = [...pairs.keys()]
const recipients = [...pairs.values()]
try {
  await start()
  const runStart=performance.now()
  await request('gateClosed',senders[0],'/invite',{recipientCode:issued.get(senders[0]).code},403)
  assert.equal(gate.set('qa-teacher',scope.classId,true).status,200)
  const sent = await Promise.all(senders.map(id => request('invite', id, '/invite', { recipientCode: issued.get(id).code }, 201)))
  assert.equal(new Set(sent.map(i => i.inviteId)).size, 25)
  const inboxes = await Promise.all(recipients.map(id => request('inbox', id, '/inbox')))
  for (let i = 0; i < 25; i++) assert.deepEqual(inboxes[i].invites.map(x => x.inviteId), [sent[i].inviteId])
  rosterRefresh = 5
  const accepted = await Promise.all(recipients.map((id, i) => request('accept', id, '/accept', { inviteId: sent[i].inviteId })))
  assert.equal(new Set(accepted.map(room => room.battleId)).size, 25)
  for (const room of accepted) assert.deepEqual([room.mode, room.ranked, room.rewardEnabled], ['friendly', false, false])
  const snapshots = await Promise.all(ids.map(id => request('snapshot', id, '/snapshot')))
  const plans = await Promise.all(ids.map(async (id, i) => {
    const view = snapshots[i]
    assert.equal(view.battleId, accepted[Math.floor(i / 2)].battleId)
    assert.equal(view.side, i % 2 ? 'enemy' : 'player')
    assert.deepEqual(view.state.pets.map(pet => pet.max), [40, 40, 40, 45, 45, 45])
    const target = view.state.pets.find(pet => pet.side !== view.side).id
    const actions = view.state.pets.filter(pet => pet.side === view.side).map(pet => ({ actor: pet.id, move: 'hit', target }))
    const draft = await request('draft', id, '/draft', { battleId: view.battleId, turn: view.turn, revision: view.own.revision, actions })
    return { actions, body: { battleId: view.battleId, turn: view.turn, revision: draft.revision, requestId: randomUUID() } }
  }))
  await stop()
  rosterRefresh = 10
  for (const id of ids) session.set(id, randomUUID())
  await start()
  const restored = await Promise.all(ids.map(id => request('restore', id, '/snapshot')))
  for (let i = 0; i < ids.length; i++) {
    const old = snapshots[i], now = restored[i]
    assert.deepEqual([now.battleId, now.turn, now.seq, now.deadline, now.state], [old.battleId, old.turn, old.seq, old.deadline, old.state])
    assert.deepEqual([now.own.revision, now.own.actions], [plans[i].body.revision, plans[i].actions])
  }
  const receipts = await Promise.all(ids.map((id, i) => request('confirm', id, '/confirm', plans[i].body)))
  const retried = await Promise.all(ids.map((id, i) => request('retry', id, '/confirm', plans[i].body)))
  assert.deepEqual(retried, receipts)
  const firstCommits=new Map()
  const played = await Promise.all(ids.map(id => request('after', id, '/snapshot')))
  for (const [i, room] of accepted.entries()) {
    const [left, right] = played.slice(i * 2, i * 2 + 2)
    assert.equal(left.battleId, room.battleId)
    assert.equal(right.battleId, room.battleId)
    assert.equal(left.seq, 1)
    assert.deepEqual(right.last, left.last)
    const db = new Sqlite(join(directory, 'room-' + room.battleId + '.sqlite'), { readonly: true, fileMustExist: true })
    try { const row=db.prepare('SELECT turn,payload FROM round_commits').get(); assert(row); firstCommits.set(room.battleId,row); assert.equal(db.prepare('SELECT COUNT(*) FROM round_commits').pluck().get(), 1) }
    finally { db.close() }
  }
  let observed=0,failure=null
  await Promise.all(ids.map(async(id,i)=>{
    try{for(let n=0;n<8;n++){
      await pause(7600+i*6);if(failure)return
      const inbox=await request('sustainedInbox',id,'/inbox')
      assert(Array.isArray(inbox.invites));observed++
    }}catch(e){failure??=e}
  }))
  if(failure)throw failure
  assert.equal(observed,400)
  let extraIdleCommits=0
  for(const room of accepted){
    const db=new Sqlite(join(directory,'room-'+room.battleId+'.sqlite'),{readonly:true,fileMustExist:true})
    try{const rows=db.prepare('SELECT turn,payload FROM round_commits WHERE battle=? ORDER BY turn').all(room.battleId);assert.deepEqual(rows[0],firstCommits.get(room.battleId));assert(rows.every((r,i)=>r.turn===rows[0].turn+i));extraIdleCommits+=rows.length-1}finally{db.close()}
  }
  const durationSec=+((performance.now()-runStart)/1000).toFixed(2)
  const p95 = Object.fromEntries(Object.entries(timings).map(([phase, t]) =>
    [phase, Math.round(t.toSorted((a, b) => a - b)[Math.ceil(t.length * .95) - 1])]))
  console.log(JSON.stringify({ sessions: 50, invitedRooms: 25, restored: 50, initialCommittedRounds: 25, initialConfirmExactRetryMatches: 50, requests: count, p95, maxInflight, durationSec, unexpectedErrors:0, duplicateOrIncorrectReceipts:0, staggeredInboxGETReads:observed, normalTimeoutCommittedRounds:extraIdleCommits }))
} finally {
  await stop()
  gateDb.close()
  for (const file of await readdir(directory)) {
    assert.match(file, /^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
    await unlink(join(directory, file))
  }
  await rmdir(directory)
}
