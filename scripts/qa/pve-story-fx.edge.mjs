import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { startStorySlice } from './pve-story-slice.mjs'

const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
process.env.NODE_ENV='development'
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions']})
try{
 for(const width of [320,1280]){
  const app=await startStorySlice({enabled:true})
  const ctx=await browser.newContext({viewport:{width,height:820},serviceWorkers:'block',reducedMotion:'no-preference'})
  await ctx.addInitScript(()=>{
   window.fxJournal={nodes:[],starts:[]}
   addEventListener('animationstart',e=>{if(e.target.matches('.battle-fx'))window.fxJournal.starts.push(e.animationName)})
   new MutationObserver(records=>{
    for(const entry of records)for(const node of entry.addedNodes){
     if(node.nodeType===1&&node.matches('.battle-fx')){
      window.fxJournal.nodes.push([node.parentElement.dataset.id,node.dataset.fx])
     }
    }
   }).observe(document,{subtree:true,childList:true})
  })
  const p=await ctx.newPage(), errors=[], outside=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>{if(!r.request().url().startsWith(app.url+'/')){outside.push(r.request().url());return r.abort()}return r.continue()})
  const get=()=>ctx.request.get(app.url+'/state').then(r=>r.json())
  const clickStage=id=>p.locator('[data-stage="'+id+'"]').click()
  const round=n=>p.waitForFunction(x=>document.querySelector('#turn')?.textContent.includes('第 '+x+' 回合'),n)
  const card=(id,part)=>p.locator('.vitals[data-pet="'+id+'"] '+part)
  const orb=id=>p.locator('.figure[data-id="'+id+'"] .shield-orb')
  const pauseAnimations=()=>p.waitForFunction(()=>document.getAnimations().every(a=>a.playState==='finished'||!a.effect?.target?.matches('.battle-fx')))
  const motion=()=>p.evaluate(()=>window.fxJournal)
  const expected=es=>es.flatMap(e=>e.kind==='heal'&&e.amount>0?[[e.target,'heal']]:
   e.kind==='shield'&&e.amount>0?[[e.target,'ward']]:
   e.kind==='damage'&&['hit','bite','thorn','swoop'].includes(e.move)&&(e.loss||e.absorbed)?[[e.target,'claw']]:[])
  async function choose(id,move,target){
   await p.locator('#move-'+id).selectOption(move)
   if(target)await p.locator('#target-'+id).selectOption(target)
  }
  async function turn(status=200){
   const response=p.waitForResponse(r=>r.url()===app.url+'/turn')
   await p.locator('#commit').click()
   const r=await response;assert.equal(r.status(),status,await r.text())
   return r.json()
  }
  async function checkFx(events){
   const list=expected(events)
   await p.waitForFunction(n=>window.fxJournal.starts.length>=n,list.length)
   await pauseAnimations()
   const journal=await motion()
   assert.deepEqual(journal.nodes,list,'one visual per authoritative effective event')
   assert.equal(journal.starts.length,list.length,'one start per visual')
   for(const [,kind] of list)assert(journal.starts.includes('pve-'+kind))
  }
  async function noReplay(n){
   await p.reload();await round(n)
   // Two paint frames prove snapshots render without animation nodes.
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
   assert.deepEqual(await motion(),{nodes:[],starts:[]})
   assert.equal(await p.locator('.battle-fx').count(),0)
  }
  async function api(route,data){
   const r=await ctx.request.post(app.url+'/'+route,{data});assert.equal(r.status(),200,await r.text());return r.json()
  }
  try{
   await p.goto(app.url);await round(1)

   await choose('p1','cleave');await choose('p2','heal','p1');await choose('p3','ward','p3')
   await turn(400);await p.getByText('灵力不足',{exact:true}).waitFor()
   assert.deepEqual(await motion(),{nodes:[],starts:[]})

   await choose('p1','hit','e1');await choose('p2','hit','e1');await choose('p3','ward','p3')
   const shield=(await turn()).room;await round(2)
   assert(shield.events.some(e=>e.kind==='shield'&&e.target==='p3'&&e.amount===28))
   await checkFx(shield.events)
   assert(await orb('p3').isVisible())
   assert(await orb('p3').evaluate(x=>getComputedStyle(x,'::after').backgroundImage.includes('svg')))
   assert(await card('p3','.shield-track').isVisible())
   assert.equal(await card('p3','.health-meter').evaluate(x=>x.value),56)
   assert.equal(await card('p3','.vital-numbers').innerText(),'56 (+28) / 56')
   assert.equal(await card('p3','.shield-fill').evaluate(x=>getComputedStyle(x).backgroundColor),'rgb(183, 190, 197)')
   await noReplay(2)
   assert(await orb('p3').isVisible());assert.equal(await card('p3','.vital-numbers').innerText(),'56 (+28) / 56')

   await choose('p2','heal','p1')
   const heal=(await turn()).room;await round(3)
   assert(heal.events.some(e=>e.kind==='heal'&&e.target==='p1'&&e.amount===34))
   await checkFx(heal.events)
   assert((await motion()).starts.includes('pve-heal'))
   assert((await motion()).starts.includes('pve-claw'))
   await noReplay(3)
   assert.equal(await card('p1','.vital-numbers').innerText(),'54 / 56')
   await turn()
   await p.getByText(/首通：/).waitFor()
   const focus=await api('start',{stage:'story-focus'})
   let current=focus
   for(let i=0;i<12&&!current.room.result;i++){
    const {id,round,state}=current.room,target=state.pets.find(x=>x.side==='enemy'&&x.hp).id
    const choices=state.pets.filter(x=>x.side==='player'&&x.hp).map(x=>({actor:x.id,move:'hit',target}))
    current=await api('turn',{id,round,choices})
   }
   assert.equal(current.room.result,'win')

   await p.emulateMedia({reducedMotion:'reduce'})
   await p.reload();await clickStage('story-ward');await round(1)
   await choose('p1','hit','e2');await choose('p2','hit','e3');await choose('p3','ward','p1')
   const broken=(await turn()).room;await round(2)
   assert(broken.events.some(e=>e.actor==='e1'&&e.target==='p1'&&e.absorbed===28&&e.loss===4))
   assert.equal(await orb('p1').count(),0)
   assert.equal(await card('p1','.shield-track').count(),0)
   assert.equal(await card('p1','.vital-numbers').innerText(),'52 / 56')
   await p.locator('#battle-log > summary').click()
   assert(await p.locator('#events').getByText(/护盾挡 28/).isVisible())
   await choose('p3','ward','p3')
   const reducedShield=(await turn()).room;await round(3)
   assert(reducedShield.events.some(e=>e.kind==='shield'&&e.target==='p3'&&e.amount===28))
   assert(await orb('p3').isVisible());assert(await card('p3','.shield-track').isVisible())
   assert.equal(await card('p3','.vital-numbers').innerText(),'56 (+28) / 56')
   assert.deepEqual(await motion(),{nodes:[],starts:[]})
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  }finally{await ctx.close();await app.close()}
  console.log('PASS Windows Edge '+width+': authoritative ward/heal/claw once, persistent honeycomb/gray shield, break, no refresh replay, reduced motion keeps status/log')
 }
}finally{await browser.close()}
