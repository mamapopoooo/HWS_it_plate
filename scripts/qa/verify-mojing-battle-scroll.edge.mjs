
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {startStorySlice} from './pve-story-slice.mjs'
import {pveFillOpen} from './pve-surface-actions-test.mjs'

const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
process.env.NODE_ENV='development'
const service=await startStorySlice({enabled:true})
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
try{
 const page=await browser.newPage({viewport:{width:390,height:690}})
 const errors=[],out=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  if(!r.request().url().startsWith(service.url+'/')){out.push(r.request().url());return r.abort()}
  return r.continue()
 })
 const state=()=>page.request.get(service.url+'/state').then(r=>r.json())
 await page.goto(service.url)
 await page.locator('#turn').getByText(/第 1 回合/).waitFor()
 assert.match(await page.locator('#chapter-ribbon').innerText(),/西山行记 · 陆吾篇 · 1\/5/)
 assert.match(await page.locator('#chapter-hook').innerText(),/陆吾/)
 assert.equal(await page.locator('#stage-art select').count(),0)
 const hit=id=>page.locator('[data-id="'+id+'"] .pet-hit')
 await hit('p3').click()
 assert.equal(await page.locator('#pet-picker [data-skill=ward] svg').count(),1)
 await page.locator('#pet-picker [data-skill=ward]').click()
 assert.equal(await page.locator('.figure[data-valid=true]').count(),3)
 assert(await hit('e1').isDisabled())
 await page.keyboard.press('Escape')
 assert(await page.locator('#pet-picker [data-skill=ward]').evaluate(x=>document.activeElement===x))
 await page.keyboard.press('Escape')
 assert(await hit('p3').evaluate(x=>document.activeElement===x))
 await hit('p3').press('Enter')
 await page.locator('#pet-picker [data-skill=ward]').press('Enter')
 await page.locator('#pet-picker .picker-ops button').first().click()
 assert(await page.locator('#pet-picker [data-skill=ward]').evaluate(x=>document.activeElement===x))
 await page.locator('#pet-picker [data-skill=ward]').press('Enter')
 await hit('p1').click()
 assert.equal(await page.locator('[data-id=p1]').getAttribute('data-picked'),'true')
 assert.equal(await page.locator('[data-id=p3]').getAttribute('data-assigned'),'true')
 await hit('p3').press('Enter')
 await page.keyboard.press('Escape')
 assert(await hit('p3').evaluate(x=>document.activeElement===x))
 assert.equal(await page.locator('[data-id=p3]').getAttribute('data-assigned'),'true')
 assert(await page.locator('#commit').isDisabled())
 let view=await state()
 for(let i=0;i<8&&!view.room.result;i++){
  await pveFillOpen(page)
  const sent=page.waitForResponse(r=>r.url()===service.url+'/turn')
  await page.locator('#commit').click()
  const res=await sent;assert.equal(res.status(),200);view=await res.json()
 }
 assert.equal(view.room.result,'win')
 const scroll=page.locator('#story-copy'), paper=page.locator('#story-drawer')
 await scroll.waitFor()
 assert(await scroll.evaluate(x=>document.activeElement===x))
 assert(await paper.evaluate(d=>d.open))
 assert.match(await page.locator('#story-heading').innerText(),/陆吾篇.*战后行记/)
 assert.match(await page.locator('#story-intro').innerText(),/游戏剧情/)
 assert.deepEqual(await paper.evaluate(d=>{const r=d.getBoundingClientRect()
  return [Math.abs(r.left+r.width/2-innerWidth/2)<2,Math.abs(r.top+r.height/2-innerHeight/2)<2,
   getComputedStyle(d,'::before').height==='9px',getComputedStyle(d).animationName==='ink-scroll-open'] }),[true,true,true,true])
 // Force an overflowing reading sample to verify the controls even for a short first-stage entry.
 await scroll.evaluate(area=>{const sample=document.createElement('p');sample.style.paddingBottom='600px';sample.textContent='长卷滚动回归占位';area.append(sample)})
 await page.waitForFunction(()=>document.querySelector('#story-copy').scrollTop>4)
 await page.locator('#story-pause').click()
 const at=await scroll.evaluate(x=>x.scrollTop)
 await page.waitForTimeout(300)
 assert.equal(await scroll.evaluate(x=>x.scrollTop),at)
 await page.locator('#story-fast').click()
 await page.waitForFunction(at=>document.querySelector('#story-copy').scrollTop>at+8,at)
 await page.locator('#story-slow').click()
 const slower=await scroll.evaluate(x=>x.scrollTop)
 await page.waitForFunction(at=>document.querySelector('#story-copy').scrollTop>at+4,slower)
 assert(await page.locator('#story-slow').evaluate(x=>document.activeElement===x))
 assert.equal((await state()).room.stage,'story-1','scrolling never advances the stage')
 assert.equal(await page.locator('[data-stage]').count(),1)
 await page.locator('#story-next button').click()
 await page.locator('#turn').getByText(/第 1 回合/).waitFor()
 assert.equal((await state()).room.stage,'story-focus')
 assert.equal(await page.locator('#story-drawer').isVisible(),false)
 const manual=await startStorySlice({enabled:true})
 try{
  const quiet=await browser.newPage({viewport:{width:390,height:690},reducedMotion:'reduce'})
  await quiet.goto(manual.url)
  await quiet.locator('[data-id=p1] .pet-hit').waitFor()
  let won
  for(let i=0;i<8&&!won?.room.result;i++){
   await pveFillOpen(quiet)
   const sent=quiet.waitForResponse(r=>r.url()===manual.url+'/turn')
   await quiet.locator('#commit').press('Enter')
   won=await (await sent).json()
  }
  assert.equal(won.room.result,'win')
  const plain=quiet.locator('#story-copy')
  await plain.waitFor()
  assert(await plain.evaluate(x=>document.activeElement===x))
  await plain.evaluate(x=>x.append(Object.assign(document.createElement('div'),{style:'height:900px'})))
  await quiet.waitForTimeout(350)
  assert.equal(await plain.evaluate(x=>x.scrollTop),0)
  assert.equal(await quiet.locator('#story-pause').getAttribute('aria-pressed'),'true')
  const next=quiet.locator('#story-next button')
  await next.press('Enter')
  await quiet.locator('#story-drawer').waitFor({state:'hidden'})
  assert.equal((await quiet.request.get(manual.url+'/state').then(r=>r.json())).room.stage,'story-focus')
  await quiet.close()
 }finally{await manual.close()}
 assert.deepEqual(errors,[]);assert.deepEqual(out,[])
 console.log('PASS Edge: clickable sprites, shared icon, eligible blue/selected red; centered scroll unfolds on victory; pause/fast, independent next-stage choice')
}finally{await browser.close();await service.close()}
