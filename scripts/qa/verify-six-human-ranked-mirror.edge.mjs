import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import Database from 'better-sqlite3'
import {startPvpQaLobby} from './six-pvp-qa-lobby.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const req=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=req('playwright-core')
const root=mkdtempSync(join(tmpdir(),'six-human-ranked-review-mirror-'))
const accounts=['A','B','C','D','E'],revoked=new Set()
const scope={season:'qa-mirror-s1',ruleVersion:'v1'}
const team=id=>[1,2,3].map(i=>id+'-pet-'+i)
const owned=(id,hp,skill)=>team(id).map(pet=>({id:pet,template:'fixture',profileVersion:'v1',hp,speed:50,skills:['hit',...(skill?[skill]:[])]}))
const profiles={
 A:{band:'DIAMOND',rank:2200},B:{band:'GOLD',rank:1000},C:{band:'GOLD',rank:1002},
 D:{band:'SILVER',rank:500},E:{band:'BRONZE',rank:50}
}
const service=await startPvpQaLobby({enabled:true,accounts,lookupAccount:cookie=>accounts.find(id=>cookie==='qa_mirror='+id),
 lookup:(id,ids)=>!revoked.has(id)&&JSON.stringify(ids)===JSON.stringify(team(id))?{...scope,...profiles[id],pets:owned(id,90,'bite')}:null,
 ownTeam:team,lookupTarget:()=>null,directory:root,qaRankSeason:scope.season,
 deadlineMirror:{waitMs:20000,select:p=>({...p,approved:true,account:'DO_NOT_EXPOSE_SOURCE',draft:'DO_NOT_EXPOSE_DRAFT',pets:owned('DO_NOT_EXPOSE_PET',36)})}})
let browser
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync']})
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
 await context.route('**/*',route=>new URL(route.request().url()).origin===service.origin?route.continue():route.abort())
 await context.addCookies([{name:'qa_mirror',value:'A',url:service.origin,httpOnly:true,sameSite:'Strict'}])
 const page=await context.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto(service.origin+'/lobby')
 await page.locator('[data-mode=ranked]').click()
 await page.waitForURL('**/pvp')
 const call=async(id,path,payload)=>{
  const r=await fetch(service.origin+path,{method:payload===undefined?'GET':'POST',
   headers:{Cookie:'qa_mirror='+id,...(payload===undefined?{}:{'Content-Type':'application/json'})},
   ...(payload===undefined?{}:{body:JSON.stringify(payload)})})
  assert.equal(r.status,200,id+' '+path)
  return r.json()
 }
 const queues=id=>call(id,'/pvp/queue')
 const enlist=id=>call(id,'/pvp/queue',{teamPetIds:team(id)})
 for(const id of accounts.slice(1))await call(id,'/lobby/enter',{mode:'ranked'})
 assert.equal((await enlist('B')).status,'waiting')
 const c=await enlist('C')
 assert.equal(c.status,'matched');assert.equal(c.opponentKind,undefined)
 assert.equal((await queues('B')).battleId,c.battleId)
 assert.equal((await enlist('D')).status,'waiting')
 assert.equal((await call('D','/pvp/queue/cancel',{})).status,'idle')
 assert.equal((await enlist('E')).status,'waiting')
 revoked.add('E')
 await Promise.all([page.waitForResponse(r=>r.url().endsWith('/pvp/queue')&&r.request().method()==='POST'&&r.ok()),page.locator('#join').click()])
 const queued=await queues('A')
 assert.equal(queued.status,'waiting');assert.equal(queued.mirrorEnabled,true)
 await page.locator('#queue-status').filter({hasText:'同段玩家镜像补位'}).waitFor()
 await wait(Math.max(0,queued.expiresAt-Date.now()-1300))
 const still=await queues('A')
 assert.equal(still.status,'waiting');assert.ok(Date.now()<queued.expiresAt)
 await page.locator('#mode').filter({hasText:'同段玩家镜像'}).waitFor({timeout:8000})
 assert.ok(Date.now()>=queued.expiresAt)
 const paired=await queues('A')
 assert.equal(paired.opponentKind,'ranked-ai')
 assert.equal((await queues('D')).status,'idle')
 assert.equal((await queues('E')).status,'idle')
 for(let n=0;n<4;n++)assert.equal((await queues('A')).battleId,paired.battleId)
 const db=new Database(join(root,'queue.sqlite'),{readonly:true,fileMustExist:true})
 try{
  const rooms=db.prepare('select room from six_human_admission').pluck().all()
  assert.equal(rooms.length,2)
  const mirror=rooms.map(JSON.parse).find(row=>row.mirror)
  assert.equal(mirror.player.account,'A')
  assert.equal(mirror.enemy.account,undefined)
  assert.doesNotMatch(JSON.stringify(mirror),/DO_NOT_EXPOSE/)
 }finally{db.close()}
 for(let i=0;i<15;i++){
  const s=await call('A','/pvp/snapshot')
  assert.equal(s.mirror,true);assert.doesNotMatch(JSON.stringify(s),/DO_NOT_EXPOSE/)
  if(s.outcome!==null)break
  const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({actor:p.id,move:'hit',
   target:s.state.pets.find(q=>q.side!==s.side&&q.hp>0).id}))
  const draft=await call('A','/pvp/draft',{battleId:paired.battleId,turn:s.turn,revision:s.own.revision,actions})
  await call('A','/pvp/confirm',{battleId:paired.battleId,turn:s.turn,revision:draft.revision,requestId:'mirror-turn-'+i})
 }
 const terminal=await call('A','/pvp/snapshot')
 assert.deepEqual(terminal.rankReceipt,{side:'player',before:2200,delta:16,after:2216})
 await page.locator('#rank-receipt').filter({hasText:'2200'}).waitFor()
 await page.reload()
 await page.locator('#mode').filter({hasText:'同段玩家镜像'}).waitFor()
 await page.locator('#rank-receipt').filter({hasText:'2216'}).waitFor()
 assert.deepEqual(errors,[])
 const ledger=new Database(join(root,'scored-review.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(ledger.prepare('select count(*) from qa_rank_receipts').pluck().get(),1)}finally{ledger.close()}
 console.log('PASS Windows Edge 390: real 20s deadline, human priority, cancellation, revocation, mirror label, actual ranked battle +16 for A only, reload and one ledger receipt')
}finally{
 await browser?.close()
 await service.close()
 rmSync(root,{recursive:true,force:true})
}
