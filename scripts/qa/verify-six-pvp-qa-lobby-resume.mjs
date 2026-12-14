import assert from 'node:assert/strict'
import { createRequire,syncBuiltinESMExports } from 'node:module'
import crypto from 'node:crypto'
import { chooseHumanPvpMap,HUMAN_PVP_MAP_V3,HUMAN_PVP_FRIENDLY_SEASON } from './six-human-pvp-map.mjs'
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startPvpQaLobby } from './six-pvp-qa-lobby.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const singleMap=process.argv.includes('--single-map')
const expectScene=process.argv.includes('--cloister')?'guanshan-mid-cloister':process.argv.includes('--wind-pass')?'kunlun-seal-wind-pass':null
const originalRandomUUID=crypto.randomUUID
const pickFixed=season=>Array.from({length:64},(_,i)=>'0be1d202-7fae-46c0-b829-'+i.toString(16).padStart(12,'0'))
 .find(battleId=>chooseHumanPvpMap({battleId,season,mapVersion:HUMAN_PVP_MAP_V3}).id===expectScene)
async function verifyMap(pages,scene=expectScene){
 await Promise.all(pages.map(async p=>{
  const frame=p.frameLocator('iframe')
  await frame.locator('#arena[data-scene="'+scene+'"]').waitFor()
  const dimensions=await frame.locator('#arena .arena-bg').evaluate(async node=>{
   const url=/url\("?(data:image\/webp;base64,[a-z0-9+/=]+)"?\)/i.exec(getComputedStyle(node).backgroundImage)?.[1]
   if(!url)return null
   const image=new Image();image.src=url;await image.decode()
   return [image.naturalWidth,image.naturalHeight]
  })
  assert.deepEqual(dimensions,[1672,941])
 }))
}
const browser=await chromium.launch({channel:'msedge'})
const accounts=['qa-resume-left','qa-resume-right','qa-resume-idle']
const ownTeam=account=>[0,1,2].map(i=>account+'-pet-'+i)
const lookup=(account,team)=>accounts.includes(account)&&team.length===3&&team.every(id=>ownTeam(account).includes(id))?{
 season:'QA-resume-season',ruleVersion:'qa-profile-v1',band:'SILVER',rank:1100,
 pets:team.map((id,i)=>({id,template:'qa-template-'+i,profileVersion:'v1',hp:37,speed:60-i,skills:['hit',['cleave','heal','ward'][i]]})),
}:null
const friendCode=['QA-RESUME-CODE-1','QA-RESUME-CODE-2']
const lookupTarget=(actor,code)=>actor===accounts[0]&&code===friendCode[1]?accounts[1]:null

