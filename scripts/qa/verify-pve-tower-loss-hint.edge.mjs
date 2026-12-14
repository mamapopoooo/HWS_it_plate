// One Windows Edge window, one synthetic tower fixture. Uses the released page and real turn resolver.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {createStorySlice,startStorySlice} from './pve-story-slice.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const stage='tower-7'
const fixture=createStorySlice(null,[{
 id:stage,requires:[],label:'Synthetic Tower',lead:'Synthetic local exercise',lore:'',coin:5,xp:15,
 enemies:[90,90,90],wounds:{p1:5,p2:5,p3:5},
 enemyRules:['p1','p2','p3'].map((target,i)=>({move:'bite',speed:i===2?12:99,target})),
}])
fixture.start(stage)
const service=await startStorySlice({enabled:true})
let browser
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
 const page=await browser.newPage({viewport:{width:390,height:820},serviceWorkers:'block',reducedMotion:'reduce'})
 const outside=[],errors=[],commits=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(u.origin!==service.url){outside.push(u.origin);return route.abort()}
  // The stock server serves the real page/assets. Only these three requests use the injected
  // test catalog; accepted turns still run the real authoritative service, not canned replies.
  if(!['/state','/turn','/start'].includes(u.pathname))return route.continue()
  const value=u.pathname==='/state'?fixture.view():
   u.pathname==='/start'?fixture.start(req.postDataJSON().stage):fixture.turn(req.postDataJSON())
  if(u.pathname==='/turn')commits.push(value.room.id)
  return route.fulfill({status:200,json:value})
 })
 await page.goto(service.url)
 const pick=async(actor,move,target,keyboard=false)=>{
  const press=async locator=>{
   await locator.waitFor({state:'visible'})
   if(keyboard)await locator.press('Enter')
   else await locator.click()
  }
  const sprite=id=>page.locator('[data-id="'+id+'"] .pet-hit')
  await press(sprite(actor))
  await press(page.locator('#pet-picker [data-skill="'+move+'"]'))
  await press(sprite(target))
 }
 const settle=async()=>{
  await pick('p1','hit','e1')
  await pick('p2','heal','p1',true)
  await pick('p3','hit','e1')
  const button=page.locator('#commit')
  await button.waitFor({state:'visible'})
  assert.equal(await button.isEnabled(),true)
  await button.press('Enter')
 }
 const hint=page.locator('#loss-hint')
 await hint.waitFor({state:'hidden'})
 await settle()
 await hint.waitFor({state:'visible'})
 assert.equal(await hint.count(),1)
 assert.equal(await hint.evaluate(n=>n.getAttribute('aria-live')),null)
 assert.equal(await hint.innerText(),'\u6cbb\u7597\u51fa\u624b\u524d\uff0c\u8d1f\u8d23\u6cbb\u7597\u7684\u7075\u5ba0\u5df2\u7ecf\u5012\u4e0b\u3002')
 assert.equal(fixture.view().room.result,'loss')
 assert.equal(fixture.view().room.reward,null)
 const first=fixture.view().room.id
 assert.deepEqual(commits,[first])
 await page.reload()
 await page.locator('[data-stage="'+stage+'"]').waitFor({state:'visible'})
 await hint.waitFor({state:'hidden'})
 assert.equal(await hint.textContent(),'')
 assert.equal(fixture.view().room.id,first)
 assert.deepEqual(commits,[first])
 await page.locator('[data-stage="'+stage+'"]').press('Enter')
 await page.locator('#commit').waitFor({state:'visible'})
 await hint.waitFor({state:'hidden'})
 assert.notEqual(fixture.view().room.id,first)
 assert.equal(fixture.view().room.lossHint,undefined)
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
 console.log('PASS Windows Edge: one supported tower hint, mouse/keyboard, no replay after refresh, retry clears it')
}finally{
 await browser?.close()
 await service.close()
}
