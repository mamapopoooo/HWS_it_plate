import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import Sqlite from 'better-sqlite3'
import { startHumanPvp } from './six-human-pvp.mjs'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const dir=mkdtempSync(join(tmpdir(),'six-human-matched-edge-'))
const db=new Sqlite(join(dir,'queue.sqlite'))
const ids=a=>['x','y','z'].map(p=>a+'-private-'+p)
const accounts=['qa-first','qa-second']
const sessions=new Map(accounts.map(a=>[randomUUID(),a]))
const lookup=(a,team)=>accounts.includes(a)&&team.every(id=>ids(a).includes(id))?
 {season:'qa-season',band:'SILVER',rank:1130,ruleVersion:'qa-matched-v1',
  pets:team.map((id,i)=>({id,template:'synthetic-'+i,profileVersion:'v1',hp:37,speed:60-i,skills:['hit','ward']}))}:null
const host=openMatchedHumanPvp({enabled:true,db,lookup,directory:dir,turnMs:30000})
let service,browser
try{
 service=await startHumanPvp({enabled:true,accounts,matchService:host,ownTeam:ids,
  lookupAccount:cookie=>sessions.get(cookie.match(/(?:^|; )pvp_qa=([^;]+)/)?.[1])})
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
 const errors=[],external=[],pages=[]
 for(const [i,[session]] of [...sessions].entries()){
  const ctx=await browser.newContext({viewport:i?{width:390,height:844}:{width:1280,height:800},serviceWorkers:'block'})
  await ctx.addCookies([{name:'pvp_qa',value:session,url:service.origin,httpOnly:true,sameSite:'Strict'}])
  await ctx.route('**/*',r=>{ if(new URL(r.request().url()).origin===service.origin)return r.continue();external.push(r.request().url());return r.abort() })
  const p=await ctx.newPage();pages.push(p);p.on('pageerror',e=>errors.push(e.message))
  await p.goto(service.origin+'/pvp')
  await p.getByRole('button',{name:'开始真人匹配'}).waitFor()
  assert.equal(await p.getByRole('button',{name:'确认本轮'}).isDisabled(),true)
 }
 const [a,b]=pages
 await a.getByRole('button',{name:'开始真人匹配'}).click()
 await a.getByText('正在等待同段真人，不会补 AI。').waitFor()
 await b.getByRole('button',{name:'开始真人匹配'}).click()
 await Promise.all(pages.map(p=>p.getByText('第 1 回合',{exact:true}).waitFor()))
 const snap=p=>p.evaluate(async()=>await (await fetch('/pvp/snapshot')).json())
 const first=await snap(a), second=await snap(b)
 assert.equal(first.battleId,second.battleId);assert.equal(first.deadline,second.deadline)
 assert.equal(first.side,'player');assert.equal(second.side,'enemy')
 assert(!JSON.stringify(first).includes('-private-'))
 const choose=async p=>{
  const n=await p.locator('#controls .mover').count()
  for(let i=0;i<n;i++){
   const skill=p.locator('#controls .mover').nth(i).locator('select').first()
   const r=p.waitForResponse(x=>new URL(x.url()).pathname==='/pvp/draft')
   await skill.selectOption('hit')
   assert.equal((await r).status(),200)
   await p.waitForFunction(()=>!document.querySelector('#controls select').disabled)
  }
 }
 for(let turn=1;turn<=12;turn++){
  await Promise.all(pages.map(choose))
  await a.getByRole('button',{name:'确认本轮'}).click()
  await a.getByText('我方已确认 · 对方未确认',{exact:true}).waitFor()
  const hidden=await snap(b);assert.equal(hidden.seq,turn-1)
  assert.equal(hidden.opponentLocked,true)
  assert(!Object.hasOwn(hidden,'opponentActions'))
  await b.getByRole('button',{name:'确认本轮'}).click()
  await Promise.all(pages.map(p=>p.locator('#last').getByText('第 '+turn+' 回合 · 双方确认',{exact:false}).waitFor()))
  const result=await snap(a)
  assert.equal(result.seq,turn);assert.equal(result.last.reason,'confirmed');assert.equal(result.last.skipped.length,0)
  if(result.outcome){
   assert.equal((await snap(b)).outcome,result.outcome)
   for(const p of pages)assert.equal(await p.getByRole('button',{name:'确认本轮'}).isDisabled(),true)
   break
  }
  assert(turn<12,'round limit must not be exceeded')
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 console.log('PASS matched Edge 1280/390: two humans queued, private own draft, every second lock resolves one round, and a shared terminal outcome')
}finally{
 if(browser)await browser.close()
 if(service)await service.close();else host.close()
 db.close()
 for(const name of readdirSync(dir))unlinkSync(join(dir,name));rmdirSync(dir)
}
