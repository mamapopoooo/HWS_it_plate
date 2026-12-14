import {chooseHumanPvpMap,HUMAN_PVP_MAP_V3} from './six-human-pvp-map.mjs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import Database from 'better-sqlite3'
import {createHumanPvpQueue} from './six-human-queue.mjs'
import {openRankedAiPvpRoom} from './six-human-ranked-room.mjs'

const pvp={season:'qa-s1',ruleVersion:'qa-r1',band:'GOLD',rank:1000}
const teamFor=acct=>[0,1,2].map(i=>acct+i)
const pets=(ids)=>ids.map(id=>({id,template:'lynx',profileVersion:'v1',hp:70,speed:40,skills:['hit']}))
const lookup=(acct,ids)=>['A','B'].includes(acct)&&ids.join()===teamFor(acct).join()?{...pvp,pets:pets(ids)}:null
const sample={...pvp,approved:true,account:'SOURCE_ID_NEVER_IN_ADMISSION',draft:'SOURCE_DRAFT_NEVER_IN_ADMISSION',
 pets:pets(['SOURCE_PET_1','SOURCE_PET_2','SOURCE_PET_3']).map(p=>({...p,owner:'SOURCE_OWNER_NEVER_IN_ADMISSION'}))}
const path=process.argv[3]
if(process.argv[2]==='resume') {
 const db=new Database(path)
 const q=createHumanPvpQueue(db,{lookup,clock:()=>1000000,deadlineMirror:{select:()=>sample}})
 assert.deepEqual(q.waitingEntries(),[{account:'A',expiresAt:31000}])
 const result=q.settle('A')
 assert.equal(result.opponentKind,'ranked-ai')
 assert.deepEqual(q.waitingEntries(),[])
 const admission=q.loadAdmission(result.battleId)
 assert.equal(admission.mirror,true)
 assert.equal(admission.mapVersion,HUMAN_PVP_MAP_V3)
 assert.equal(admission.enemy.account,undefined)
 assert.doesNotMatch(JSON.stringify(admission),/SOURCE_/)
 assert.equal(admission.settlement,'disabled')
 assert.equal(admission.rewardEnabled,false)
 process.env.NODE_ENV='development'
 const room=openRankedAiPvpRoom({enabled:true,admission,filename:path+'.room.sqlite'})
 try{
  assert.equal(room.snapshot('A').status,200)
  assert.notEqual(room.snapshot(sample.account).status,200)
 }finally{room.close()}
 db.close()
 console.log(JSON.stringify({battle:result.battleId,map:chooseHumanPvpMap(admission).id}))
} else {
 const folder=mkdtempSync(join(tmpdir(),'mojing-mirror-check-'))
 try{
  let now=1000, calls=0, revoked=false, selection=sample
  const db=new Database(join(folder,'queue.sqlite'))
  const mirror={waitMs:20000,select(profile,window){
    calls++
    assert.deepEqual(profile,pvp)
    assert.equal(window,80)
    return selection
   }}
  const common={lookup:(...args)=>revoked?null:lookup(...args),clock:()=>now}
  const q=createHumanPvpQueue(db,{...common,deadlineMirror:mirror})
  const joinQ=acct=>q.join(acct,{teamPetIds:teamFor(acct)})
  assert.equal(joinQ('A').expiresAt,21000)
  now=20999
  assert.equal(q.settle('A').status,'waiting');assert.equal(calls,0)
  const human=joinQ('B')
  assert.equal(human.status,'matched');assert.equal(human.opponentKind,undefined)
  now=21000
  assert.equal(q.settle('A').battleId,human.battleId);assert.equal(calls,0)
  q.release(human.battleId)
  assert.equal(joinQ('A').expiresAt,41000)
  now=41000
  assert.equal(q.cancel('A').status,'idle')
  assert.equal(q.settle('A').status,'idle');assert.equal(calls,0)
  assert.equal(joinQ('A').expiresAt,61000)
  now=61000;revoked=true
  assert.equal(q.settle('A').code,'ADMISSION_UNAVAILABLE');assert.equal(calls,0)
  revoked=false
  for(const invalid of [{approved:false},{band:'SILVER'},{season:'old'},{ruleVersion:'other'},{rank:1200},{pets:pets(['x','y','z']).map(p=>({...p,skills:['unknown','hit']}))}]){
   selection={...sample,...invalid}
   joinQ('A');now+=20000
   assert.equal(q.settle('A').reason,'NO_EQUIVALENT_AI')
   selection=sample
   assert.equal(q.settle('A').reason,'NO_EQUIVALENT_AI')
   assert.equal(q.status('A').reason,'NO_EQUIVALENT_AI')
   assert.deepEqual(q.waitingEntries(),[])
  }
  joinQ('A');now+=20000
  const mirrorRoom=q.settle('A')
  assert.equal(mirrorRoom.opponentKind,'ranked-ai')
  assert.equal(q.cancel('A').code,'MATCH_ALREADY_STARTED')
  assert.equal(q.settle('A').battleId,mirrorRoom.battleId)
  assert.notEqual(joinQ('B').battleId,mirrorRoom.battleId)
  assert.equal(db.prepare('select count(*) as n from six_human_admission').get().n,2)
  db.close()

  const cold=join(folder,'restart.sqlite')
  let reopened=new Database(cold)
  const initial=createHumanPvpQueue(reopened,{lookup,clock:()=>1000,deadlineMirror:{select:()=>null}})
  assert.equal(initial.join('A',{teamPetIds:teamFor('A')}).expiresAt,31000)
  reopened.close()
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'resume',cold],{encoding:'utf8'})
  assert.equal(child.status,0,child.stderr)
  reopened=new Database(cold)
  const restored=createHumanPvpQueue(reopened,{lookup,clock:()=>1001000,deadlineMirror:{select:()=>null}})
  const resumed=JSON.parse(child.stdout.trim())
  assert.equal(restored.settle('A').battleId,resumed.battle)
  assert.equal(chooseHumanPvpMap(restored.loadAdmission(resumed.battle)).id,resumed.map)
  assert.equal(reopened.prepare('select count(*) as n from six_human_admission').get().n,1)
  reopened.close()
  console.log('PASS: 20/30s, before-deadline human, cancel ordering, revoked, eligibility, one admission, actual ranked room and cross-process recovery')
 }finally{rmSync(folder,{recursive:true,force:true})}
}
