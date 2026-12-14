// HUMAN_PVP_QA_ONLY. Normal, bounded Windows loopback traffic; no production data or routes.
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,realpath,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename,dirname,join} from 'node:path'
import {performance} from 'node:perf_hooks'
import {DatabaseSync} from 'node:sqlite'
import express from 'express'
import Database from 'better-sqlite3'
import walletFixture from './study-coins/dual-wallet.check.cjs'
import {createVersionedStudyFixture} from './study-coins/versioned-study-fixture.mjs'
import {startPvpQaLobby} from './six-pvp-qa-lobby.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),MOJING_STUDY_SESSION_QA:'1',MOJING_STUDY_WALLET_QA:'1'})
const {db,initDb}=await import('../../server/db.js')
const {migrateV2}=await import('../../server/game/migrate-v2.js')
const {migrateV3}=await import('../../server/game/migrate-v3.js')
const {migrateRoster}=await import('../../server/game/migrate-roster.js')
const {default:authRoutes}=await import('../../server/routes/auth.js')
const {default:gameV2}=await import('../../server/routes/game-v2.js')
const {authMiddleware}=await import('../../server/middleware/auth.js')
const {mountStudyPreview,previewPath}=await import('./study-coins/study-signed-preview.mjs')
initDb();migrateV2();migrateV3();migrateRoster()

const grade='G7',unit='demo-multiply',version='v1', classId='qa-mixed-class', season='qa-mixed-season'
const clock=()=>Date.parse('2026-12-13T10:00:00Z')
const quizDb=new DatabaseSync(':memory:'),walletDb=new DatabaseSync(':memory:')
const quiz=createVersionedStudyFixture({clock,database:quizDb})
walletFixture.setup(walletDb)
const draft=quiz.stageDraft({synthetic:true,groups:[{grade,unit,unitVersion:version,
 questions:Array.from({length:10},(_,i)=>({questionId:unit+'-'+i,version,type:'short',stem:(i+11)+' \u00d7 7 = ?',answers:[String((i+11)*7)]}))}]})
assert.equal(draft.ok,true,JSON.stringify(draft.issues))
assert.equal(quiz.simulateApproval({grade,unit,version,digest:draft.digest,expectedCurrent:null,checked:true}).ok,true)
const grants=new Map([[classId,{grade,unit,version,digest:draft.digest,openingId:1}]])
db.prepare('INSERT INTO classes(id,name) VALUES(?,?)').run(classId,'Synthetic Mixed Class')
const roster=Array.from({length:300},(_,i)=>({number:'991227'+i.toString().padStart(3,'0'),name:'Synthetic Mixed '+i,actor:'qa-mixed-'+i}))
const addStudent=db.prepare('INSERT INTO students(id,class_id,name,student_no,grade) VALUES(?,?,?,?,7)')
db.transaction(()=>roster.forEach(({actor,name,number})=>addStudent.run(actor,classId,name,number)))()
const accounts=roster.map(r=>r.actor),cookieByActor=new Map(accounts.map(actor=>[actor,'qa_mixed='+randomUUID()]))
const actorByCookie=new Map([...cookieByActor].map(([actor,cookie])=>[cookie,actor]))
const actorByStudent=new Map()
const team=actor=>[0,1,2].map(i=>actor+'-'+i)
const lookup=(actor,ids)=>cookieByActor.has(actor)&&ids.join()===team(actor).join()?{season,ruleVersion:'qa-v1',band:'SILVER',rank:1100,
 pets:ids.map((id,i)=>({id,template:'qa-pet-'+i,profileVersion:'v1',hp:12,speed:60-i,skills:['hit']}))}:null
