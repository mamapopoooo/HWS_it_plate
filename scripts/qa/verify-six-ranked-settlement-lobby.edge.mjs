import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import Database from 'better-sqlite3'
import { startPvpQaLobby } from './six-pvp-qa-lobby.mjs'
import { buildRankedAiFallback } from './six-human-ranked-fallback.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const req=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=req('playwright-core')
const visible=process.argv.includes('--open-edge')
const root=mkdtempSync(join(tmpdir(),'six-human-ranked-review-'))
const actor='qa-rank-player',cookie='qa_rank=signed-fixture',scope={season:'qa-s1',ruleVersion:'v1'}
const team=[1,2,3].map(n=>'pet-'+n)
const catalog=[2200,2216].map((score,i)=>({enabled:true,approved:true,...scope,tier:'DIAMOND',id:'qa-ai-'+i,score,teams:['x','y','z']}))
const profiles=new Map(['x','y','z'].map(k=>[k,{approved:true,version:'v1',hp:1500,speed:40,skills:['hit']}]))
const lookup=(account,ids)=>account===actor&&JSON.stringify(ids)===JSON.stringify(team)?{...scope,rank:2200,band:'DIAMOND',
 pets:team.map(id=>({id,template:id,profileVersion:'v1',hp:1500,speed:50,skills:['hit','bite']}))}:null
const fallback=buildRankedAiFallback({afterMs:600,readPolicy:()=>({
 ...scope,enabled:true,approved:true,minimumRank:2100,highRankBands:['DIAMOND'],scoreWindow:6,profiles,catalog})})
const boot=()=>startPvpQaLobby({enabled:true,accounts:[actor],lookupAccount:c=>c===cookie?actor:null,lookup,ownTeam:()=>team,
 lookupTarget:()=>null,directory:root,fallback,maxWaitMs:9000,qaRankSeason:scope.season})
const browser=await chromium.launch({channel:'msedge',headless:!visible,args:['--disable-background-networking','--disable-component-update','--disable-sync']})
let service, context
try{
 service=await boot()
 context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
 const page=await context.newPage(),errors=[],outside=[]
 page.on('pageerror',e=>errors.push(e.message))
 await context.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.origin===service.origin||url.protocol==='data:')return route.continue()
  outside.push(url.origin);return route.abort()
 })
 const connect=async()=>{
  await context.addCookies([{name:'qa_rank',value:'signed-fixture',url:service.origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(service.origin+'/lobby')
  await page.locator('[data-mode=ranked]').click()
  await page.waitForURL('**/pvp')
 }
 const call=async(path,payload)=>{
  const r=await fetch(service.origin+path,{method:payload===undefined?'GET':'POST',headers:{Cookie:cookie,
   ...(payload===undefined?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:JSON.stringify(payload)})})
  assert.equal(r.status,200,path)
  return r.json()
 }
 const joinRoom=async()=>{
  await page.locator('#join').click()
  for(let i=0;i<50;i++){
   const status=await call('/pvp/queue')
   if(status.status==='matched')return status.battleId
   await wait(60)
  }
  throw Error('No eligible test AI')
 }
 const savedRanks=battle=>{
  const db=new Database(join(root,'queue.sqlite'),{readonly:true,fileMustExist:true})
  try {
   const row=JSON.parse(db.prepare('SELECT room FROM six_human_admission WHERE battle=?').pluck().get(battle))
   return [row.player.rank,row.enemy.rank,row.enemy.profileId]
  }finally{db.close()}
 }
 await connect()
 const first=await joinRoom()
 assert.deepEqual(savedRanks(first),[2200,2200,'qa-ai-0'])
 await page.locator('#mode').filter({hasText:'仅计测试 Rank'}).waitFor()
 assert.equal((await call('/pvp/snapshot')).rankReceipt,null)
 for(let turn=1;turn<=12;turn++){
  const s=await call('/pvp/snapshot')
  assert.equal(s.turn,turn)
  const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({actor:p.id,move:'bite',
   target:s.state.pets.find(q=>q.side!==s.side&&q.hp>0).id}))
  const d=await call('/pvp/draft',{battleId:first,turn,revision:s.own.revision,actions})
  await call('/pvp/confirm',{battleId:first,turn,revision:d.revision,requestId:'score-turn-'+turn})
 }
 await page.locator('#rank-receipt').filter({hasText:'2200 → 2216（+16）'}).waitFor()
 assert.deepEqual((await call('/pvp/snapshot')).rankReceipt,{side:'player',before:2200,delta:16,after:2216})
 await page.reload()
 await page.locator('#rank-receipt').filter({hasText:'2200 → 2216（+16）'}).waitFor()
 if(visible){
  console.log('本机排位完成。可在窗口查看测试 Rank 回执；关闭浏览器结束。')
  await page.waitForEvent('close',{timeout:0})
 }else{
  await service.close();service=await boot();await connect()
  await page.locator('#rank-receipt').filter({hasText:'2200 → 2216（+16）'}).waitFor()
  await page.locator('#leave').click()
  await page.waitForURL('**/lobby')
  await page.locator('[data-mode=ranked]').click()
  await page.waitForURL('**/pvp')
  const second=await joinRoom()
  assert.notEqual(first,second)
  assert.deepEqual(savedRanks(second),[2216,2216,'qa-ai-1'])
  assert.equal((await call('/pvp/snapshot')).rankReceipt,null)
  const ledger=new Database(join(root,'scored-review.sqlite'),{readonly:true,fileMustExist:true})
  try{assert.equal(ledger.prepare('SELECT COUNT(*) FROM qa_rank_receipts').pluck().get(),1)}finally{ledger.close()}
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  console.log('PASS Windows Edge: exact Rank receipt on browser refresh and host restart; next admission uses 2216 and a different same-rank AI; one ledger row')
 }
}finally{
 await context?.close();await browser.close();await service?.close()
 const sub=join(root,'friendly')
 try{for(const name of readdirSync(sub))unlinkSync(join(sub,name));rmdirSync(sub)}catch(error){if(error.code!=='ENOENT')throw error}
 for(const name of readdirSync(root))unlinkSync(join(root,name))
 rmdirSync(root)
}
