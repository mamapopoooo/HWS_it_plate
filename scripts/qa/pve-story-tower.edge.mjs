import { kunlunBossPractice } from './pve-story-kunlun-practice.fixture.mjs'
import { pvePick,pveFillOpen,expectUnaffordable } from './pve-surface-actions-test.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { startStorySlice } from './pve-story-slice.mjs'
import { towerStages } from './pve-story-tower.mjs'
import { enemyChoices } from './pve-story-enemy.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'

// Exercises browser/HTTP entry points; the test driver enumerates only legal player actions.
function bestActions(room){
 const kunlun=kunlunBossPractice(room);if(kunlun)return kunlun
 const state=room.state, level=towerStages.find(x=>x.id===room.stage), foes=state.pets.filter(p=>p.side==='enemy'&&p.hp)
 const team=state.pets.filter(p=>p.side==='player'&&p.hp)
 if(!level)return team.map(p=>({actor:p.id,move:'hit',target:foes[0].id}))
 const ai=enemyChoices(state,level,room.round)
 let best=null, bestScore=-Infinity
 function search(i,steps,cost){
  if(i===team.length){
   const out=resolveSixRound(state,[...steps,...ai])
   if(!out.ok)return
   let score=out.state.energy.player*.25
   for(const p of out.state.pets){
    const original=state.pets.find(x=>x.id===p.id)
    if(p.side==='player')score+=(p.hp?45:0)+p.hp*.75+Math.min(28,p.shield)*.36
    else score-=(p.hp?70:0)+p.hp*(original.skills.includes('ward')||original.skills.includes('heal')?1.45:1.05)+Math.min(28,p.shield)*.30
   }
   if(!out.state.pets.some(p=>p.side==='enemy'&&p.hp))score+=1000
   if(!out.state.pets.some(p=>p.side==='player'&&p.hp))score-=1000
   if(score>bestScore){bestScore=score;best=steps}
   return
  }
  const p=team[i]
  for(const move of p.skills){
   const rule=resolveSixRound.moveRule(move)
   if(cost+rule.cost>state.energy.player)continue
   const targets=rule.mode==='all'?[null]:(rule.mode==='ally'?team:foes).map(x=>x.id)
   for(const target of targets)search(i+1,[...steps,{actor:p.id,move,target}],cost+rule.cost)
  }
 }
 search(0,[],0);assert(best)
 return best
}
const pick=(pet,move,target)=>({actor:pet,move,target})
const H=(pet,target)=>pick(pet,'hit',target), W=(target)=>pick('p3','ward',target)
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
process.env.NODE_ENV='development'
const app=await startStorySlice({enabled:true})
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions']})
try{
 const ctx=await browser.newContext({viewport:{width:390,height:820},serviceWorkers:'block'})
 const p=await ctx.newPage(), errors=[], outside=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>{if(!r.request().url().startsWith(app.url+'/')){outside.push(r.request().url());return r.abort()}return r.continue()})
 const get=()=>ctx.request.get(app.url+'/state').then(r=>r.json())
 const post=async(route,data,status=200)=>{
  const r=await ctx.request.post(app.url+'/'+route,{data})
  assert.equal(r.status(),status,await r.text())
  return r.json()
 }
 const begin=id=>post('start',{stage:id})
 const act=({room},choices=bestActions(room))=>post('turn',{id:room.id,round:room.round,choices})
 const round=number=>p.waitForFunction(n=>document.querySelector('#turn')?.textContent.includes('第 '+n+' 回合'),number)
 async function artAfterReload(expected,view){
  await p.reload()
  const terrain=p.locator('#stage-art .terrain')
  await p.waitForFunction(expected=>{
   const it=document.querySelector('#stage-art .terrain')
   return it?.getAttribute('src')===expected&&it.complete&&it.naturalWidth>0
  },expected)
  const skin=await terrain.evaluate(async image=>{
   await image.decode()
   const css=getComputedStyle(image),r=image.getBoundingClientRect()
   const figure=[...document.querySelectorAll('#figures .figure')].map(x=>{
    const hit=x.querySelector('.pet-hit'), box=hit.getBoundingClientRect()
    return box.width>0&&box.height>0&&box.left>=0&&box.right<=innerWidth
   })
   return {fit:css.objectFit,position:css.objectPosition,paint:r.width>0&&r.height>0,width:image.naturalWidth,height:image.naturalHeight,figure}
  })
  assert.equal(skin.fit,'cover');assert.equal(skin.position,'50% 58%');assert.equal(skin.paint,true)
  assert.deepEqual(skin.figure,Array(6).fill(true))
  if(expected.includes('cloister'))assert.deepEqual([skin.width,skin.height],[1672,941])
  const restored=await get()
  assert.deepEqual(restored.room,view.room)
 }
 const stageBtn=n=>p.locator('[data-stage="tower-'+n+'"]')
 const fullHealth=({room})=>assert(room.state.pets.filter(x=>x.side==='player').every(x=>x.hp===x.max&&x.shield===0))
 async function finish(view,reward){
  for(let i=0;i<12&&!view.room.result;i++)view=await act(view)
  assert.equal(view.room.result,'win','failed '+view.room.stage)
  assert.deepEqual(view.room.reward,reward)
  return view
 }
 function assertMatchesWarnings(before,after){
  for(const w of before.room.warnings){
   const actions=after.room.events.filter(x=>x.actor===w.actor&&['damage','heal','shield'].includes(x.kind))
   if(w.target===null)assert(actions.every(x=>x.target.startsWith('p')))
   else assert(actions.every(x=>x.target===w.target),'executed target must match visible warning')
  }
 }
 async function clickPlay(choices){
  for(const ch of choices){
   await pvePick(p,ch.actor,ch.move,ch.target)
  }
  const response=p.waitForResponse(r=>r.url()===app.url+'/turn')
  await p.locator('#commit').click()
  const r=await response;assert.equal(r.status(),200,await r.text());return r.json()
 }
 await p.goto(app.url);await round(1);assert.equal(await stageBtn(1).count(),0)
 await post('start',{stage:'tower-1'},400)
 for(const id of ['story-1','story-focus','story-ward','story-heal','story-boss'])await finish(id==='story-1'?await get():await begin(id),id==='story-boss'?{coin:20,xp:30}:{coin:10,xp:15})
 const first=await get()
 assert.equal(first.coin,60);assert.deepEqual(first.roster.map(x=>x.xp),[90,90,90])
 assert.deepEqual(first.map.filter(x=>x.id.startsWith('tower-')).map(x=>x.unlocked),[true,...Array(9).fill(false)])
 const fixed={
  2:[H('p1','e3'),H('p2','e3'),W('p1')],
  3:[H('p1','e1'),H('p2','e1'),W('p1')],
  4:[H('p1','e3'),H('p2','e3'),W('p3')],
  6:[H('p1','e1'),H('p2','e1'),W('p2')],
 }
 for(let n=1;n<=9;n++){
  await post('start',{stage:'tower-'+(n+1)},400)
  let fight=await begin('tower-'+n);fullHealth(fight)
  if([3,4,7,8].includes(n)){
   await p.setViewportSize({width:n===7||n===8?1280:390,height:820})
   await artAfterReload(n===4||n===7?'/art/guanshan-mid-cloister.webp':'/art/tower-battle.webp',fight)
  }
  if(fixed[n]){
   const before=fight;fight=await act(fight,fixed[n]);assertMatchesWarnings(before,fight)
   if(n===2)assert(fight.room.events.some(x=>x.actor==='e2'&&x.kind==='shield'&&x.target==='e1'&&x.amount===28))
   if(n===3)assert(fight.room.events.some(x=>x.actor==='e2'&&x.kind==='heal'&&x.target==='e1'&&x.amount===34))
   if(n===4)assert.equal(fight.room.events.filter(x=>x.actor==='e2'&&x.kind==='damage').length,3)
   if(n===6)assert.deepEqual(fight.room.events.filter(x=>['e2','e3'].includes(x.actor)).map(x=>x.kind),['shield','heal'])
  }
  const cleared=await finish(fight,n===5?{coin:15,xp:30}:{coin:5,xp:15})
  assert(cleared.map.find(x=>x.id==='tower-'+(n+1)).unlocked)
 }
 const before10=await get()
 assert.equal(before10.coin,115);assert.deepEqual(before10.roster.map(x=>x.xp),[240,240,240])
 assert.deepEqual(before10.towerKeepsakes,['护印塔徽'])
 // Bad strategy deliberately uses guarding/healing on the wrong allies and attacks into the guard.
 let loss=await begin('tower-10');fullHealth(loss);await artAfterReload('/art/tower-battle.webp',loss)
 await p.waitForFunction(()=>{const x=document.querySelector('#figures [data-foe-art=boss] img');return x?.complete&&x.naturalWidth===576&&x.getAttribute('src')==='/art/bossfoe.webp'})
 for(let i=0;i<12&&!loss.room.result;i++){
  let energy=loss.room.state.energy.player
  const target=loss.room.state.pets.find(x=>x.side==='enemy'&&x.hp).id
  const moves=loss.room.state.pets.filter(x=>x.side==='player'&&x.hp).map(x=>{
   if(x.id==='p2'&&energy>=25){energy-=25;return pick(x.id,'heal','p2')}
   if(x.id==='p3'&&energy>=15){energy-=15;return W('p3')}
   return H(x.id,target)
  })
  loss=await act(loss,moves)
 }
 assert(['loss','draw'].includes(loss.room.result),'bad training strategy must fail')
 assert.equal(loss.room.reward,null);assert.equal(loss.coin,115);assert.deepEqual(loss.towerKeepsakes,['护印塔徽'])
 await p.reload();await p.getByText(/可免费重试/).waitFor()
 await stageBtn(10).click();await round(1)
 let before=await get();fullHealth(before)
 await p.getByText(/云顶守塔者（重击） → 狰/).waitFor()
 let live=await clickPlay([H('p1','e3'),H('p2','e3'),W('p1')])
 assertMatchesWarnings(before,live)
 assert(live.room.events.some(x=>x.actor==='e1'&&x.target==='p1'&&x.absorbed===28))
 await round(2);await p.getByText(/云顶守塔者（群攻） → 全体己方/).waitFor()
 before=live;live=await clickPlay([H('p1','e2'),H('p2','e2'),W('p1')])
 assertMatchesWarnings(before,live)
 assert.equal(live.room.events.filter(x=>x.actor==='e1'&&x.kind==='damage').length,3)
 const final=await finish(live,{coin:15,xp:30})
 assert.equal(final.coin,130);assert.deepEqual(final.roster.map(x=>x.xp),[270,270,270])
 assert.deepEqual(final.towerKeepsakes,['护印塔徽','观山踏云称号','塔景摆件'])
 assert(final.map.filter(x=>x.id.startsWith('tower-')).every(x=>x.cleared))
 await p.reload();await p.getByText(/观山踏云称号、塔景摆件/).waitFor()
 await finish(await begin('tower-10'),null)
 assert.equal((await get()).coin,130)
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
 console.log('PASS Windows Edge/HTTP: all ten tower clears, ward/heal/group, alternating marked boss, failed retry full HP, +70 QA coins/+180 XP, keepsakes, replay no reward')
}finally{await browser.close();await app.close()}
