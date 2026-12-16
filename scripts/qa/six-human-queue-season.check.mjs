import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import {createHumanPvpQueue} from './six-human-queue.mjs'

const db = new Database(':memory:')
let now = 1000
let season = 'old'
let mirrorCalls = 0
const queue = createHumanPvpQueue(db, {
  clock: () => now,
  lookup: (_, ids) => ({ season, ruleVersion: 'qa', band: 'GOLD', rank: 1000,
    pets: ids.map(id => ({ id, template: 'lynx', profileVersion: 'v1' })) }),
  deadlineMirror: { select: () => { mirrorCalls++; return null } },
})
const join = id => queue.join(id, {teamPetIds: [id+'0', id+'1', id+'2']})
assert.equal(join('A').status, 'waiting')
season = 'new'
assert.equal(queue.status('A').reason, 'SEASON_CHANGED')
assert.equal(join('B').status, 'waiting')
assert.equal(queue.status('A').status, 'idle')
const pair = join('A')
assert.equal(pair.status, 'matched')
assert.equal(queue.loadAdmission(pair.battleId).season, 'new')
assert.equal(join('C').status, 'waiting')
now = 31000
season = 'next'
assert.equal(queue.settle('C').code, 'SEASON_CHANGED')
assert.equal(mirrorCalls, 0)
assert.equal(queue.status('B').battleId, pair.battleId)
assert.equal(queue.loadAdmission(pair.battleId).season, 'new')
db.close()
console.log('PASS waiting tickets stay in their admitted season')
