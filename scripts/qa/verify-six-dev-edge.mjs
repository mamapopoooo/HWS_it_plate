import {startPractice} from './six-dev-lock.mjs'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const require=createRequire(path.resolve(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))
const {chromium}=require('playwright-core')
const token=randomUUID(),auth='Bearer '+token
const server=await startPractice({enabled:true,accounts:['demo'],lookupAccount:h=>h===auth?'demo':null})
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
 browser=await chromium.launch({channel:'msedge'})
 const page=await browser.newPage({reducedMotion:'reduce'})
 const html=fs.readFileSync(new URL('../../docs/previews/mojing-six-tactics-v8.html',import.meta.url),'utf8')
 const errors=[],locks=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(r.url()===origin+'/lock')locks.push(r.postDataJSON())})
 await page.route('**/*',r=>r.request().url()===origin+'/qa-v8'?r.fulfill({contentType:'text/html;charset=utf-8',body:html}):r.request().url().startsWith(origin+'/')?r.continue():r.abort())
 await page.goto(origin+'/qa-v8')
 await page.addScriptTag({path:fileURLToPath(new URL('./six-dev-practice-adapter.js',import.meta.url))})
 await page.evaluate(t=>attachPractice(t),token)
 const read=async()=> (await fetch(origin+'/snapshot',{headers:{Authorization:auth}})).json()
 const start=await read()
 let s=start,rounds=0
 while(!s.outcome && rounds++<12){
   const living=side=>s.state.pets.filter(p=>p.side===side&&p.hp)
   for(const p of living('player')){
     const id='p'+(1+Number(p.id.slice(-1)))
     const ward=rounds===1&&id==='p3'
     await page.locator('[data-tab="'+id+'"]').click()
     await page.locator('[data-tile="'+(ward?'ward':'hit')+'"]').click()
     const target=ward?'p1':'e'+(1+Number(living('enemy')[0].id.slice(-1)))
     await page.locator('[data-target-id="'+target+'"]').click()
   }
   await page.locator('#rest').click()
   await page.waitForFunction(prev=>Number(document.querySelector('#round').dataset.seq)>prev,s.seq)
   s=await read()
   assert.equal(s.battleId,start.battleId)
   assert.deepEqual(await page.evaluate(()=>pets.map(p=>[p.hp,p.shield])),s.state.pets.map(p=>[p.hp,p.shield]))
 }
 const label={player:'我方获胜',enemy:'敌方获胜',draw:'平局'}[s.outcome]
 assert(label);assert(await page.getByText(label,{exact:false}).first().isVisible())
 assert.equal(locks.length,rounds);assert(locks.every(m=>m.battleId===start.battleId&&!('outcome' in m)))
 assert(locks[0].actions.some(a=>a.move==='ward'))
 assert.deepEqual(errors,[])
 console.log(JSON.stringify({battleId:s.battleId,locks:locks.length,turn:s.turn,seq:s.seq,label,hp:s.state.pets.map(p=>p.hp)}))
}finally{await browser?.close();await new Promise(done=>server.close(done))}
