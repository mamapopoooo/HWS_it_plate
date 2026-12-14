import { zhangeBossPractice } from "./pve-story-zhange-practice.fixture.mjs"
import { kunlunBossPractice } from './pve-story-kunlun-practice.fixture.mjs'
import { pvePick,pveFillOpen,expectUnaffordable } from './pve-surface-actions-test.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { startStorySlice } from './pve-story-slice.mjs'

const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
process.env.NODE_ENV='development'
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking','--disable-sync','--disable-extensions']})
try{
 for(const width of [320,1280]){
  const app=await startStorySlice({enabled:true})
  const ctx=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block'})
  const p=await ctx.newPage(), errors=[], outside=[]
  if(width===320)await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate',{rate:4})
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>{if(!r.request().url().startsWith(app.url+'/')){outside.push(r.request().url());return r.abort()}return r.continue()})
  const get=()=>ctx.request.get(app.url+'/state').then(r=>r.json())
  const button=id=>p.locator('[data-stage="'+id+'"]')
  const round=number=>p.waitForFunction(n=>document.querySelector('#turn')?.textContent.includes('第 '+n+' 回合'),number)
  const start=async id=>{
   if(id==='story-1'&&(await get()).room?.stage===id){await round(1);return}
   await button(id).click();await round(1)
  }
  const choose=async(pet,move,target)=>{
   await pvePick(p,pet,move,target)
  }
  async function play(){
   const before=(await get()).room
   for(const {actor,move,target} of kunlunBossPractice(before)??zhangeBossPractice(before)??[])await pvePick(p,actor,move,target)
   await pveFillOpen(p)
   await round(before.round)
   const response=p.waitForResponse(r=>r.url()===app.url+'/turn')
   await p.locator('#commit').click()
   const r=await response
   assert.equal(r.status(),200,await r.text())
   const {room}=await r.json()
   for(const mark of before.warnings){
    const e=room.events.find(x=>x.actor===mark.actor&&x.kind==='damage')
    if(e&&mark.target!==null)assert.equal(e.target,mark.target,'executed target must match advertised target')
   }
   return room
  }
  async function finish(reward){
   let room=(await get()).room
   for(let i=0;i<12&&!room.result;i++)room=await play()
   assert.equal(room.result,'win')
   assert.deepEqual(room.reward,reward)
  }
  const small={coin:10,xp:15}, boss={coin:20,xp:30}
  try{
   await p.goto(app.url);await round(1)
   assert(await p.locator('#heritage').isHidden());assert.equal(await p.locator('#heritage-food-art').getAttribute('src'),null)
   assert.equal(await button('zhange-listen').count(),0);assert.equal(await button('tower-1').count(),0)
   for(const id of ['story-1','story-focus','story-ward','story-heal','story-boss']){
    await start(id);await finish(id==='story-boss'?boss:small)
   }
   await p.locator('[data-stage="zhange-listen"]:enabled').waitFor();assert.equal(await button('tower-1').count(),0);assert((await get()).map.find(s=>s.id==='tower-1').unlocked)
   assert.equal(await button('zhange-boss').count(),0)
   await start('zhange-listen')
   await p.getByText(/攻击预告：听石影（击石鸣 · 重击） → 狰/).waitFor()
   await choose('p3','ward','p1')
   const listen=await play()
   assert(listen.events.some(x=>x.actor==='e1'&&x.target==='p1'&&x.absorbed===28&&x.loss===4))
   await finish(small)

   await start('zhange-swap')
   await choose('p1','hit','e2');await choose('p2','hit','e3');await choose('p3','ward','p1')
   const swap1=await play()
   assert(swap1.events.some(x=>x.actor==='e1'&&x.target==='p1'&&x.absorbed===28))
   await round(2);await p.getByText(/轮痕影（换向重击） → 陆吾/).waitFor()
   await choose('p3','ward','p3')
   const swap2=await play()
   assert(swap2.events.some(x=>x.actor==='e1'&&x.target==='p3'&&x.absorbed===28))
   await finish(small)

   await start('zhange-echo')
   await p.getByText(/应声慢攻手（应声重击） → 陆吾/).waitFor()
   await choose('p1','hit','e2');await choose('p3','hit','e2')
   const echo=await play()
   assert(echo.events.some(x=>x.target==='e2'&&x.ko))
   assert(echo.events.some(x=>x.actor==='e2'&&x.kind==='cancelled'))
   assert(!echo.events.some(x=>x.actor==='e2'&&x.kind==='damage'))
   await finish(small)

   await start('zhange-offbeat')
   await p.getByText(/重拍影（重击） → 狰.*轻拍影（轻击） → 陆吾/).waitFor()
   await choose('p2','heal','p3');await choose('p3','ward','p1')
   const off=await play(), index=(actor,target,kind)=>off.events.findIndex(x=>x.actor===actor&&x.target===target&&x.kind===kind)
   const ward=index('p3','p1','shield'), heavy=index('e1','p1','damage'), light=index('e2','p3','damage'), heal=index('p2','p3','heal')
   assert(ward>=0&&heavy>ward&&light>=0&&heal>light)
   assert.equal(off.events[heavy].absorbed,28);assert.equal(off.events[heal].amount,34)
   await finish(small)

   await start('zhange-boss')
   assert.match(await p.locator('#lead').innerText(),/48\/56/)
   assert.equal((await get()).room.state.pets.find(p=>p.id==='p3').hp,48)
   await p.waitForFunction(()=>{const x=document.querySelector('#figures [data-foe-art=zheng-shadow] img');return x?.complete&&x.naturalWidth>0&&x.getAttribute('src')==='/art/pet-zheng-form1.webp'})
   await p.getByText(/五尾狰影（击石鸣 · 重击） → 陆吾/).waitFor()
   const first=await play()
   assert(first.events.some(x=>x.actor==='e1'&&x.target==='p3'&&x.kind==='damage'))
   assert(first.events.some(x=>x.actor==='e2'&&x.target==='p2'&&x.absorbed===28))
   await finish(boss)
   const complete=await get()
   assert.equal(complete.coin,120);assert.deepEqual(complete.roster.map(x=>x.xp),[180,180,180])
   assert(complete.map.filter(x=>x.id.startsWith('zhange-')).every(x=>x.cleared))
   await p.locator('#story-library > summary').click();await p.locator('#heritage').waitFor();await p.waitForFunction(()=>document.querySelector('#heritage-food-art').naturalWidth===736)
   assert.equal(await p.locator('#heritage-food h3').innerText(),'朱家角镇 · 灰汤粽制作技艺')
   assert.equal(await p.locator('#heritage-boat h3').innerText(),'盈浦街道 · 端午划龙舟习俗')
   assert.equal(await p.locator('#heritage a[href^="https://www.shqp.gov.cn/"]').count(),2)
   assert.match(await p.locator('#heritage').innerText(),/不是《山海经》里的故事/)
   assert(!complete.map.find(x=>x.id==='tower-1').cleared)
   await p.locator('#chapter-interlude').waitFor(); assert.match(await p.locator('#chapter-interlude').innerText(),/风物驿站/)
   assert.equal((await ctx.request.post(app.url+'/start',{data:{stage:'zhange-boss'}})).status(),200)
   await p.reload();await round(1);await finish(null)
   assert.equal((await get()).coin,120)
   await start('tower-1');await finish({coin:5,xp:15})
   await p.reload();await p.getByText('测试灵币：125',{exact:true}).waitFor()
   await p.locator('#story-library > summary').click();await p.locator('#heritage').waitFor()
   const archive=p.locator('#chapter-archive details[data-entry="zhange-boss"]')
   await archive.locator('summary').click()
   await archive.getByText(/五条尾巴、一只角/).waitFor()
   await archive.getByText(/这段驿站故事不出自原典/).waitFor()
   assert.deepEqual((await get()).roster.map(x=>x.xp),[195,195,195])
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  }finally{await ctx.close();await app.close()}
  console.log('PASS Windows Edge muted '+width+': five Zhange battles, exact marked targets, alternating guard, interrupt, shield/heal, archive, independent tower and no double award')
 }
}finally{await browser.close()}
