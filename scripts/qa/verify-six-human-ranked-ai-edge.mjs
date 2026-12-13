import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync,readdirSync,unlinkSync,rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import Sqlite from 'better-sqlite3'
import { buildRankedAiFallback } from './six-human-ranked-fallback.mjs'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'
import { startHumanPvp } from './six-human-pvp.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const dir=mkdtempSync(join(tmpdir(),'pvp-ai-matched-edge-'))
const db=new Sqlite(join(dir,'queue.sqlite'))
const ids=a=>[0,1,2].map(i=>a+'-hidden-owned-'+i)
const accounts=['qa-high-a','qa-high-b']
const sessions=new Map(accounts.map(a=>[randomUUID(),a]))
const policy={enabled:true,approved:true,season:'s1',ruleVersion:'r1',minimumRank:2100,
 highRankBands:['DIAMOND'],scoreWindow:35,
 catalog:[{id:'equivalent-ai',enabled:true,approved:true,season:'s1',ruleVersion:'r1',tier:'DIAMOND',score:2210,teams:['d0','d1','d2']}],
 profiles:new Map(['cleave','heal','ward'].map((move,i)=>['d'+i,{approved:true,version:'r1',hp:37,speed:61-i,skills:['hit',move]}])),
}
const lookup=(account,team)=>accounts.includes(account)&&team.every(id=>ids(account).includes(id))?{
 season:'s1',band:'DIAMOND',rank:2200,ruleVersion:'r1',
 pets:team.map((id,i)=>({id,template:'h'+i,profileVersion:'r1',hp:37,speed:60-i,skills:['hit','ward']})),
}:null
const host=openMatchedHumanPvp({enabled:true,db,lookup,directory:dir,maxWaitMs:8000,turnMs:30000,
 fallback:buildRankedAiFallback({afterMs:1800,readPolicy:()=>policy})})
let server,browser
try{
 server=await startHumanPvp({enabled:true,accounts,matchService:host,ownTeam:ids,
  lookupAccount:cookie=>sessions.get(cookie.match(/(?:^|; )pvp_qa=([^;]+)/)?.[1])})
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
 const errors=[],external=[],pages=[]
 for(const [i,[session]] of [...sessions].entries()){
  const ctx=await browser.newContext({viewport:i?{width:1280,height:800}:{width:390,height:844},serviceWorkers:'block'})
  await ctx.addCookies([{name:'pvp_qa',value:session,url:server.origin,httpOnly:true,sameSite:'Strict'}])
  await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===server.origin)return r.continue();external.push(r.request().url());return r.abort()})
  const p=await ctx.newPage();pages.push(p);p.on('pageerror',e=>errors.push(e.message));await p.goto(server.origin+'/pvp')
 }
 const [p,noOpponent]=pages
 const snap=()=>p.evaluate(async()=>await (await fetch('/pvp/snapshot')).json())
 await p.getByRole('button',{name:'开始真人匹配'}).click()
 await p.getByText('正在等待同段真人。高 Rank 等不到真人时，可匹配对等 AI。').waitFor()
 assert.equal((await snap()).code,'MATCH_NOT_READY')
 await p.getByText('第 1 回合',{exact:true}).waitFor()
 await p.getByText('对等 AI 阵容',{exact:true}).waitFor()
 const initial=await snap()
 assert.equal(initial.opponentKind,'ranked-ai')
 assert.equal(initial.opponentLocked,true);assert.equal(initial.rewardEnabled,false);assert.equal(initial.settlement,'disabled')
 assert.equal(initial.turnMs,30000);assert.equal(initial.state.energy.player,initial.state.energy.enemy)
 assert(!JSON.stringify(initial).includes('-hidden-owned-'))
 for(let turn=1;turn<=12;turn++){
  const n=await p.locator('#controls .mover').count()
  for(let i=0;i<n;i++){
   const skill=p.locator('#controls .mover').nth(i).locator('select').first()
   const saved=p.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
   await skill.selectOption('hit');assert.equal((await saved).status(),200)
   await p.waitForFunction(()=>!document.querySelector('#controls select').disabled)
  }
  await p.getByRole('button',{name:'确认本轮'}).click()
  await p.waitForFunction(t=>document.getElementById('last').textContent.startsWith('第 '+t+' 回合 · 我方确认 · AI 已锁定'),turn)
  const finished=await snap()
  assert.equal(finished.seq,turn);assert.equal(finished.last.reason,'confirmed')
  assert(finished.last.events.some(event=>event.actor?.startsWith('enemy')))
  if(finished.outcome){await p.getByText(/对战结束/).waitFor();break}
  assert(turn<12)
 }
 policy.catalog.length=0
 await noOpponent.getByRole('button',{name:'开始真人匹配'}).click()
 await noOpponent.getByText('暂时没有对等的真人或 AI。').waitFor()
 assert.equal((await noOpponent.evaluate(async()=>await (await fetch('/pvp/snapshot')).json())).code,'MATCH_NOT_READY')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 console.log('PASS Edge: eligible high Rank queued for humans, equal AI auto-admitted and identified, common full six-pet result; missing equal opponent never opens a room.')
}finally{
 if(browser)await browser.close()
 if(server)await server.close();else host.close()
 db.close()
 for(const name of readdirSync(dir))unlinkSync(join(dir,name))
 rmdirSync(dir)
}