const allowed=new Map([['/lobby/enter','POST'],['/pvp/queue','GET,POST'],['/pvp/snapshot','GET'],['/pvp/draft','POST'],['/pvp/confirm','POST']])
const app=express()
app.use('/api/auth',express.json(),authRoutes)
app.use('/api/game/v2',gameV2)
assert.equal(mountStudyPreview(app,{env:process.env,quiz,approvedByClass:grants,walletDb,walletClock:clock}),true)
let pvp
app.use('/mixed',authMiddleware,express.json(),async(req,res)=>{
 const cookie=cookieByActor.get(actorByStudent.get(req.userId))
 if(!cookie||!allowed.get(req.path)?.split(',').includes(req.method)||req.url!==req.path)return res.sendStatus(404)
 try{
  const body=req.method==='POST'?JSON.stringify(req.body):undefined
  const r=await fetch(pvp.origin+req.path,{method:req.method,headers:{Cookie:cookie,
   ...(body===undefined?{}:{'Content-Type':'application/json'})},body,signal:AbortSignal.timeout(15000)})
  res.status(r.status).set('Cache-Control','private, no-store').json(await r.json())
 }catch(e){res.status(503).json({code:'QA_UPSTREAM',kind:e.name})}
})
const server=app.listen(0,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const loginPath='/api/auth/student/login',boardPath='/api/game/v2/ranking/points'
const summarize=times=>{
 const sorted=times.toSorted((a,b)=>a-b)
 return {n:sorted.length,p95Ms:Math.round(sorted[Math.ceil(sorted.length*.95)-1]),maxMs:Math.round(sorted.at(-1))}
}
async function request(path,body,token){
 const result=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{
  ...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},
  body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
 assert.equal(result.status,200,path+' '+(result.ok?'':await result.text()))
 return result.json()
}
const loginArgs=actor=>({studentNo:actor.number,realName:actor.name})
const total=(sql,table)=>sql.prepare('SELECT count(*) AS n FROM '+table).get().n
const oldSnapshot=()=>({
 balance:db.prepare("SELECT id,game_points FROM users WHERE role='student' ORDER BY id").all(),
 classroom:db.prepare('SELECT id,total_points FROM students ORDER BY id').all(),
 points:db.prepare('SELECT * FROM game_points_records ORDER BY id').all(),
 rank:db.prepare('SELECT * FROM pvp_rankings ORDER BY user_id,season_id').all(),
 skins:db.prepare('SELECT * FROM player_character_skins ORDER BY user_id').all(),
})

async function wave(offset,counts){
 const [fighters,learners,shoppers,rankers]=counts, sessions=counts.reduce((a,b)=>a+b),started=performance.now()
 const root=await mkdtemp(join(tmpdir(),'six-human-ranked-review-mixed-'))
 const measurements={},peakByGroup={},groups={}
 let inFlight=0,peakInFlight=0, totalRequests=0
 const call=async(group,phase,path,body,token)=>{
  const start=performance.now()
  inFlight++;groups[group]=(groups[group]??0)+1;peakInFlight=Math.max(peakInFlight,inFlight)
  peakByGroup[group]=Math.max(peakByGroup[group]??0,groups[group])
  try{return await request(path,body,token)}
  finally{(measurements[group+'.'+phase]??=[]).push(performance.now()-start);inFlight--;groups[group]--;totalRequests++}
 }
 try{
  pvp=await startPvpQaLobby({enabled:true,accounts,lookupAccount:cookie=>actorByCookie.get(cookie),lookup,ownTeam:team,
   lookupTarget:()=>null,directory:root,turnMs:30000,maxWaitMs:90000,qaRankSeason:season})
  assert.equal(new URL(pvp.origin).hostname,'127.0.0.1')
  const registered=roster.slice(offset,offset+sessions)
  const alias=registered.map((r,i)=>({...r,group:i<fighters?'pvp':i<fighters+learners?'study':i<fighters+learners+shoppers?'shop':'board'}))
  const users=await Promise.all(alias.map(async entry=>{
   const {token,user}=await call(entry.group,'login',loginPath,loginArgs(entry))
   assert.equal(user.id,entry.userId)
   return {...entry,token}
  }))
  const handle=(entry,phase,path,body)=>call(entry.group,phase,path,body,entry.token)
  const duel=users.slice(0,fighters), study=users.slice(fighters,fighters+learners), shop=users.slice(fighters+learners,fighters+learners+shoppers)
  const board=users.filter(x=>x.group==='board')
  const checkBoard=async(entry,label)=>{
   const r=await handle(entry,label,boardPath)
   assert.equal(r.rankings.length,100)
   assert(r.rankings.every(x=>Object.keys(x).sort().join(',')==='game_points,is_me,points,rank'))
  }
  const other=async()=>{
   await Promise.all([
    ...study.map(async entry=>{
     const quiz=await handle(entry,'start',previewPath+'/start',{unit})
     assert.equal(quiz.questions.length,5)
     const answers=Object.fromEntries(quiz.questions.map(({id,prompt})=>{
      const m=/^(\d+) \u00d7 (\d+)/.exec(prompt);assert(m);return [id,String(+m[1]*+m[2])]
     }))
     const grade=await handle(entry,'submit',previewPath+'/submit',{attemptId:quiz.attemptId,answers})
     assert.equal(grade.correct,5);assert.equal(grade.coinEligible,true)
     const claim=await handle(entry,'claim',previewPath+'/claim',{attemptId:quiz.attemptId})
     assert.equal(claim.credited,10);assert.equal(claim.replayed,false)
     const again=await handle(entry,'claimReplay',previewPath+'/claim',{attemptId:quiz.attemptId})
     assert.equal(again.credited,0);assert.equal(again.receipt,claim.receipt)
    }),
    ...shop.map(async entry=>{
     const prior=await handle(entry,'quote',previewPath+'/wallet')
     assert.deepEqual([prior.balance,prior.price,prior.owned],[25,20,false])
     const buy=await handle(entry,'testPurchase',previewPath+'/test-purchase',{sku:prior.sku})
     const repeat=await handle(entry,'purchaseReplay',previewPath+'/test-purchase',{sku:prior.sku})
     assert.equal(buy.replayed,false);assert.equal(repeat.replayed,true);assert.equal(repeat.receipt,buy.receipt)
     const after=await handle(entry,'wallet',previewPath+'/wallet')
     assert.deepEqual([after.balance,after.owned],[5,true])
    }),
    ...board.map(entry=>checkBoard(entry,'anonTop100')),
   ])
  }
  await Promise.all(duel.map(entry=>handle(entry,'enter','/mixed/lobby/enter',{mode:'ranked'})))
  await Promise.all(duel.map(entry=>handle(entry,'join','/mixed/pvp/queue',{teamPetIds:team(entry.actor)})))
  const initial=await Promise.all(duel.map(entry=>handle(entry,'snapshot','/mixed/pvp/snapshot')))
  let live=initial,rounds=0,overlap=false,terminalOverlap=false,mixed
  for(let n=0;n<12;n++){
   const batch=duel.flatMap((entry,i)=>live[i].outcome?[]:[{entry,i,view:live[i]}])
   if(!batch.length)break
   const drafts=await Promise.all(batch.map(async({entry,i,view})=>{
    const contenders=view.state.pets.filter(p=>p.side===view.side&&p.hp),targets=view.state.pets.filter(p=>p.side!==view.side&&p.hp)
    const actions=contenders.map((p,i)=>({actor:p.id,move:'hit',target:targets[i%targets.length].id}))
    const data={battleId:view.battleId,turn:view.turn,revision:view.own.revision,actions}
    const reply=await handle(entry,'draft','/mixed/pvp/draft',data)
    return {entry,i,view,confirm:{battleId:view.battleId,turn:view.turn,revision:reply.revision,requestId:randomUUID()}}
   }))
   const confirming=Promise.all(drafts.map(d=>handle(d.entry,'confirm','/mixed/pvp/confirm',d.confirm)))
   if(!mixed){
    mixed=other()
    overlap=['pvp','study','shop','board'].every(group=>groups[group]>0)
    await Promise.all([confirming,mixed])
   }else {
    const parallel=Promise.all([
     ...study.map(entry=>handle(entry,'refreshWallet',previewPath+'/wallet')),
     ...shop.map(entry=>handle(entry,'refreshWallet',previewPath+'/wallet')),
     ...board.map(entry=>checkBoard(entry,'refreshTop100')),
    ])
    terminalOverlap=['pvp','study','shop','board'].every(group=>groups[group]>0)
    await Promise.all([confirming,parallel])
   }
   const done=await Promise.all(drafts.map(d=>handle(d.entry,'roundRead','/mixed/pvp/snapshot')))
   done.forEach((v,j)=>{assert.equal(v.seq,drafts[j].view.seq+1);assert.equal(v.last.reason,'confirmed');live[drafts[j].i]=v})
   rounds+=drafts.length/2
  }
  assert.equal(overlap,true);assert.equal(terminalOverlap,true)
  const rooms=new Map()
  for(const s of live){
   assert(s.outcome);assert(s.rankReceipt)
   assert.equal(s.rankReceipt.before,1100)
   const peers=rooms.get(s.battleId)??[];peers.push(s);rooms.set(s.battleId,peers)
  }
  assert.equal(rooms.size,fighters/2)
  for(const pair of rooms.values()){
   assert.equal(pair.length,2)
   assert.deepEqual([pair[0].seq,pair[0].outcome,pair[0].last],[pair[1].seq,pair[1].outcome,pair[1].last])
   assert.deepEqual(pair.map(s=>s.rankReceipt.delta).sort((a,b)=>a-b),[-16,16])
  }
  const audit=new Database(join(root,'scored-review.sqlite'),{readonly:true,fileMustExist:true})
  try{assert.equal(total(audit,'qa_ranked_reviews'),fighters/2);assert.equal(total(audit,'qa_rank_receipts'),fighters)}
  finally{audit.close()}
  for(const [entries,kind,amount,newBalance] of [[study,'daily',10,25],[shop,'purchase',-20,5]]){
   for(const a of entries){
    const ledger=walletDb.prepare('SELECT kind,currency,delta FROM ledger WHERE account=?').all(a.userId)
    assert.deepEqual(ledger.map(x=>[x.kind,x.currency,x.delta]),[[kind,'coin',amount]])
    assert.equal(walletDb.prepare("SELECT balance FROM wallet WHERE account=? AND currency='coin'").get(a.userId).balance,newBalance)
   }
  }
  return {registered:300,sessions,mix:{fighters,learners,shoppers,rankers},rooms:rooms.size,rounds,
   overlapAtFirstConfirm:overlap,overlapDuringTerminalRound:terminalOverlap,rankReceipts:fighters,totalRequests,peakInFlight,peakByGroup,durationMs:Math.round(performance.now()-started),
   timings:Object.fromEntries(Object.entries(measurements).map(([k,v])=>[k,summarize(v)]))}
 }finally{
  await pvp?.close();pvp=null
  const resolved=await realpath(root)
  assert.equal(dirname(resolved),await realpath(tmpdir()))
  assert.match(basename(resolved),/^six-human-ranked-review-mixed-/)
  await rm(resolved,{recursive:true,force:true})
 }
}

try{
 for(let i=0;i<roster.length;i+=25){
  await Promise.all(roster.slice(i,i+25).map(async entry=>{
   const {user,token}=await request(loginPath,loginArgs(entry))
   assert(token);assert(!actorByStudent.has(user.id));actorByStudent.set(user.id,entry.actor);entry.userId=user.id
  }))
 }
 assert.equal(actorByStudent.size,300)
 const shoppers=new Set([...roster.slice(36,44),...roster.slice(104,116)].map(x=>x.userId))
 const wallet=walletDb.prepare("INSERT INTO wallet VALUES (?,'coin',?),(?,'classroom',0)")
 roster.forEach(({userId})=>wallet.run(userId,shoppers.has(userId)?25:15,userId))
 const old=oldSnapshot()
 const classroom=()=>walletDb.prepare("SELECT * FROM wallet WHERE currency='classroom' ORDER BY account").all()
 const oldClassroom=classroom()
 console.log(JSON.stringify(await wave(0,[24,12,8,6])))
 console.log(JSON.stringify(await wave(50,[36,18,12,9])))
 assert.deepEqual(oldSnapshot(),old)
 assert.equal(total(walletDb,'ledger'),50)
 assert.equal(total(walletDb,'owns'),20)
 assert.deepEqual(classroom(),oldClassroom)
 console.log('PASS Windows localhost: 300 unique student logins; no legacy wallet, classroom points, official Rank or official inventory changes.')
}finally{
 await new Promise(done=>server.close(done))
 quiz.close();quizDb.close();walletDb.close();db.close()
}
