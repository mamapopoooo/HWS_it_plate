import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { startStorySlice } from './pve-story-slice.mjs'

const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
process.env.NODE_ENV='production'
await assert.rejects(startStorySlice({enabled:true}),/未开启/)
process.env.NODE_ENV='development'
await assert.rejects(startStorySlice(),/未开启/)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions']})
try{
 for(const width of [390,1280]){
  const app=await startStorySlice({enabled:true})
  const context=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block'})
  const p=await context.newPage(), errors=[], outside=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>{if(!r.request().url().startsWith(app.url+'/')){outside.push(r.request().url());return r.abort()}return r.continue()})
  const get=()=>context.request.get(app.url+'/state').then(r=>r.json())
  const startId=id=>p.locator('[data-stage="'+id+'"]').click()
  const next=async()=>{
   const promise=p.waitForResponse(r=>r.url()===app.url+'/turn')
   await p.locator('#commit').click()
   return promise
  }
  const roundText=round=>p.locator('#turn').waitFor().then(()=>p.waitForFunction(x=>document.querySelector('#turn').textContent.includes(x),'第 '+round+' 回合'))
  const win=async(id,nextId,expected)=>{
   await startId(id);await roundText(1)
   let last
   for(let i=0;i<12;i++){
    const pre=(await get()).room
    if(pre.result)break
    await roundText(pre.round)
    const r=await next();assert.equal(r.status(),200)
    last={body:r.request().postDataJSON(),view:await r.json()}
    if(last.view.room.result)break
   }
   assert.equal(last.view.room.result,'win')
   assert.deepEqual(last.view.room.reward,expected)
   if(nextId)await p.locator('[data-stage="'+nextId+'"]:enabled').waitFor()
   else await p.locator('#lore').waitFor()
   return last.body
  }
  try{
   await p.goto(app.url);await p.locator('[data-stage="story-1"]').waitFor()
   assert(await p.locator('[data-stage="tower-1"]').isDisabled())
   await startId('story-1');await roundText(1)
   await p.waitForFunction(()=>{
    const a=[...document.querySelectorAll('#stage-art img')],f=document.querySelectorAll('#figures .figure')
    return a.length===4&&f.length===6&&a.every(x=>x.complete&&x.naturalWidth>0)
   })
   const petImage=await context.request.get(app.url+'/art/pet-chiru-form1.webp')
   assert.equal(petImage.status(),200);assert.equal(petImage.headers()['content-type'],'image/webp')
   assert.deepEqual((await petImage.body()).subarray(8,12),Buffer.from('WEBP'))
   assert.equal(await p.getByRole('img',{name:'赤鱬',exact:true}).count(),1)
   assert(await p.locator('#stage-art').evaluate(x=>x.scrollWidth<=x.clientWidth))
   for(const [pet,move] of [['p1','cleave'],['p2','heal'],['p3','ward']])await p.locator('#move-'+pet).selectOption(move)
   assert.equal((await next()).status(),400)
   await p.getByText('灵力不足',{exact:true}).waitFor()
   assert.equal((await get()).room.round,1)
   await p.reload();await roundText(1)
   let r=await next();assert.equal(r.status(),200)
   await roundText(2);r=await next();await roundText(3);r=await next();const first=await r.json()
   assert.equal(first.room.result,'win');assert.deepEqual(first.room.reward,{coin:10,xp:15})
   const old=r.request().postDataJSON()
   assert.equal((await context.request.post(app.url+'/turn',{data:old})).status(),400)
   await p.getByText(/首通：/).waitFor()
   assert(await p.locator('[data-stage="tower-1"]').isDisabled())
   await p.getByText('展开图鉴').click()
   await p.getByText(/原典中的陆吾守昆仑/).waitFor()
   await win('story-1','story-boss',null)
   assert.equal((await get()).coin,10)
   await win('story-boss','tower-1',{coin:20,xp:30})
   await win('tower-1',null,{coin:5,xp:15})
   await p.reload()
   await p.getByText('测试灵币：35',{exact:true}).waitFor()
   assert.deepEqual((await get()).roster.map(x=>x.xp),[60,60,60])
   assert.deepEqual(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  }finally{await context.close();await app.close()}
  console.log('PASS Windows Edge '+width+': actual shared round, rewards once, replay, reload, boss unlocks tower; no external requests')
 }
}finally{await browser.close()}