try{
 for(const mode of ['ranked','friendly']){
  const fixed=expectScene&&pickFixed(mode==='ranked'?'QA-resume-season':HUMAN_PVP_FRIENDLY_SEASON)
  if(expectScene)assert(fixed)
  const directory=mkdtempSync(join(tmpdir(),'mojing-resume-pvp-'))
  const contexts=new Set(), outside=[],errors=[], labels=['left','right','idle']
  const credentials=labels.map(label=>'qa_resume='+mode+'-'+label)
  const sessions=new Map(credentials.map((value,index)=>[value,accounts[index]]))
  let service
  const boot=()=>startPvpQaLobby({enabled:true,accounts,lookupAccount:cookie=>sessions.get(cookie),
   ownTeam,lookup,lookupTarget,directory,singleMap})
  async function request(cookie,path,body,redirect='manual'){
   const r=await fetch(service.origin+path,{method:body===undefined?'GET':'POST',redirect,
    headers:{Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})})
   const payload=r.headers.get('content-type')?.includes('application/json')?await r.json():null
   return {status:r.status,location:r.headers.get('location'),payload}
  }
  async function pageFor(side,cookie,path){
   const ctx=await browser.newContext({viewport:side?{width:390,height:844}:{width:1280,height:800},reducedMotion:'reduce',serviceWorkers:'block'})
   contexts.add(ctx)
   await ctx.addCookies([{name:'qa_resume',value:cookie.split('=')[1],url:service.origin,httpOnly:true,sameSite:'Strict'}])
   const origin=service.origin
   await ctx.route('**/*',route=>{
    if(route.request().url().startsWith(origin+'/')||route.request().url().startsWith('data:'))return route.continue()
    outside.push(route.request().url());return route.abort()
   })
   const page=await ctx.newPage()
   await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{const options=document.getElementById('pvp-action-fallback');if(options)options.open=true}))
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(origin+path)
   return page
  }
  const enter=(page,type)=>page.getByRole('button',{name:type==='ranked'?'进入排位匹配':'进入友谊邀战',exact:true}).click()
  async function boardBytes(cookie,scene=expectScene){
   const r=await fetch(service.origin+'/pvp/arena',{headers:{Cookie:cookie}})
   assert.equal(r.status,200)
   assert.match(r.headers.get('content-security-policy'),/img-src data:; connect-src 'none'/)
   const body=await r.text()
   const scenes=[...body.matchAll(/\.arena\[data-scene="([a-z-]+)"\] \.arena-bg\{background-image:linear-gradient/g)].map(x=>x[1])
   if(singleMap&&scene)assert.deepEqual(scenes,[scene])
   else assert.equal(scenes.length,5)
   for(const account of accounts)assert(!body.includes(account))
   return Buffer.byteLength(body)
  }
  async function snapshot(cookie){
   const s=await request(cookie,'/pvp/snapshot')
   assert.equal(s.status,200)
   return s.payload
  }
  async function draft(page,side,skill){
   const revise=await page.evaluate(()=>view.own.revision)
   const card=page.getByRole('button',{name:'我方甲灵宠卡',exact:true})
   await card.waitFor()
   assert.equal(await card.getAttribute('aria-pressed'),'true')
   await page.getByRole('group',{name:'技能按钮'}).getByRole('button',{name:skill,exact:true}).press('Enter')
   if(!side)await page.getByRole('group',{name:'选择技能目标'}).getByRole('button').first().press('Enter')
   await page.waitForFunction(count=>view.own.revision>count&&!busy,revise)
  }
  try{
   service=await boot()
   const first=await Promise.all(credentials.slice(0,2).map((c,i)=>pageFor(i,c,'/lobby')))
   const [a,b]=first
   await Promise.all(first.map(p=>enter(p,mode)))
   if(mode==='ranked'){
    await a.getByRole('button',{name:'开始真人匹配'}).click()
    await a.getByText(/正在等待同段真人/).waitFor()
    const waiting=await request(credentials[0],'/pvp/queue')
    if(singleMap)await boardBytes(credentials[0],null)
    await a.getByRole('link',{name:'返回游戏大厅'}).click()
    await a.getByRole('button',{name:'继续排队',exact:true}).click()
    await a.getByText(/正在等待同段真人/).waitFor()
    assert.equal((await request(credentials[0],'/pvp/queue')).payload.expiresAt,waiting.payload.expiresAt)
    if(expectScene){
     crypto.randomUUID=(...args)=>new Error().stack.includes('matchHuman')?fixed:originalRandomUUID(...args)
     syncBuiltinESMExports()
    }
    await b.getByRole('button',{name:'开始真人匹配'}).click()
   }else{
    await a.getByLabel('朋友私下分享的接收码').fill(friendCode[1])
    await a.getByRole('button',{name:'发送友谊邀请'}).click()
    if(expectScene){
     crypto.randomUUID=(...args)=>new Error().stack.includes('six-friendly-invites.mjs')?fixed:originalRandomUUID(...args)
     syncBuiltinESMExports()
    }
    await b.getByRole('button',{name:'接受邀请',exact:true}).click()
    await Promise.all(first.map(p=>p.getByRole('link',{name:'进入当前友谊赛'}).click()))
   }
   await Promise.all(first.map(p=>p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()))
   crypto.randomUUID=originalRandomUUID;syncBuiltinESMExports()
   if(singleMap){await Promise.all(first.map(p=>p.reload()));await Promise.all(first.map(p=>p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()))}
   if(expectScene)await verifyMap(first)
   const bytes=expectScene?await Promise.all(credentials.slice(0,2).map(c=>boardBytes(c))):[]
   for(let i=0;i<2;i++)await draft(first[i],i,i?'横扫':'普攻')
   const saved=await Promise.all(credentials.slice(0,2).map(snapshot))
   assert.equal(saved[0].battleId,saved[1].battleId)
   assert.equal(saved[0].deadline,saved[1].deadline)
   assert.ok(saved[0].deadline-Date.now()>15000)
   assert.deepEqual(saved.map(s=>s.own.actions.map(a=>a.move)),[['hit'],['cleave']])
   // Reload an already selected depth link: no new binding or change to the wall clock.
   await a.reload()
   await a.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()
   assert.equal((await snapshot(credentials[0])).deadline,saved[0].deadline)
   await Promise.all(first.map(p=>p.context().close()))
   contexts.clear()
   await service.close()
   service=null
   const oldCredential=credentials[0]
   sessions.delete(oldCredential)
   credentials[0]=oldCredential+'-reauthenticated'
   sessions.set(credentials[0],accounts[0])
   service=await boot() // choices are gone; actual admissions, round and drafts stay on disk.
   assert.equal((await request(oldCredential,'/pvp')).status,401)
   assert.equal((await request(oldCredential,'/lobby')).status,401)
   assert.equal((await request(oldCredential,'/lobby/resume',{})).status,401)
   assert.equal((await request(credentials[2],'/lobby/resume',{})).status,404)
   assert.equal((await request(credentials[0],'/lobby/resume',{battleId:saved[0].battleId})).status,400)
   assert.equal((await request(credentials[0],'/pvp/snapshot')).status,409)
   const redirect=await request(credentials[0],'/pvp')
   assert.equal(redirect.status,303);assert.equal(redirect.location,'/lobby')
   const again=await Promise.all(credentials.slice(0,2).map((c,i)=>pageFor(i,c,'/pvp')))
   for(const p of again){
    await p.waitForURL('**/lobby')
    await p.getByRole('button',{name:'继续对局',exact:true}).waitFor()
   }
   await again[0].getByRole('button',{name:mode==='ranked'?'进入友谊邀战':'进入排位匹配',exact:true}).click()
   await again[0].getByText(/未结束，不能切换/).waitFor()
   await Promise.all(again.map(p=>p.getByRole('button',{name:'继续对局',exact:true}).click()))
   await Promise.all(again.map(p=>p.waitForURL('**/pvp')))
   await Promise.all(again.map(p=>p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()))
   if(expectScene){
    assert.equal(saved[0].battleId,fixed)
    await verifyMap(again)
    assert.deepEqual(await Promise.all(credentials.slice(0,2).map(c=>boardBytes(c))),bytes)
    console.log('board '+mode+' '+(singleMap?'single':'fallback')+': '+bytes.join('/')+' response bytes')
    console.log('PASS Edge 1280/390 V3 '+mode+': '+expectScene+' WebP decoded, same in both windows after cold gateway restart')
   }
   const restored=await Promise.all(credentials.slice(0,2).map(snapshot))
   for(let i=0;i<2;i++){
    for(const key of ['battleId','deadline','turn','seq','state','own'])assert.deepEqual(restored[i][key],saved[i][key])
    assert.match(await again[i].getByRole('button',{name:'我方甲灵宠卡',exact:true}).innerText(),i?/已存：横扫/:/已存：普攻/)
    const publicFrame=await request(credentials[i],'/pvp/arena-state')
    assert.equal(publicFrame.payload.last,null)
    assert.doesNotMatch(JSON.stringify(publicFrame.payload),/"actions"|"own"|"seed"/)
   }
   if(singleMap&&mode==='ranked'&&process.argv.includes('--cross-room')){
    let pair=restored
    for(let turn=0;turn<12&&!pair[0].outcome;turn++){
     const votes=await Promise.all(pair.map(async(s,i)=>{
      const target=s.state.pets.find(p=>p.side!==s.side&&p.hp).id
      const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp).map(p=>({actor:p.id,move:'hit',target}))
      const d=await request(credentials[i],'/pvp/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions})
      assert.equal(d.status,200)
      return {battleId:s.battleId,turn:s.turn,revision:d.payload.revision,requestId:originalRandomUUID()}
     }))
     const settled=await Promise.all(votes.map((v,i)=>request(credentials[i],'/pvp/confirm',v)))
     assert(settled.every(v=>v.status===200))
     pair=await Promise.all(credentials.slice(0,2).map(snapshot))
    }
    assert(pair[0].outcome)
    const getFrame=p=>p.frames().find(f=>f!==p.mainFrame())
    await Promise.all(again.map(p=>getFrame(p).evaluate(()=>window.__oldMapDocument=true)))
    await Promise.all(again.map(p=>p.locator('#leave').click()))
    await Promise.all(again.map(p=>p.waitForURL('**/lobby')))
    await Promise.all(again.map(p=>enter(p,'ranked')))
    await Promise.all(credentials.slice(0,2).map(c=>boardBytes(c,null)))
    const newScene=expectScene==='guanshan-mid-cloister'?'kunlun-seal-wind-pass':'guanshan-mid-cloister'
    const newBattle=Array.from({length:64},(_,i)=>'0be1d203-7fae-46c0-b829-'+i.toString(16).padStart(12,'0'))
      .find(battleId=>chooseHumanPvpMap({battleId,season:'QA-resume-season',mapVersion:HUMAN_PVP_MAP_V3}).id===newScene)
    assert(newBattle)
    crypto.randomUUID=(...args)=>new Error().stack.includes('matchHuman')?newBattle:originalRandomUUID(...args)
    syncBuiltinESMExports()
    await Promise.all(again.map(p=>p.locator('#join').click()))
    await verifyMap(again,newScene)
    crypto.randomUUID=originalRandomUUID;syncBuiltinESMExports()
    for(const p of again)assert.equal(await getFrame(p).evaluate(()=>window.__oldMapDocument),undefined)
    const second=await Promise.all(credentials.slice(0,2).map(snapshot))
    assert(second.every(v=>v.battleId===newBattle&&v.turn===1&&v.seq===0&&v.own.actions.length===0))
    await Promise.all(again.map(p=>p.reload()))
    await verifyMap(again,newScene)
    await Promise.all(credentials.slice(0,2).map(c=>boardBytes(c,newScene)))
    console.log('PASS Edge same windows: terminal leave -> new map, waiting fallback -> visible round, new matched reload single map')
   }
   assert.deepEqual(outside,[]);assert.deepEqual(errors,[])
   console.log(mode+' 1280/390: actual lobby resume after gateway restart and token rotation; same authenticated room/deadline/private drafts; expired session and cross-mode switch rejected.')
  } finally{
   await Promise.all([...contexts].map(ctx=>ctx.close()))
   await service?.close()
   for(const name of ['ranked','friendly']){
    const sub=join(directory,name)
    for(const f of readdirSync(sub)){
     assert.match(f,/^(?:queue|invites|(?:room-)?[a-f0-9-]{36})\.sqlite(?:-(?:journal|wal|shm))?$/)
     unlinkSync(join(sub,f))
    }
    rmdirSync(sub)
   }
   rmdirSync(directory)
  }
 }
}finally{crypto.randomUUID=originalRandomUUID;syncBuiltinESMExports();await browser.close()}
