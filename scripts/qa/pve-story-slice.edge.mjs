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
 for(const width of [320,390,1280]){
  const app=await startStorySlice({enabled:true})
  const context=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block'})
  const p=await context.newPage(), errors=[], outside=[]
  if(width===320)await (await context.newCDPSession(p)).send('Emulation.setCPUThrottlingRate',{rate:4})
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
  const finish=async(nextId,expected)=>{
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
  const win=async(id,nextId,expected)=>{
   await startId(id);await roundText(1);return finish(nextId,expected)
  }
  try{
   await p.goto(app.url);await p.locator('[data-stage="story-1"]').waitFor()
   assert(await p.locator('[data-stage="tower-1"]').isDisabled())
   await startId('story-1');await roundText(1)
   await p.waitForFunction(()=>{
    const a=[...document.querySelectorAll('#stage-art img')],f=document.querySelectorAll('#figures .figure')
    return a.length===7&&f.length===6&&a.every(x=>x.complete&&x.naturalWidth>0)
   })
   assert.equal(await p.locator('#stage-art .figure[data-foe-art=stone] img').count(),2)
   assert.equal(await p.locator('#stage-art .figure[data-foe-art=wind] img').count(),1)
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
   await win('story-1','story-focus',null)
   assert.equal((await get()).coin,10)
   assert(await p.locator('[data-stage="story-boss"]').isDisabled())

   await startId('story-focus');await roundText(1)
   r=await next();assert.equal(r.status(),200)
   const focus=(await r.json()).room
   const hits=focus.events.filter(x=>x.target==='e1'&&x.kind==='damage')
   assert.deepEqual(hits.map(x=>[x.loss,x.ko]),[[18,false],[18,false],[9,true]])
   assert(!focus.events.some(x=>x.actor==='e1'&&x.kind==='damage'),'focus kills before its counterattack')
   await finish('story-ward',{coin:10,xp:15})

   await startId('story-ward');await roundText(1)
   await p.getByText(/攻击预告：风压影 → 狰/).waitFor()
   await p.getByText(/狰 · 输出（被点名）/).waitFor()
   await p.locator('#move-p3').selectOption('ward')
   await p.locator('#target-p3').selectOption('p1')
   r=await next();assert.equal(r.status(),200)
   const ward=(await r.json()).room
   const shieldAt=ward.events.findIndex(x=>x.kind==='shield'&&x.target==='p1')
   const biteAt=ward.events.findIndex(x=>x.actor==='e1'&&x.kind==='damage')
   assert(shieldAt>=0&&biteAt>shieldAt)
   assert.deepEqual([ward.events[biteAt].target,ward.events[biteAt].absorbed,ward.events[biteAt].loss],['p1',28,4])
   await finish('story-heal',{coin:10,xp:15})

   await startId('story-heal');await roundText(1)
   await p.getByText(/倒下不能靠慢疗复活/).waitFor()
   await p.locator('#move-p2').selectOption('heal')
   await p.locator('#target-p2').selectOption('p1')
   r=await next();assert.equal(r.status(),200)
   const failedHeal=(await r.json()).room
   assert.equal(failedHeal.state.pets.find(x=>x.id==='p1').hp,0)
   const koAt=failedHeal.events.findIndex(x=>x.ko&&x.target==='p1')
   const lateAt=failedHeal.events.findIndex(x=>x.actor==='p2'&&x.kind==='target_down')
   assert(koAt>=0&&lateAt>koAt)
   await finish('story-boss',{coin:10,xp:15})

   await startId('story-heal');await roundText(1)
   await p.locator('#move-p2').selectOption('heal')
   await p.locator('#target-p2').selectOption('p3')
   r=await next();assert.equal(r.status(),200)
   const safeHeal=(await r.json()).room
   assert.equal(safeHeal.state.pets.find(x=>x.id==='p3').hp,56)
   assert(safeHeal.events.some(x=>x.actor==='p2'&&x.kind==='heal'&&x.target==='p3'&&x.amount===23))
   await finish('story-boss',null)
   assert.equal((await get()).coin,40)

   await win('story-boss','tower-1',{coin:20,xp:30})
   const chapter=await get()
   assert.equal(chapter.coin,60)
   assert.deepEqual(chapter.roster.map(x=>x.xp),[90,90,90])
   await win('tower-1',null,{coin:5,xp:15})
   await p.waitForFunction(()=>{const img=document.querySelector('#stage-art .terrain');return img.complete&&img.naturalWidth===1536&&img.getAttribute('src')==='/art/tower-battle.webp'})
   await p.reload()
   await p.getByText('测试灵币：65',{exact:true}).waitFor()
   assert.deepEqual((await get()).roster.map(x=>x.xp),[105,105,105])
   assert.deepEqual(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  }finally{await context.close();await app.close()}
  console.log('PASS Windows Edge '+width+': five-stage chapter, focus, pre-emptive ward, late heal, replay, tower; no external requests')
 }
}finally{await browser.close()}
