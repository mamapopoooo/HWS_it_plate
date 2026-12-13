// HUMAN_PVP_QA_ONLY. Same fictional arrivals; no networking, wallets, or ranking changes.
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import {createHumanPvpQueue} from './six-human-queue.mjs'
import {buildRankedAiFallback} from './six-human-ranked-fallback.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
const maxWaitMs=90000
const players=[
 ['Ava','SILVER',1100,0],['Liam','SILVER',1118,3],['Mia','GOLD',1470,1],['Noah','GOLD',1494,4],
 ['Zoe','SILVER',1160,11],['Ethan','SILVER',1195,14],['Nora','GOLD',1510,15],['Owen','GOLD',1532,18],
 ['Ivy','DIAMOND',2200,0],['Lucas','DIAMOND',2220,24],['Ella','DIAMOND',2340,28],['James','DIAMOND',2392,47],
 ['Ruby','MASTER',3000,0],['Leo','MASTER',3300,6],['Maya','MASTER',3520,7,12],['Aria','MASTER',3130,40],
 ['Theo','DIAMOND',2600,33],['Iris','DIAMOND',2470,49],['Eli','DIAMOND',2670,85],['Chloe','MASTER',3650,58,75],
].map(([name,band,rank,time,cancel])=>({name,band,rank,at:time*1000,
 cancel:cancel===undefined?null:cancel*1000,team:[0,1,2].map(i=>name+'-'+i)}))
const roster=new Map(players.map(p=>[p.name,p]))
assert.equal(roster.size,20)
const season='synthetic-season',ruleVersion='qa-v1'
const profiles=new Map(['ward','heal','cleave'].map((move,i)=>['qa-bot-'+i,{
 approved:true,version:'qa-v1',hp:60,speed:50,skills:['hit',move]
}]))
const catalog=[
 ['diamond-near-2200','DIAMOND',2205],['diamond-near-2350','DIAMOND',2355],['diamond-near-2520','DIAMOND',2520],
 ['master-near-3000','MASTER',3025],['master-near-3150','MASTER',3150],
 ['master-unapproved','MASTER',3304,{approved:false}],['diamond-wrong-rule','DIAMOND',2601,{ruleVersion:'outdated'}],
 ['diamond-wrong-season','DIAMOND',2672,{season:'prior'}],
].map(([id,tier,score,override])=>({id,tier,score,season,ruleVersion,enabled:true,approved:true,teams:[...profiles.keys()],...override}))
const pctl=(rows,p)=>{const ordered=[...rows].sort((a,b)=>a-b);return ordered[Math.ceil(ordered.length*p)-1]??null}
const seconds=n=>Number((n/1000).toFixed(3))

