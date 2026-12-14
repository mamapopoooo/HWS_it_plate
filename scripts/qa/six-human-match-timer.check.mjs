import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,realpathSync,lstatSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,basename} from 'node:path'
import Database from 'better-sqlite3'
import {openMatchedHumanPvp} from './six-human-match-host.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const parent=realpathSync(tmpdir()),dir=mkdtempSync(join(parent,'mojing-early-qa-timer-'))
const db=new Database(':memory:')
const profile={season:'qa-timer',ruleVersion:'qa-rule',band:'DIAMOND',rank:2200}
const team=['p1','p2','p3']
const pets=ids=>ids.map(id=>({id,template:'test',profileVersion:'v1',hp:37,speed:50,skills:['hit']}))
let now=10000, chosen=0, armed
const scheduler={
 clock:()=>now,
 setTimer(fn,delay){
  armed={fn,at:now+delay,unref(){}}
  return armed
 },
 clearTimer(handle){if(armed===handle)armed=null},
}
const host=openMatchedHumanPvp({enabled:true,db,directory:dir,lookup:(account,ids)=>account==='qa-user'&&ids.join()===team.join()?{...profile,pets:pets(ids)}:null,
 maxWaitMs:30000,fallback:{afterMs:2600,select(){
  chosen++;return {...profile,kind:'ranked-ai',profileId:'qa-ai',pets:pets(['bot1','bot2','bot3'])}
 }},scheduler})
try{
 assert.equal(host.join('qa-user',{teamPetIds:team}).expiresAt,40000)
 assert.equal(armed.at,12601)
 const early=armed
 now=12600;early.fn()
 assert.equal(chosen,0);assert.equal(host.status('qa-user').status,'waiting')
 assert.equal(armed.at,12601,'an early wake must retain the same absolute fallback target')
 assert.notEqual(armed,early)
 assert.equal(db.prepare('SELECT count(*) FROM six_human_admission').pluck().get(),0)
 early.fn()
 assert.equal(armed.at,12601)
 now=12601;armed.fn()
 assert.equal(chosen,1)
 const matched=host.status('qa-user')
 assert.equal(matched.opponentKind,'ranked-ai')
 assert.equal(host.snapshot('qa-user').value.battleId,matched.battleId)
 assert.equal(db.prepare('SELECT count(*) FROM six_human_admission').pluck().get(),1)
 console.log('PASS Windows synthetic queue clock: early fallback wake rearms the same target; no early admit; actual AI room opened at original target once')
}finally{host.close();db.close();const resolved=realpathSync(dir);assert.equal(dirname(resolved),parent);assert.match(basename(resolved),/^mojing-early-qa-timer-/);assert(!lstatSync(dir).isSymbolicLink());rmSync(resolved,{recursive:true})}
