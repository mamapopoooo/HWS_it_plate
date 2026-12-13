import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { once } from 'node:events'
import Sqlite from 'better-sqlite3'
import { startHumanPvp } from './six-human-pvp.mjs'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'

assert.equal(process.platform,'win32','This demo is Windows-only.')
const checking=process.argv[2]==='--check-headless'
assert.deepEqual(process.argv.slice(2),[checking?'--check-headless':'--open-edge'],'Usage: node scripts/qa/start-six-human-demo.mjs --open-edge')
assert.notEqual(process.env.NODE_ENV,'production','Never launch this demo in production.')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT
 ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const dir=mkdtempSync(join(tmpdir(),'human-pvp-demo-'))
const db=new Sqlite(join(dir,'synthetic.sqlite'))
const accounts=['demo-human-a','demo-human-b'], ids=account=>[0,1,2].map(i=>account+'-pet-'+i)
const sessions=new Map(accounts.map(account=>[randomUUID(),account]))
const lookup=(account,team)=>accounts.includes(account)&&team.every(id=>ids(account).includes(id))?{
 season:'DEMO',ruleVersion:'six-demo-v1',band:'SILVER',rank:1100,
 pets:team.map((id,i)=>({id,template:'demo-'+i,profileVersion:'v1',hp:37,speed:60-i,skills:['hit',['cleave','heal','ward'][i]]})),
}:null
const host=openMatchedHumanPvp({enabled:true,db,lookup,directory:dir})
let server,browser
try{
 server=await startHumanPvp({enabled:true,accounts,matchService:host,ownTeam:ids,
  lookupAccount:cookie=>sessions.get(cookie.match(/(?:^|; )pvp_qa=([^;]+)/)?.[1])})
 browser=await chromium.launch({channel:'msedge',headless:checking,args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
 const contexts=[],pages=[]
 for(const session of sessions.keys()){
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:850,height:680}})
  contexts.push(context)
  await context.addCookies([{name:'pvp_qa',value:session,url:server.origin,httpOnly:true,sameSite:'Strict'}])
  await context.route('**/*',route=>new URL(route.request().url()).origin===server.origin?route.continue():route.abort())
  const page=await context.newPage();pages.push(page)
  await page.goto(server.origin+'/pvp')
  await page.getByRole('button',{name:'开始真人匹配'}).waitFor()
 }
 if(checking){
  for(const page of pages)await page.getByRole('button',{name:'开始真人匹配'}).click()
  await Promise.all(pages.map(p=>p.getByText('第 1 回合',{exact:true}).waitFor()))
  console.log('PASS two-window Windows demo bootstrap in headless Edge; no public listener.')
 }else{
 console.log('Two Windows Edge windows opened, one per player. Close either window or press Ctrl+C to stop. Synthetic only, no Rank or rewards.')
 const stopping=new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve)})
 await Promise.race([stopping,...pages.map(page=>once(page,'close'))])
 }
}finally{
 if(browser)await browser.close()
 if(server)await server.close();else host.close()
 db.close()
 for(const name of readdirSync(dir))unlinkSync(join(dir,name))
 rmdirSync(dir)
}
