import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import {createApprovedRankSeason} from '../../candidates/ranked-pvp/approved-season.mjs'

assert.equal(createApprovedRankSeason(null)(), null)
const db=new Database(':memory:')
db.exec("CREATE TABLE seasons(id TEXT PRIMARY KEY,start_date INTEGER,end_date INTEGER,is_active INTEGER); INSERT INTO seasons VALUES ('old',100,200,1),('next',200,300,0)")
let id='old',now=100
const gate=createApprovedRankSeason(db,{enabled:true,readApprovedId:()=>id,clock:()=>now})
assert.deepEqual(gate(),{id:'old',approved:true})
now=199
assert.equal(gate().id,'old')
now=200
assert.equal(gate(),null)
db.exec("UPDATE seasons SET is_active=1 WHERE id='next'")
id='next'
assert.equal(gate(),null)
db.exec("UPDATE seasons SET is_active=0 WHERE id='old'")
assert.deepEqual(gate(),{id:'next',approved:true})
now=199
assert.equal(gate(),null)
now=200
id='old'
assert.equal(gate(),null)
id=''
assert.equal(gate(),null)
id='next'
db.exec("UPDATE seasons SET end_date=start_date WHERE id='next'")
assert.equal(gate(),null)
db.close()
console.log('PASS approved ranked season fails closed on stale or ambiguous configuration')
