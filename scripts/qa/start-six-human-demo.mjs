import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { once } from 'node:events'
import Sqlite from 'better-sqlite3'
import { startHumanPvp } from './six-human-pvp.mjs'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'
import { buildRankedAiFallback } from './six-human-ranked-fallback.mjs'
import { startFriendlyPvp } from './six-friendly-invites.mjs'
import { createHumanPvpArenaViews } from './six-human-pvp-arena.mjs'

assert.equal(process.platform,'win32','This demo is Windows-only.')
const [action,mode='human',...extra]=process.argv.slice(2), checking=action==='--check-headless'
assert(['--open-edge','--check-headless'].includes(action)&&['human','friendly','ranked-ai'].includes(mode)&&!extra.length,
 'Usage: node scripts/qa/start-six-human-demo.mjs --open-edge [human|friendly|ranked-ai]')
assert.notEqual(process.env.NODE_ENV,'production','Never launch this demo in production.')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT
 ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const dir=mkdtempSync(join(tmpdir(),'human-pvp-demo-'))
const ids=account=>[0,1,2].map(i=>account+'-pet-'+i)
const ai=mode==='ranked-ai'
const accounts=(ai?['playerA']:['playerA','playerB']), sessions=new Map(accounts.map(account=>[randomUUID(),account]))
const codes=new Map(accounts.map(a=>[a,'QA-'+randomBytes(8).toString('hex').toUpperCase()]))
const lookupAccount=(cookie)=>sessions.get(cookie.match(/(?:^|; )pvp_qa=([^;]+)/)?.[1])
const lookup=(account,team)=>accounts.includes(account)&&team.every(id=>ids(account).includes(id))?{
 season:'DEMO',ruleVersion:'six-demo-v1',band:ai?'DIAMOND':'SILVER',rank:ai?2200:1100,
 pets:team.map((id,i)=>({id,template:'demo-'+i,profileVersion:'v1',hp:37,speed:60-i,skills:['hit',['cleave','heal','ward'][i]]})),
}:null
const fallback=ai?buildRankedAiFallback({afterMs:checking?1200:12000,readPolicy:()=>({
 enabled:true,approved:true,season:'DEMO',ruleVersion:'six-demo-v1',minimumRank:2100,highRankBands:['DIAMOND'],scoreWindow:40,
 catalog:[{id:'demo-equivalent',enabled:true,approved:true,season:'DEMO',ruleVersion:'six-demo-v1',tier:'DIAMOND',score:2220,teams:['0','1','2']}],
 profiles:new Map(['cleave','heal','ward'].map((move,i)=>[String(i),{approved:true,version:'v1',hp:37,speed:60-i,skills:['hit',move]}])),
})}):null
let server,browser,db,host
try{
 const arena=createHumanPvpArenaViews()
 if(mode==='friendly'){
  server=await startFriendlyPvp({enabled:true,lookupAccount,directory:dir,arena,
   lookupTarget:(_actor,code)=>[...codes].find(([,known])=>known===code)?.[0]})
 }else{
  db=new Sqlite(join(dir,'synthetic.sqlite'))
  host=openMatchedHumanPvp({enabled:true,db,lookup,directory:dir,fallback})
  server=await startHumanPvp({enabled:true,accounts,matchService:host,ownTeam:ids,lookupAccount,arena})
 }
 browser=await chromium.launch({channel:'msedge',headless:checking,
  args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
 const pages=[]
 for(const session of sessions.keys()){
  const context=await browser.newContext({serviceWorkers:'block',viewport:checking?{width:850,height:680}:null})
  await context.addCookies([{name:'pvp_qa',value:session,url:server.origin,httpOnly:true,sameSite:'Strict'}])
  await context.route('**/*',route=>new URL(route.request().url()).origin===server.origin?route.continue():route.abort())
  const page=await context.newPage();pages.push(page)
  if(!checking&&sessions.size===2){
   let cdp
   try{
    cdp=await context.newCDPSession(page)
    const {windowId}=await cdp.send('Browser.getWindowForTarget')
    const {width,height,left,top}=await page.evaluate(()=>({width:screen.availWidth,height:screen.availHeight,left:screen.availLeft??0,top:screen.availTop??0}))
    if(width>=1280&&height>=600){const slot=Math.floor(width/2);await cdp.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await cdp.send('Browser.setWindowBounds',{windowId,bounds:{left:left+(pages.length-1)*slot,top,width:slot,height}})}
   }catch{}finally{await cdp?.detach().catch(()=>{})}
  }
  await page.goto(server.origin+(mode==='friendly'?'/friendly':'/pvp'))
 }
 if(checking){
  if(mode==='friendly'){
   const [a,b]=pages
   await a.locator('form input').fill(codes.get(accounts[1]))
   await a.locator('form button').click()
   await b.getByRole('button',{name:'接受'}).click()
   const result=await b.evaluate(async()=>await(await fetch('/friendly/inbox')).json())
   assert(result.latestBattleId)
   await Promise.all(pages.map(p=>p.goto(server.origin+'/pvp')))
  }else{
   for(const page of pages)await page.getByRole('button',{name:'开始真人匹配'}).click()
   await Promise.all(pages.map(p=>p.getByText('第 1 回合',{exact:true}).waitFor()))
   if(ai)await pages[0].getByText('本机排位测试 · 对等 AI · 暂不计 Rank 或奖励',{exact:true}).waitFor()
  }
  await Promise.all(pages.map(p=>p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()))
  console.log('PASS Windows V8 demo bootstrap:',mode)
 }else{
  console.log('Opened '+pages.length+' Windows Edge session(s). Close a window or press Ctrl+C to stop. Synthetic only, no Rank or rewards.')
  if(mode==='friendly')for(const [actor,code] of codes)console.log(actor+': '+code)
  const stopping=new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve)})
  await Promise.race([stopping,...pages.map(page=>once(page,'close'))])
 }
}finally{
 if(browser)await browser.close()
 if(server)await server.close();else host?.close()
 db?.close()
 for(const name of readdirSync(dir))unlinkSync(join(dir,name))
 rmdirSync(dir)
}
