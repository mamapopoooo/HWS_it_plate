import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import Database from 'better-sqlite3'
import {openMatchedHumanPvp} from './six-human-match-host.mjs'
import {createHumanPvpQueue} from './six-human-queue.mjs'
import {buildRankedAiFallback} from './six-human-ranked-fallback.mjs'
import {createFriendlyInvites} from './six-friendly-invites.mjs'
import {openRankedSettlementReview} from './six-human-ranked-review.mjs'
import {openRankedAiPvpRoom} from './six-human-ranked-room.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const root=mkdtempSync(join(tmpdir(),'six-human-ranked-review-'))
const key=join(root,'queue.sqlite'), auth=new Database(key)
const friendly=new Database(join(root,'invites.sqlite'))
const wallets=()=>{
 auth.exec('CREATE TABLE mock_rank_points(account TEXT PRIMARY KEY, amount INTEGER); CREATE TABLE mock_study_wallet(account TEXT PRIMARY KEY, amount INTEGER);')
 auth.exec("INSERT INTO mock_rank_points VALUES('synthetic-a',2200); INSERT INTO mock_study_wallet VALUES('synthetic-a',10);")
}
const team=a=>[0,1,2].map(i=>a+'-'+i)
const lookup=(a,teamIds)=>JSON.stringify(teamIds)===JSON.stringify(team(a))?{
 season:a.startsWith('past-')?'past':'current',band:'DIAMOND',rank:2200,ruleVersion:'v1',
 pets:teamIds.map((id,i)=>({id,template:'template-'+i,profileVersion:'v1',hp:1000,speed:40,skills:['hit','ward']}))
}:null
let host, review
try{
 wallets()
 const invites=createFriendlyInvites(friendly,{enabled:true,lookupTarget:()=>'friendly-b'})
 const invited=invites.send('friendly-a',{recipientCode:'SYNTHETIC-123456'})
 assert.equal(invited.status,201)
 const friendlyId=invites.accept('friendly-b',{inviteId:invited.value.inviteId}).value.battleId
 host=openMatchedHumanPvp({enabled:true,db:auth,lookup,directory:root,turnMs:280})
 function match(a,b){
  assert.equal(host.join(a,{teamPetIds:team(a)}).status,'waiting')
  const result=host.join(b,{teamPetIds:team(b)});assert.equal(result.status,'matched');return result.battleId
 }
 function action(a,turn,confirm){
  const s=host.snapshot(a).value
  assert.equal(s.turn,turn)
  const commands=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({
   actor:p.id,move:'hit',target:s.state.pets.find(x=>x.side!==p.side&&x.hp>0).id
  }))
  const saved=host.draft(a,{battleId:s.battleId,turn,revision:s.own.revision,actions:commands})
  assert.equal(saved.status,200)
  if(confirm){
   const locked=host.confirm(a,{battleId:s.battleId,turn,revision:saved.value.revision,requestId:'synthetic-turn-'+turn})
   assert.equal(locked.status,200)
  }
 }
 function finish(a,b){
  for(let turn=1;turn<=12;turn++){action(a,turn,true);action(b,turn,true)}
  const end=host.snapshot(a).value;assert.equal(end.seq,12);assert(end.outcome)
  return end.outcome
 }
 const rankedId=match('rank-a','rank-b'), winner=finish('rank-a','rank-b')
 const brokenId=match('broken-a','broken-b');finish('broken-a','broken-b')
 const inactiveId=match('idle-a','idle-b'), oneSideId=match('one-a','one-b')
 action('one-a',1,false)
 const outdatedId=match('past-a','past-b')
 const start=Date.now()
 while(Date.now()-start<8000&&[inactiveId,oneSideId].some((_,i)=>host.snapshot(i?'one-a':'idle-a').value.outcome===null))await wait(60)
 for(const a of ['idle-a','one-a'])assert(host.snapshot(a).value.outcome)
 host.close();host=null
 // Refresh live/pending control to ensure its room hasn't timed out to terminal during the idle cases.
 host=openMatchedHumanPvp({enabled:true,db:auth,lookup,directory:root,turnMs:30000});
 const currentLive=match('live-a','live-b');host.close();host=null
 let now=1000
 const profiles=new Map([0,1,2].map(i=>['ai-template-'+i,{approved:true,version:'v1',hp:60,speed:39,skills:['hit']}]))
 const policy={approved:true,enabled:true,season:'current',ruleVersion:'v1',highRankBands:['DIAMOND'],minimumRank:2100,
  scoreWindow:35,profiles,catalog:[{enabled:true,approved:true,season:'current',ruleVersion:'v1',id:'review-ai',tier:'DIAMOND',
   score:2200,teams:[...profiles.keys()]}]}
 const queue=createHumanPvpQueue(auth,{lookup,clock:()=>now,fallback:buildRankedAiFallback({afterMs:500,readPolicy:()=>policy})})
 assert.equal(queue.join('ai-player',{teamPetIds:team('ai-player')}).status,'waiting')
 now=1501
 const ai=queue.settle('ai-player');assert.equal(ai.opponentKind,'ranked-ai')
 const broken=new Database(join(root,brokenId+'.sqlite'))
 try{
  const prior=JSON.parse(broken.prepare('SELECT payload FROM round_commits WHERE turn=6').pluck().get())
  // Known abnormal authority fixture: a spurious earlier terminal event, never supplied through any request.
  broken.prepare('UPDATE round_commits SET payload=? WHERE turn=6').run(JSON.stringify({...prior,outcome:'draw'}))
 }finally{broken.close()}
 const watched=readdirSync(root).filter(x=>x.endsWith('.sqlite'))
 const digest=()=>watched.map(x=>createHash('sha256').update(readFileSync(join(root,x))).digest('hex'))
 const before=digest()
 review=openRankedSettlementReview({enabled:true,directory:root,activeSeason:'current'})
 const rejected=[[friendlyId,'friendly_no_rank'],[ai.battleId,'policy_pending'],[outdatedId,'season_ineligible'],
  [inactiveId,'not_enough_participation'],[oneSideId,'not_enough_participation'],[brokenId,'invalid_authority']]
 for(const [id,status] of rejected){
  const r=review.inspect(id);assert.deepEqual(r,{status,rankWritten:false,rewardEnabled:false})
 }
 assert.equal(review.inspect(currentLive).status,'pending')
 assert.equal(review.inspect(rankedId,{winner:'enemy',points:99}).status,'invalid_request')
 const accepted=review.inspect(rankedId)
 assert.equal(accepted.status,'reviewable');assert.equal(accepted.report.outcome,winner)
 assert.equal(accepted.report.participation,'both');assert.equal(accepted.replayed,false);assert.equal(accepted.rankWritten,false)
 assert.deepEqual(review.inspect(rankedId),{...accepted,replayed:true})
 review.close();review=openRankedSettlementReview({enabled:true,directory:root,activeSeason:'current'})
 assert.deepEqual(review.inspect(rankedId),{...accepted,replayed:true})
 const audit=new Database(join(root,'review.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(audit.prepare('SELECT count(*) FROM qa_ranked_reviews').pluck().get(),1)}finally{audit.close()}
 assert.deepEqual(digest(),before)
 assert.deepEqual(auth.prepare('SELECT amount FROM mock_rank_points').pluck().all(),[2200])
 assert.deepEqual(auth.prepare('SELECT amount FROM mock_study_wallet').pluck().all(),[10])
 review.close();review=null
 // Three complete games from the actual server-owned AI room; equal starting Rank in all games.
 const scoringLookup=(a,ids)=>{
  const base=lookup(a,ids), move=a.endsWith('-win')?'bite':a.endsWith('-loss')?'thorn':'hit'
  return {...base,pets:base.pets.map(p=>({...p,hp:2000,skills:move==='hit'?['hit']:['hit',move]}))}
 }
 for(const profile of profiles.values())profile.hp=2000
 const rankingQueue=createHumanPvpQueue(auth,{lookup:scoringLookup,clock:()=>now,fallback:buildRankedAiFallback({afterMs:500,readPolicy:()=>policy})})
 const aiResults=[]
 for(const [suffix,move,outcome,delta] of [['win','bite','player',16],['loss','thorn','enemy',-16],['draw','hit','draw',0]]){
  const account='rated-ai-'+suffix
  assert.equal(rankingQueue.join(account,{teamPetIds:team(account)}).status,'waiting')
  now+=501
  const matched=rankingQueue.settle(account);assert.equal(matched.opponentKind,'ranked-ai')
  const battle=matched.battleId
  const room=openRankedAiPvpRoom({enabled:true,admission:rankingQueue.loadAdmission(battle),filename:join(root,battle+'.sqlite')})
  try{
   for(let turn=1;turn<=12;turn++){
    const s=room.snapshot(account).value
    const actions=s.state.pets.filter(p=>p.side==='player'&&p.hp>0).map(p=>({actor:p.id,move,target:s.state.pets.find(q=>q.side==='enemy'&&q.hp>0).id}))
    const draft=room.draft(account,{battleId:battle,turn,revision:s.own.revision,actions});assert.equal(draft.status,200)
    assert.equal(room.confirm(account,{battleId:battle,turn,revision:draft.value.revision,requestId:'qa-rank-'+turn}).status,200)
   }
   assert.equal(room.snapshot(account).value.outcome,outcome)
  }finally{room.close()}
  aiResults.push([battle,outcome,delta])
 }
 review=openRankedSettlementReview({enabled:true,directory:root,activeSeason:'current',qaRank:true})
 assert.equal(review.inspect(friendlyId).status,'friendly_no_rank')
 assert.equal(review.inspect(currentLive).status,'pending')
 assert.equal(review.inspect(outdatedId).status,'season_ineligible')
 const ratedHuman=review.inspect(rankedId)
 assert.equal(ratedHuman.status,'ranked'); assert.equal(ratedHuman.report.rank.length,2)
 assert.equal(ratedHuman.report.rank[0].delta,winner==='draw'?0:winner==='player'?16:-16)
 assert.equal(ratedHuman.report.rank[0].delta+ratedHuman.report.rank[1].delta,0)
 for(const [battle,outcome,delta] of aiResults){
  const r=review.inspect(battle)
  assert.equal(r.status,'ranked');assert.equal(r.rankWritten,true);assert.equal(r.rewardEnabled,false)
  assert.equal(r.report.opponentKind,'ranked-ai');assert.equal(r.report.outcome,outcome)
  assert.deepEqual(r.report.rank,[{side:'player',before:2200,delta,after:2200+delta}])
  assert.deepEqual(review.inspect(battle),{...r,replayed:true})
 }
 review.close();review=openRankedSettlementReview({enabled:true,directory:root,activeSeason:'current',qaRank:true})
 assert.equal(review.inspect(aiResults[0][0]).replayed,true)
 const scores=new Database(join(root,'scored-review.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(scores.prepare('SELECT count(*) FROM qa_rank_receipts').pluck().get(),5)}finally{scores.close()}
 assert.deepEqual(auth.prepare('SELECT amount FROM mock_rank_points').pluck().all(),[2200])
 assert.deepEqual(auth.prepare('SELECT amount FROM mock_study_wallet').pluck().all(),[10])
 process.env.NODE_ENV='production'
 assert.throws(()=>openRankedSettlementReview({enabled:true,directory:root,activeSeason:'current'}),/disabled/)
 console.log('PASS Windows ranked QA: real AI win/loss/draw +16/-16/0, same human rule; restart replay once; friendly and real ledgers unchanged')
}finally{
 review?.close();host?.close();friendly.close();auth.close()
 for(const name of readdirSync(root))unlinkSync(join(root,name))
 if(existsSync(root))rmdirSync(root)
}