function replay(afterMs,scoreWindow){
 const db=new Database(':memory:')
 try{
  let now=0
  const lookup=(name,team)=>{
   const p=roster.get(name)
   if(!p||JSON.stringify(p.team)!==JSON.stringify(team))return null
   return {season,ruleVersion,band:p.band,rank:p.rank,pets:team.map((id,i)=>({
    id,template:'qa-human-'+i,profileVersion:'qa-v1',hp:60,speed:55,skills:['hit']
   }))}
  }
  const cfg={enabled:true,approved:true,season,ruleVersion,minimumRank:2000,
    highRankBands:['DIAMOND','MASTER'],scoreWindow,profiles,catalog}
  const q=createHumanPvpQueue(db,{lookup,clock:()=>now,scoreWindow,maxWaitMs,
   fallback:buildRankedAiFallback({afterMs,readPolicy:()=>cfg})})
  const events=[...new Set(players.flatMap(p=>[p.at,p.cancel,p.at+afterMs+1,p.at+maxWaitMs]).filter(t=>t!==null))].sort((a,b)=>a-b)
  const sample=new Map(), rooms=new Map()
  const collect=()=>{
   for(const p of players){
    if(sample.get(p.name)?.kind!=='waiting')continue
    const status=q.status(p.name)
    if(status.status!=='matched')continue
    const room=q.loadAdmission(status.battleId)
    const kind=status.opponentKind==='ranked-ai'?'ai':'human'
    if(kind==='ai'){
     assert.equal(room.enemy.role,'ranked-ai');assert.equal(room.settlement,'disabled');assert.equal(room.rewardEnabled,false)
     assert(now-p.at>afterMs)
    }
    rooms.set(status.battleId,kind)
    sample.set(p.name,{kind,wait:now-p.at})
   }
  }
  for(const instant of events){
   now=instant
   // Expire at the hard limit before same-instant new traffic can prune the old row.
   for(const p of players.filter(p=>p.at+maxWaitMs===now&&sample.get(p.name)?.kind==='waiting')){
    assert.equal(q.settle(p.name).reason,'QUEUE_EXPIRED')
    sample.set(p.name,{kind:'unmatched',wait:now-p.at})
   }
   for(const p of players.filter(p=>p.cancel===now&&sample.get(p.name)?.kind==='waiting')){
    assert.equal(q.cancel(p.name).status,'idle')
    sample.set(p.name,{kind:'cancelled',wait:now-p.at})
   }
   for(const p of players.filter(p=>p.at===now)){
    sample.set(p.name,{kind:'waiting'})
    assert(q.join(p.name,{teamPetIds:p.team}).ok)
   }
   collect()
   // A failed fallback is not a terminal outcome. The player remains available for a late human until hard expiry.
   for(const p of players.filter(p=>sample.get(p.name)?.kind==='waiting'&&now>p.at+afterMs)){
    q.settle(p.name);collect()
   }
  }
  assert.equal([...sample.values()].filter(x=>x.kind==='waiting').length,0)
  const people=kind=>players.filter(p=>sample.get(p.name).kind===kind).map(p=>p.name)
  const waits=[...sample.values()].filter(x=>['human','ai'].includes(x.kind)).map(x=>x.wait)
  const totalWaits=[...sample.values()].map(x=>x.wait)
  const recap={fallbackAfterS:seconds(afterMs),scoreWindow,hardLimitS:seconds(maxWaitMs),totalPlayers:players.length,
   humanPlayers:people('human').length,humanRate:people('human').length/players.length,humanMatches:[...rooms.values()].filter(x=>x==='human').length,
   markedAiMatches:[...rooms.values()].filter(x=>x==='ai').length,unmatched:people('unmatched'),cancelled:people('cancelled'),
   matchedWaitMedianS:seconds(pctl(waits,0.5)),matchedWaitP90S:seconds(pctl(waits,0.9)),maxObservedWaitS:seconds(Math.max(...totalWaits)),
   ivy:sample.get('Ivy').kind,ella:sample.get('Ella').kind}
  assert.equal(recap.humanMatches*2,recap.humanPlayers)
  assert.equal(recap.humanPlayers+recap.markedAiMatches+recap.unmatched.length+recap.cancelled.length,20)
  assert.equal(db.prepare('SELECT count(*) FROM six_human_admission').pluck().get(),rooms.size)
  assert.equal(db.prepare("SELECT count(*) FROM sqlite_master WHERE name IN ('pvp_rankings','wallet','game_points_records')").pluck().get(),0)
  return recap
 }finally{db.close()}
}
const outcomes=[[15000,60],[35000,60],[35000,40]].map(([after,window])=>replay(after,window))
assert.deepEqual(outcomes.map(x=>[x.humanPlayers,x.markedAiMatches,x.unmatched.length,x.cancelled.length]),[[8,7,3,2],[12,3,3,2],[10,4,4,2]])
assert.equal(outcomes[0].ivy,'ai');assert.equal(outcomes[1].ivy,'human');assert.equal(outcomes[1].ella,'human');assert.equal(outcomes[2].ella,'ai')
assert(outcomes.every(x=>x.unmatched.includes('Leo')&&x.maxObservedWaitS===90))
assert.deepEqual(outcomes,[[15000,60],[35000,60],[35000,40]].map(([after,window])=>replay(after,window)))
console.log(JSON.stringify({fixtureOnly:true,notARecommendation:true,outcomes},null,2))
