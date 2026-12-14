import { pvePick } from './pve-surface-actions-test.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { kunlunGuardLevel, startStorySlice } from './pve-story-slice.mjs'
import { kunlunBossPractice } from './pve-story-kunlun-practice.fixture.mjs'
import { enemyChoices } from './pve-story-enemy.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'

const hit=(actor,target)=>({actor,move:'hit',target})
const ward=target=>({actor:'p3',move:'ward',target})
const heal=target=>({actor:'p2',move:'heal',target})
const fixedAttack=room=>room.state.pets.filter(x=>x.side==='player'&&x.hp)
 .map(x=>hit(x.id,room.state.pets.find(x=>x.side==='enemy'&&x.hp).id))

// Enumerate every legal all-hit target assignment against the actual boss fixture, not just first-slot focus.
function allHitProof(initial){
 const memo=new Set()
 function search(state,round){
  const team=state.pets.filter(p=>p.side==='player'&&p.hp), foes=state.pets.filter(p=>p.side==='enemy'&&p.hp)
  if(!foes.length)return !!team.length
  if(!team.length||round>12)return false
  const key=JSON.stringify([round,state.energy.player,state.energy.enemy,state.pets.map(p=>[p.hp,p.shield])])
  if(memo.has(key))return false
  memo.add(key)
  const ai=enemyChoices(state,kunlunGuardLevel,round)
  const each=(i,choices)=>{
   if(i<team.length)return foes.some(p=>each(i+1,[...choices,hit(team[i].id,p.id)]))
   const result=resolveSixRound(state,[...choices,...ai]);assert(result.ok)
   const next=result.state
   next.energy.player=Math.min(100,next.energy.player+20)
   next.energy.enemy=Math.min(100,next.energy.enemy+20)
   return search(next,round+1)
  }
  return each(0,[])
 }
 assert.equal(search(initial,1),false,'no legal sequence of pure basic attacks can beat this boss')
 return memo.size
}

const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
process.env.NODE_ENV='development'
const app=await startStorySlice({enabled:true})
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions']})
try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
 const page=await context.newPage(), errors=[], outside=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{if(!r.request().url().startsWith(app.url+'/')){outside.push(r.request().url());return r.abort()}return r.continue()})
 const get=()=>context.request.get(app.url+'/state').then(r=>r.json())
 const post=async(route,data)=>{
  const r=await context.request.post(app.url+'/'+route,{data});assert.equal(r.status(),200,await r.text());return r.json()
 }
 async function round(n){await page.waitForFunction(number=>document.querySelector('#turn')?.textContent.includes('第 '+number+' 回合'),n)}
 async function playUI(view,choices){
  await round(view.room.round)
  for(const {actor,move,target} of choices)await pvePick(page,actor,move,target)
  const saved=page.waitForResponse(r=>r.url()===app.url+'/turn')
  await page.locator('#commit').click()
  const r=await saved;assert.equal(r.status(),200,await r.text());return r.json()
 }
 await page.goto(app.url);await round(1)
 for(const stage of ['story-1','story-focus','story-ward','story-heal']){
  let v=stage==='story-1'?await get():await post('start',{stage})
  for(let i=0;i<12&&!v.room.result;i++)v=await post('turn',{id:v.room.id,round:v.room.round,choices:fixedAttack(v.room)})
  assert.equal(v.room.result,'win',stage)
 }
 await page.reload()
 const newBoss=()=>page.locator('[data-stage="story-boss"]').click()
 await newBoss();await round(1)
 let v=await get()
 const states=allHitProof(v.room.state)
 assert.equal(v.coin,40)
 await page.getByText(/守卷将（群攻） → 全体己方/).waitFor()
 await page.getByText(/风锋影（高速重击） → 狰/).waitFor()
 for(let i=0;i<12&&!v.room.result;i++)v=await playUI(v,fixedAttack(v.room))
 assert.equal(v.room.result,'loss')
 assert.equal(v.room.reward,null);assert.equal(v.coin,40)
 assert(v.map.filter(x=>['zhange-listen','tower-1'].includes(x.id)).every(x=>!x.unlocked))
 await page.getByText('挑战未通过，可免费重试',{exact:true}).waitFor()

 await newBoss();await round(1)
 v=await get()
 assert(v.room.state.pets.filter(x=>x.side==='player').every(x=>x.hp===56&&x.shield===0))
 for(let i=0;i<12&&!v.room.result;i++){
  const before=v
  v=await playUI(v,kunlunBossPractice(v.room)??fixedAttack(v.room))
  if(before.room.round===1){
   assert(v.room.events.some(e=>e.actor==='e3'&&e.target==='p1'&&e.absorbed===28&&e.loss===4))
   assert(v.room.events.some(e=>e.target==='e2'&&e.ko))
  }
  if(before.room.round===2)assert(v.room.events.some(e=>e.kind==='heal'&&e.target==='p1'&&e.amount===34))
 }
 assert.equal(v.room.result,'win');assert.equal(v.room.round,6)
 assert.deepEqual(v.room.reward,{coin:20,xp:30});assert.equal(v.coin,60)
 assert(v.map.filter(x=>['zhange-listen','tower-1'].includes(x.id)).every(x=>x.unlocked))
 assert.deepEqual(v.roster.map(x=>x.xp),[90,90,90])

 // A second viable plan makes a different protection and healing tradeoff. No second reward.
 const alternate=[
  [hit('p1','e2'),hit('p2','e2'),ward('p1')],
  [hit('p1','e3'),hit('p2','e3'),ward('p1')],
  [hit('p1','e3'),hit('p2','e3'),ward('p1')],
  [hit('p1','e1'),heal('p3'),ward('p1')],
  [hit('p1','e1'),heal('p1'),ward('p2')],
 ]
 v=await post('start',{stage:'story-boss'})
 for(let i=0;i<12&&!v.room.result;i++)v=await post('turn',{id:v.room.id,round:v.room.round,choices:alternate[i]??fixedAttack(v.room)})
 assert.equal(v.room.result,'win');assert.equal(v.room.round,8)
 assert.equal(v.room.reward,null);assert.equal(v.coin,60)
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
 console.log('PASS Windows Edge: warning/guard/healing, plain attacks lose ('+states+' states explored), two winning plans, retry and unchanged first-clear')
}finally{await browser.close();await app.close()}
