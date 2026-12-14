import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { readQaLaunchCommit,startPvpQaLobby } from './six-pvp-qa-lobby.mjs'
import { buildRankedAiFallback } from './six-human-ranked-fallback.mjs'
import { openSupportLoadoutQa } from './six-human-support-persistence.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='production'
await assert.rejects(()=>startPvpQaLobby({enabled:true}),/disabled/)
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const interactive=process.argv.includes('--open-edge')
const browser=await chromium.launch({channel:'msedge',headless:!interactive,
 args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
const supportProof=process.argv.includes('--support-loadout')?JSON.parse(execFileSync(process.execPath,
 [fileURLToPath(new URL('./verify-pve-terminal-growth.mjs',import.meta.url)),'--loadout-proof-json'],{encoding:'utf8'})):null
if(supportProof){
 assert.equal(supportProof.receipt.account,supportProof.support.account)
 assert.equal(supportProof.support.role,'support')
 assert.ok(supportProof.receipt.participants.includes(supportProof.support.id))
}
const accounts=[supportProof?.support.account??'qa-lobby-left','qa-lobby-right']
const jar=['qa_lobby=test-left','qa_lobby=test-right']
const codes=['QA-LEFT-08913541','QA-RIGHT-1905AD2']
const IDs=account=>[0,1,2].map(index=>index===1&&account===supportProof?.support.account?supportProof.support.id:account+'-pet-'+index)
const lookupAccount=cookie=>accounts[jar.indexOf(cookie)]??null
const lookupTarget=(account,code)=>account===accounts[0]&&code===codes[1]?accounts[1]:
 account===accounts[1]&&code===codes[0]?accounts[0]:null
const scope={season:'QA-season',ruleVersion:'QA-rule'}
const makeLookup=readMove=>(account,team)=>accounts.includes(account)&&team.length===3&&team.every(id=>IDs(account).includes(id))?{
 ...scope,band:'DIAMOND',rank:2200,
 pets:team.map((id,i)=>({id,template:'qa-template-'+i,profileVersion:'v1',hp:37,speed:60-i,skills:['hit',i===1?readMove(account).move:['cleave','heal','ward'][i]]})),
}:null
const fallback=afterMs=>buildRankedAiFallback({afterMs,readPolicy:()=>({
 enabled:true,approved:true,...scope,minimumRank:2100,highRankBands:['DIAMOND'],scoreWindow:40,
 catalog:[{id:'qa-equivalent',enabled:true,approved:true,...scope,tier:'DIAMOND',score:2220,teams:['0','1','2']}],
 profiles:new Map(['cleave','heal','ward'].map((move,i)=>[String(i),{approved:true,version:'v1',hp:37,speed:60-i,skills:['hit',move]}])),
})})
async function scenario(test,delay,maxWaitMs){
 const folder=mkdtempSync(join(tmpdir(),'mojing-pvp-lobby-'))
 const expectedRevision=readQaLaunchCommit()
 if(expectedRevision)assert.equal(expectedRevision,execFileSync('git',['rev-parse','--verify','HEAD'],{cwd:new URL('../../',import.meta.url),encoding:'utf8'}).trim().slice(0,7))
 assert.equal(readQaLaunchCommit(folder),null,'a non-Git folder must not inherit an unrelated revision')
 const supportFolder=supportProof?mkdtempSync(join(tmpdir(),'mojing-synthetic-support-loadout-')):null
 const contexts=[]
 let service,store
 const openStore=()=>openSupportLoadoutQa({enabled:true,directory:supportFolder,
  readOwnedSupport:(actor,id)=>accounts.includes(actor)&&id===IDs(actor)[1]?{account:actor,id,role:'support'}:null,
  readFirstClear:(actor,id)=>actor===supportProof.support.account&&id===supportProof.support.id?supportProof.receipt:null})
 const readMove=actor=>store?store.read(actor,IDs(actor)[1]):{move:'heal',unlocked:false}
 const supportLoadout=supportProof?{read:readMove,equip(actor,move){
  const result=store.equip(actor,{petId:IDs(actor)[1],move});return result.ok?result:null
 }}:undefined
 const lookup=makeLookup(readMove)
 const reopenSupport=()=>{if(store){store.close();store=openStore()}}
 try{
  if(supportFolder)store=openStore()
  service=await startPvpQaLobby({enabled:true,accounts,lookupAccount,ownTeam:IDs,lookup,lookupTarget,readOwnContactCode:actor=>codes[accounts.indexOf(actor)],directory:folder,fallback:delay===null?null:fallback(delay),supportLoadout,maxWaitMs,turnMs:60000})
  const pages=[],outbound=[],errors=[]
  for(let side=0;side<2;side++){
   const context=await browser.newContext({viewport:side?{width:390,height:844}:{width:1280,height:800},reducedMotion:'reduce',serviceWorkers:'block'})
   contexts.push(context)
   await context.addCookies([{name:'qa_lobby',value:jar[side].split('=')[1],url:service.origin,httpOnly:true,sameSite:'Strict'}])
   await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===service.origin||url.protocol==='data:')return route.continue()
    outbound.push(url.origin);return route.abort()
   })
   const page=await context.newPage();pages.push(page)
   await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{const options=document.getElementById('pvp-action-fallback');if(options)options.open=true}))
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(service.origin+'/lobby')
   await page.getByRole('heading',{name:'六宠游戏大厅'}).waitFor()
   await page.getByText('本机对战候选 · 正式未上线',{exact:true}).waitFor()
   const marker=page.locator('#launch-commit')
   if(expectedRevision){
    assert.match(expectedRevision,/^[0-9a-f]{7}$/)
    await marker.filter({hasText:expectedRevision}).waitFor()
   }else assert.equal(await marker.innerText(),'未标识')
   if(side===1&&!interactive){
    // Render fallback for bad metadata without touching the real Git checkout.
    const badVersion=route=>route.fulfill({json:{active:null,launchCommit:'unexpected/path/revision'}})
    await page.route('**/lobby/status',badVersion)
    await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/lobby/status'),page.reload()])
    assert.equal(await marker.innerText(),'未标识')
    await page.unroute('**/lobby/status',badVersion)
    await page.reload()
   }
   assert.match(await page.locator('main').innerText(),/先等同段真人.*高 Rank.*对等 AI/s)
   assert.match(await page.locator('main').innerText(),/不上分，不发任务、经验、物品或货币奖励/)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
   await page.getByText('自己的本机接收码：'+codes[side],{exact:true}).waitFor()
   if(expectedRevision)assert.equal(await marker.innerText(),expectedRevision)
   assert.equal(await page.getByText('自己的本机接收码：'+codes[1-side],{exact:true}).count(),0)
  }
  const get=async(side,path,body,signal)=>{
   const res=await fetch(service.origin+path,{signal,method:body===undefined?'GET':'POST',
    headers:{Cookie:jar[side],...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})})
   return {status:res.status,body:await res.json()}
  }
  const enter=(page,mode)=>page.getByRole('button',{name:mode==='ranked'?'进入排位匹配':'进入友谊邀战',exact:true}).click()
  const back=async page=>{
   if(!page.url().endsWith('/lobby')){
    const nav=page.waitForURL('**/lobby',{waitUntil:'domcontentloaded'})
    await page.getByRole('link',{name:'返回游戏大厅',exact:true}).click()
    await nav
   }
   assert.ok(page.url().endsWith('/lobby'))
  }
  const same=async()=>{
   const s=await Promise.all([get(0,'/pvp/snapshot'),get(1,'/pvp/snapshot')])
   assert.deepEqual(s.map(x=>x.status),[200,200])
   const [a,b]=s.map(row=>row.body)
   assert.equal(a.battleId,b.battleId)
   assert.deepEqual([a.side,b.side].sort(),['enemy','player'])
   return a
  }
  const denied=async(page,mode)=>{
   await back(page)
   const res=page.waitForResponse(r=>new URL(r.url()).pathname==='/lobby/enter'&&r.status()===409)
   await enter(page,mode)
   assert.equal((await(await res).json()).code,'MODE_ACTIVE')
   await page.getByRole('status').getByText(/未结束，不能切换/).waitFor()
   assert.ok(page.url().endsWith('/lobby'))
  }
  const evidence=battleId=>{
   assert.match(battleId,/^[a-f0-9-]{36}$/)
   const q=new Sqlite(join(folder,'ranked','queue.sqlite'),{readonly:true,fileMustExist:true})
   const room=new Sqlite(join(folder,'ranked',battleId+'.sqlite'),{readonly:true,fileMustExist:true})
   try{
    return {admission:q.prepare('SELECT room FROM six_human_admission WHERE battle=?').pluck().get(battleId),
      rounds:room.prepare('SELECT payload FROM round_commits ORDER BY turn').pluck().all()}
   }finally{room.close();q.close()}
  }
  await test({pages,get,enter,back,same,denied,evidence,reopenSupport})
  assert.deepEqual(outbound,[]);assert.deepEqual(errors,[])
  for(const context of contexts){
   const all=await context.cookies()
   assert.deepEqual(all.map(c=>c.name),['qa_lobby'])
  }
 }finally{
  await Promise.all(contexts.map(ctx=>ctx.close()))
  await service?.close()
  store?.close()
  if(supportFolder){
   for(const f of readdirSync(supportFolder)){
    assert.match(f,/^loadout\.sqlite(?:-(?:journal|wal|shm))?$/)
    unlinkSync(join(supportFolder,f))
   }
   rmdirSync(supportFolder)
  }
  for(const name of ['ranked','friendly']){
   const sub=join(folder,name)
   for(const f of readdirSync(sub)){
    assert.match(f,/^(?:queue|invites|(?:room-)?[a-f0-9-]{36})\.sqlite(?:-(?:journal|wal|shm))?$/)
    unlinkSync(join(sub,f))
   }
   rmdirSync(sub)
  }
  rmdirSync(folder)
 }
}
try{
 if(interactive){
  await scenario(async({pages})=>{
   console.log('已打开两个 Windows Edge 虚构会话，均从同一个六宠游戏大厅进入。关闭任一窗口或 Ctrl+C 停止。')
   const interrupted=new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve)})
   await Promise.race([interrupted,...pages.map(page=>once(page,'close'))])
  },12000)
 }else if(process.argv.includes('--queue-wait')){
  const start=p=>p.getByRole('button',{name:'开始真人匹配',exact:true}).click()
  const clock=p=>p.locator('#queue-clock')
  await scenario(async({pages:[a,b],get,enter})=>{
   await enter(a,'ranked');await start(a)
   await a.getByText('正在等待同段真人，不会补 AI。',{exact:true}).waitFor()
   await clock(a).waitFor()
   assert.equal(await a.locator('#timer').innerText(),'')
   const first=await get(0,'/pvp/queue')
   assert.equal(first.body.status,'waiting')
   assert.ok(first.body.expiresAt-first.body.serverNow>0)
   const initial=Number((await clock(a).innerText()).match(/\d+/)[0])
   await a.reload();await clock(a).waitFor()
   const after=await get(0,'/pvp/queue')
   assert.equal(after.body.expiresAt,first.body.expiresAt)
   assert.ok(after.body.serverNow>=first.body.serverNow)
   await a.waitForFunction(initial=>Number(document.getElementById('queue-clock').textContent.match(/\d+/)?.[0])<initial,initial)
   await a.getByRole('button',{name:'取消排队',exact:true}).click()
   await a.getByText('已取消排队。',{exact:true}).waitFor()
   await clock(a).waitFor({state:'hidden'})
   assert.equal((await get(0,'/pvp/queue')).body.status,'idle')
   await enter(b,'ranked');await start(b)
   await clock(b).waitFor()
   await b.getByText('匹配已超时，未找到同段对手。可重新排队。',{exact:true}).waitFor()
   assert.equal((await get(1,'/pvp/queue')).body.reason,'QUEUE_EXPIRED')
   await clock(b).waitFor({state:'hidden'})
   await b.getByRole('button',{name:'开始真人匹配',exact:true}).waitFor()
   await start(a);await clock(a).waitFor()
   assert.equal((await get(0,'/pvp/queue')).body.status,'waiting')
   await b.reload()
   await b.getByText('匹配已超时，未找到同段对手。可重新排队。',{exact:true}).waitFor()
   assert.equal((await get(1,'/pvp/queue')).body.reason,'QUEUE_EXPIRED')
  },null,7800)
  await scenario(async({pages:[a],get,enter})=>{
   await enter(a,'ranked');await start(a)
   await a.getByText('正在等待同段真人。仅高 Rank 且有对等 AI 时才可能补位。',{exact:true}).waitFor()
   await clock(a).waitFor()
   await a.getByText('本机排位测试 · 对等 AI · 暂不计 Rank 或奖励',{exact:true}).waitFor()
   await clock(a).waitFor({state:'hidden'})
   assert.equal((await get(0,'/pvp/snapshot')).body.opponentKind,'ranked-ai')
  },2700)
  console.log('Windows Edge desktop/mobile: server waiting countdown survives refresh, cancel is explicit, expiry reports no same-band opponent, eligible AI transitions to a separate room timer.')
 }else{
 await scenario(async({pages:[a,b],get,enter,back,same,denied,evidence,reopenSupport})=>{
  const equip=async move=>{
   await a.getByRole('button',{name:move==='heal'?'装配慢疗':'装配急护'}).click()
   await a.getByText('已装配：'+(move==='heal'?'慢疗':'急护'),{exact:true}).waitFor()
  }
  const supportButtons=async(page,current,absent)=>{
   const frame=page.frameLocator('iframe'), side=await page.evaluate(()=>view.side)
   const alias=(side==='player'?'left':'right')+'-2'
   await frame.locator('[data-public-id="'+alias+'"] .standee').click()
   const group=frame.locator('#arena-picker')
   await group.getByRole('button',{name:'普攻',exact:true}).waitFor()
   await group.getByRole('button',{name:current,exact:true}).waitFor()
   assert.equal(await group.getByRole('button',{name:absent,exact:true}).count(),0)
   await group.getByRole('button',{name:'取消',exact:true}).click()
   await group.waitFor({state:'hidden'})
  }
  if(supportProof){
   await a.getByText('已装配：慢疗',{exact:true}).waitFor()
   await b.getByText(/首通后可换急护/).waitFor()
   assert.equal(await b.getByRole('button',{name:'装配急护'}).isDisabled(),true)
   assert.equal((await get(1,'/lobby/support',{move:'ward'})).status,403)
   assert.equal((await get(1,'/lobby/support',{move:'ward',receipt:supportProof.receipt.eventId})).status,400)
   await equip('ward')
  }else{
   assert.equal(await a.locator('#support').isVisible(),false)
   assert.equal((await get(0,'/lobby/status')).body.support,undefined)
   assert.notEqual((await get(0,'/lobby/support',{move:'ward'})).status,200)
  }
  await enter(b,'friendly')
  await b.getByLabel('朋友私下分享的接收码').fill(codes[0])
  await b.getByRole('button',{name:'发送友谊邀请'}).click()
  await b.getByText('我发出 · 待处理',{exact:true}).waitFor()
  await back(b);await enter(b,'ranked')
  await b.getByRole('button',{name:'开始真人匹配'}).click()
  await b.getByText(/正在等待同段真人/).waitFor()
  await denied(b,'friendly')

  await enter(a,'friendly')
  const blocked=a.waitForResponse(r=>new URL(r.url()).pathname==='/friendly/accept'&&r.status()===409)
  await a.getByRole('button',{name:'接受邀请',exact:true}).click()
  assert.equal((await(await blocked).json()).code,'MODE_ACTIVE')
  await a.getByRole('status').getByText(/一方仍在排位/).waitFor()
  assert.equal((await get(0,'/pvp/snapshot')).status,404)
  await back(a);await enter(a,'ranked')
  await enter(b,'ranked')
  await a.getByRole('button',{name:'开始真人匹配'}).click()
  await Promise.all([a,b].map(p=>p.getByText('第 1 回合',{exact:true}).waitFor()))
  const ranked=await same()
  assert.notEqual(ranked.opponentKind,'ranked-ai')
  let firstEntry
  if(supportProof){
   await supportButtons(a,'急护','慢疗')
   firstEntry=JSON.parse(evidence(ranked.battleId).admission)
   const observer=(await get(1,'/pvp/snapshot')).body
   assert.deepEqual(observer.state.pets.filter(p=>p.side===observer.side)[1].skills,['hit','heal'])
   await back(a);await equip('heal');reopenSupport()
   assert.equal((await get(0,'/lobby/status')).body.support.move,'heal')
   await a.getByRole('button',{name:'继续对局',exact:true}).click()
   await a.getByText('第 1 回合',{exact:true}).waitFor()
   await supportButtons(a,'急护','慢疗')
   assert.equal((await same()).battleId,ranked.battleId)
   assert.deepEqual(JSON.parse(evidence(ranked.battleId).admission),firstEntry)
  }
  await denied(a,'friendly');await enter(a,'ranked')
  assert.equal((await same()).battleId,ranked.battleId)
  assert.equal(await a.getByRole('button',{name:'离开本局'}).count(),0)
  assert.equal((await get(0,'/pvp/leave',{battleId:ranked.battleId})).body.code,'ROOM_STILL_ACTIVE')
  assert.equal((await get(0,'/pvp/queue',{teamPetIds:IDs(accounts[0])})).body.battleId,ranked.battleId)
  async function playRanked(){
   for(let turn=1;turn<=12;turn++){
    await Promise.all([a,b].map(async page=>{
     await page.getByText('第 '+turn+' 回合',{exact:true}).waitFor()
     const frame=page.frameLocator('iframe')
     const {side,seq}=await page.evaluate(()=>({side:view.side,seq:view.seq}))
     await frame.locator('#arena[data-committed-seq="'+seq+'"]').waitFor()
     const own=side==='player'?'left':'right'
     for(const n of [1,2,3]){
      const alias=own+'-'+n, figure=frame.locator('[data-public-id="'+alias+'"]'), pet=figure.locator('.standee')
      await pet.waitFor({state:'attached'})
      if((await figure.getAttribute('data-hp'))==='0')continue
      const rev=await page.evaluate(()=>view.own.revision)
      await pet.click()
      await frame.locator('#arena-picker').getByRole('button',{name:'普攻',exact:true}).click()
      const saving=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft',{timeout:8000})
      await frame.locator('#arena .arena-pick-ready .standee').first().click()
      const response=await saving.catch(async error=>{console.log('Stage draft diagnostic',alias,await page.evaluate(()=>({turn:view.turn,remaining:remaining(),busy,actionTarget,humanArenaOpen,side:view.side,rank:view.opponentKind,actions:view.own.actions.length})));throw error})
      assert.equal(response.status(),200,await response.text())
      await page.waitForFunction(x=>!busy&&view.own.revision>x,rev,{timeout:8000})
     }
    }))
    const lock=async page=>{
     await page.waitForFunction(()=>!busy&&view.own.actions.length===view.state.pets.filter(p=>p.side===view.side&&p.hp).length)
     const sent=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm',{timeout:7000})
     await page.getByRole('button',{name:'确认本轮',exact:true}).press('Enter')
     const response=await sent
     assert.equal(response.status(),200,await response.text())
    }
    await lock(a)
    await b.getByText('我方未确认 · 对方已确认',{exact:true}).waitFor()
    await lock(b)
    await Promise.all([a,b].map(p=>p.getByText(new RegExp('第 '+turn+' 回合 · 双方确认 · 已结算一次')).waitFor()))
    const result=await same()
    if(result.outcome){await Promise.all([a,b].map(p=>p.getByText(/对战结束/).waitFor()));return result}
   }
   assert.fail('did not reach ranked terminal')
  }
  async function leave(page){
   const home=page.waitForURL('**/lobby',{waitUntil:'domcontentloaded'})
   const result=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/leave')
   await page.getByRole('button',{name:'离开本局',exact:true}).click()
   assert.equal((await result).status(),200)
   await home
  }

  const ended=await playRanked()
  const oldProof=evidence(ended.battleId)
  assert.ok(oldProof.admission);assert.ok(oldProof.rounds.length>0)
  await leave(a)
  assert.equal((await get(0,'/pvp/queue')).body.status,'idle')
  let watching=(await get(1,'/pvp/snapshot')).body
  assert.equal(watching.battleId,ended.battleId)
  assert.deepEqual(watching.last,ended.last)
  await b.reload()
  await b.getByText(/对战结束/).waitFor()
  await b.frameLocator('iframe').locator('#arena[data-committed-seq="'+ended.seq+'"]').waitFor()

  await enter(a,'ranked')
  await a.getByRole('button',{name:'开始真人匹配'}).click()
  await a.getByText(/正在等待同段真人/).waitFor()
  watching=(await get(1,'/pvp/snapshot')).body
  assert.equal(watching.battleId,ended.battleId)
  assert.deepEqual(watching.last,ended.last)
  assert.deepEqual(evidence(ended.battleId),oldProof)
  await leave(b);await enter(b,'ranked')
  await b.getByRole('button',{name:'开始真人匹配'}).click()
  await Promise.all([a,b].map(p=>p.getByText('第 1 回合',{exact:true}).waitFor()))
  const fresh=await same()
  assert.notEqual(fresh.battleId,ended.battleId)
  assert.equal(fresh.turn,1);assert.equal(fresh.seq,0);assert.equal(fresh.last,null)
  assert.deepEqual(fresh.own.actions,[]);assert.equal(fresh.own.locked,false);assert.equal(fresh.opponentLocked,false)
  assert.deepEqual((await get(1,'/pvp/snapshot')).body.own.actions,[])
  assert.ok(fresh.deadline-fresh.serverNow>24000)
  assert.deepEqual(evidence(ended.battleId),oldProof)
  await Promise.all([a,b].map(p=>p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()))
  if(supportProof){
   await supportButtons(a,'慢疗','急护')
   const observer=(await get(1,'/pvp/snapshot')).body
   assert.deepEqual(observer.state.pets.filter(p=>p.side===observer.side)[1].skills,['hit','heal'])
   const freshEntry=JSON.parse(evidence(fresh.battleId).admission)
   const owned=entry=>['player','enemy'].flatMap(side=>entry[side].pets).find(p=>p.id===supportProof.support.id)
   const oldPet=owned(firstEntry),newPet=owned(freshEntry)
   assert.deepEqual(oldPet.skills,['hit','ward'])
   assert.deepEqual(newPet.skills,['hit','heal'])
   assert.deepEqual(newPet,{...oldPet,skills:['hit','heal']})
   assert.equal(newPet.hp,37);assert.equal(newPet.speed,59)
   console.log('Support loadout: trusted QA receipt; locked user 403; real Edge pre-queue choice, frozen mid-room, next game alone sees replacement; all other normalized pet fields unchanged.')
  }
  const finished=await playRanked()
  assert.equal(finished.battleId,fresh.battleId)
  assert.equal((await get(0,'/pvp/leave',{battleId:ended.battleId})).body.code,'ROOM_BINDING_CHANGED')
  assert.equal((await get(0,'/pvp/snapshot')).body.battleId,fresh.battleId)
  await leave(a);await leave(b)
  assert.deepEqual(evidence(ended.battleId),oldProof)
  await Promise.all([enter(a,'friendly'),enter(b,'friendly')])
  await Promise.all([a,b].map(p=>p.waitForURL('**/friendly',{waitUntil:'domcontentloaded'})))
  const inboxResponse=await get(0,'/friendly/inbox')
  assert.equal(inboxResponse.status,200)
  const inbox=inboxResponse.body
  if(inbox.invites.some(invite=>invite.direction==='received'&&invite.status==='pending')){
   const response=a.waitForResponse(r=>new URL(r.url()).pathname==='/friendly/reject')
   await a.getByRole('button',{name:'拒绝邀请',exact:true}).click()
   assert.equal((await response).status(),200)
   await b.getByText('我发出 · 已拒绝',{exact:true}).waitFor()
  }
  await a.getByLabel('朋友私下分享的接收码').fill(codes[1])
  const freshInvite=a.waitForResponse(r=>new URL(r.url()).pathname==='/friendly/invite')
  await a.getByRole('button',{name:'发送友谊邀请'}).click()
  assert.equal((await freshInvite).status(),201)
  await b.getByRole('button',{name:'接受邀请',exact:true}).click()
  await Promise.all([a,b].map(p=>p.getByRole('link',{name:'进入当前友谊赛'}).click()))
  await Promise.all([a,b].map(p=>p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()))
  const friend=await same()
  assert.equal(await a.getByRole('button',{name:'离开本局'}).count(),0)
  assert.notEqual(friend.battleId,ranked.battleId)
  assert.deepEqual([friend.mode,friend.ranked,friend.rewardEnabled],['friendly',false,false])
  await denied(a,'ranked');await enter(a,'friendly')
  assert.equal((await same()).battleId,friend.battleId)
  console.log('Same two Edge sessions: early leave rejected; each actor releases only their old binding; peer can reload old terminal; new match has clean draft/deadline and distinct ID; stale leave rejected; original records unchanged; friendly invitation still works.')
 },20000)
 await scenario(async({pages:[a],get,enter,denied})=>{
  await enter(a,'ranked')
  await a.getByRole('button',{name:'开始真人匹配'}).click()
  await a.getByText(/正在等待同段真人/).waitFor()
  const expectedMode='本机排位测试 · 对等 AI · 暂不计 Rank 或奖励'
  try{await a.getByText(expectedMode,{exact:true}).waitFor()}
  catch(original){
   const observedAt=Date.now()
   try{
    const signal=AbortSignal.timeout(1200)
    const [queue,snapshot,mode]=await Promise.allSettled([
     get(0,'/pvp/queue',undefined,signal),
     get(0,'/pvp/snapshot',undefined,signal),
     a.locator('#mode').textContent({timeout:1200}),
    ])
    const safe=(result)=>{
     if(result.status!=='fulfilled')return {unavailable:true}
     const {status:http,body:b}=result.value
     const allowed=(v,values)=>values.includes(v)?v:undefined
     const integer=v=>Number.isSafeInteger(v)?v:undefined
     return {http,state:allowed(b?.status,['idle','waiting','matched','no-match']),
      code:allowed(b?.code,['MATCH_NOT_READY','LOGIN_REQUIRED','QA_LOBBY_UNAVAILABLE']),
      reason:allowed(b?.reason,['QUEUE_EXPIRED','NO_EQUIVALENT_AI']),
      serverNow:integer(b?.serverNow),expiresAt:integer(b?.expiresAt),deadline:integer(b?.deadline),turn:integer(b?.turn),
      hasBattle:typeof b?.battleId==='string'&&b.battleId.length>0,
      opponentKind:allowed(b?.opponentKind,['ranked-ai','human']),mirror:b?.mirror===true,qaRank:b?.qaRank===true}
    }
    const text=mode.status==='fulfilled'?mode.value:undefined
    const safeModes=[expectedMode,'本机排位候选 · 对等 AI · 仅计测试 Rank','本机排位候选 · 同段玩家镜像 · 仅计测试 Rank']
    console.log('QA fallback locator timeout '+JSON.stringify({observedAt,queue:safe(queue),snapshot:safe(snapshot),
     mode:safeModes.includes(text)?text:text===undefined?'unavailable':text===''?'empty':'other'}))
   }catch{/* Diagnostics must not replace the original failure. */}
   throw original
  }
  await a.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()
  assert.equal((await get(0,'/pvp/snapshot')).body.opponentKind,'ranked-ai')
  await denied(a,'friendly')
  console.log('High Rank still waits for real players first; approved same-band AI fallback uses the same arena and cannot overlap friendly.')
 },2600)
 }
}finally{await browser.close()}
