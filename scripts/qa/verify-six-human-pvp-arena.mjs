import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, existsSync, unlinkSync, rmdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixture } from './six-replay-fixture.mjs'
import { startHumanPvpArena, projectHumanArenaFrame } from './six-human-pvp-arena.mjs'

assert.equal(process.platform,'win32')
const hex=v=>createHash('sha256').update(v).digest('hex')
const v8=new URL('../../docs/previews/mojing-six-tactics-v8.html',import.meta.url)
const approved=hex(readFileSync(v8))
process.env.NODE_ENV='production'
await assert.rejects(()=>startHumanPvpArena({enabled:true,lookupAccount:()=>null}),/disabled/)
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const browser=await chromium.launch({channel:'msedge'})
const accounts=['qa-arena-a','qa-arena-b']
const cookies=['qa_arena=fake-left','qa_arena=fake-right']
const lookupAccount=raw=>accounts[cookies.indexOf(raw)]??null
const makeState=()=>{
 const state=fixture().state
 for(const p of state.pets){p.max=50;p.hp=p.id==='player0'?21:50;p.skills=['hit',['cleave','heal','ward'][Number(p.id.at(-1))]]}
 return state
}
try {
 for(const [width,height] of (process.argv.includes("--narrow")?[[390,844]]:[[1280,800],[390,844]])){
  const folder=mkdtempSync(join(tmpdir(),'mojing-authority-arena-'))
  const file=join(folder,'fixture.sqlite')
  let service
  const contexts=[]
  try{
   service=await startHumanPvpArena({enabled:true,lookupAccount,accounts,filename:file,state:makeState()})
   const request=async(side,route)=>{
    const res=await fetch(service.origin+route,{headers:{Cookie:cookies[side]}})
    assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store')
    return res.json()
   }
   assert.equal((await fetch(service.origin+'/pvp/arena-state')).status,401)
   const pages=[],errors=[],outside=[]
   for(let side=0;side<2;side++){
    const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    contexts.push(context)
    await context.addCookies([{name:'qa_arena',value:cookies[side].split('=')[1],url:service.origin,httpOnly:true,sameSite:'Strict'}])
    await context.route('**/*',route=>{
     const url=route.request().url()
     if(url.startsWith(service.origin+'/')||url.startsWith('data:'))return route.continue()
     outside.push(url);return route.abort()
    })
    const page=await context.newPage();pages.push(page)
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(service.origin+'/pvp')
    await page.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()
    assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts')
    assert.equal(await page.frameLocator('iframe').locator('#arena .pet:visible img').count(),6)
    assert.ok(await page.frameLocator('iframe').locator('#step').isHidden())
    assert.ok(await page.frameLocator('iframe').locator('#timeline').isHidden())
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
    if(width<900){const button=await page.getByRole('button',{name:'确认本轮'}).boundingBox();assert.ok(button&&button.y+button.height<=height)}
    const frame=page.frames().find(x=>x!==page.mainFrame())
    await frame.evaluate(()=>{
     window.__testFx=new Set()
     const check=()=>{
      const arena=document.getElementById('arena')
      if(arena.querySelector('.shield-orb')&&arena.querySelector('.shield-bar[aria-valuenow="28"]'))window.__testFx.add('shield28')
      if(arena.querySelector('.heal-glow'))window.__testFx.add('heal')
      if(arena.querySelector('.strike-mark'))window.__testFx.add('impact')
     }
     new MutationObserver(check).observe(document.getElementById('arena'),{childList:true,subtree:true,attributes:true})
    })
    const speaker=page.frameLocator('iframe').getByRole('button',{name:'开启或关闭原版战斗音效'})
    await speaker.focus()
    await speaker.press('Enter')
    const activated=await frame.evaluate(()=>({muted,audio:audioCtx?.state,button:byId('sound').textContent}))
    assert.equal(activated.muted,false,JSON.stringify(activated))
    await frame.waitForFunction(()=>!muted&&audioCtx?.state==='running',{timeout:4000})
    await frame.evaluate(()=>{
     window.__legacyOscillators=0
     const original=audioCtx.createOscillator.bind(audioCtx)
     audioCtx.createOscillator=()=>{window.__legacyOscillators++;return original()}
    })
   }
   assert.match(await pages[0].frameLocator('iframe').locator('#authoritative-side').innerText(),/左侧我方/)
   assert.match(await pages[1].frameLocator('iframe').locator('#authoritative-side').innerText(),/右侧我方/)
   async function choose(page,skillOrder){
    for(let index=0;index<3;index++){
     const skill=page.getByLabel('我方'+['甲','乙','丙'][index]+'技能')
     if(!await skill.count())continue
     const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
     await skill.selectOption(skillOrder[index])
     assert.equal((await saved).status(),200)
     await page.waitForFunction(()=>!document.querySelector('select').disabled)
    }
   }
   async function equalFrame(page,packet){
    const frame=page.frameLocator('iframe')
    await frame.locator('#arena[data-committed-seq="'+packet.seq+'"]').waitFor()
    const got=await frame.locator('#arena .pet').evaluateAll(items=>items.map(p=>[p.dataset.publicId,Number(p.dataset.hp),Number(p.dataset.shield),p.querySelector('img')?.src]).sort())
    assert.deepEqual(got.map(x=>x.slice(0,3)),packet.pets.map(p=>[p.id,p.hp,p.shield]).sort())
    return got
   }
   const [left,right]=pages
   await choose(left,['hit','heal','ward'])
   await choose(right,['hit','hit','ward'])
   const confirmedRequest=left.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm',{timeout:6000});
   await left.getByRole('button',{name:'确认本轮'}).click();
   const confirmedResponse=await confirmedRequest;assert.equal(confirmedResponse.status(),200);
   await right.getByText('我方未确认 · 对方已确认',{exact:true}).waitFor()
   const hold=await request(1,'/pvp/arena-state')
   assert.equal(hold.seq,0);assert.equal(hold.last,null)
   assert.deepEqual(hold.pets.map(p=>p.id),['left-1','left-2','left-3','right-1','right-2','right-3'])
   assert.ok(!JSON.stringify(hold).match(/player[0-2]|enemy[0-2]/))
   assert.ok(!JSON.stringify(hold).match(/"own"|"plan"|"options"|"deadline"|"seed"|"battleId"/))
   assert.ok(!JSON.stringify(await request(1,'/pvp/snapshot')).includes('"move":"heal"'))
   await right.getByRole('button',{name:'确认本轮'}).click()
   await Promise.all(pages.map(p=>p.getByText(/第 1 回合 · 双方确认 · 已结算一次/).waitFor()))
   const [frameA,frameB]=await Promise.all([request(0,'/pvp/arena-state'),request(1,'/pvp/arena-state')])
   assert.deepEqual(frameA.last,frameB.last)
   assert.ok(frameA.last.events.some(e=>e.kind==='shield'&&e.amount===28))
   assert.ok(frameA.last.events.some(e=>e.kind==='heal'&&e.amount>0))
   assert.ok(frameA.last.events.some(e=>e.kind==='damage'&&e.absorbed>0))
   assert.deepEqual(await equalFrame(left,frameA),await equalFrame(right,frameB))
   for(const page of pages){
    const frame=page.frames().find(x=>x!==page.mainFrame())
    assert.deepEqual((await frame.evaluate(()=>[...window.__testFx])).sort(),['heal','impact','shield28'])
    assert.ok(await frame.evaluate(()=>window.__legacyOscillators>0))
   }
   // Reconnection receives the snapshot without refiring effects from an earlier round.
   await right.reload()
   await equalFrame(right,frameB)
   assert.equal(await right.frameLocator('iframe').locator('.strike-mark,.heal-glow,.shield-orb').count(),0)

   let terminal
   for(let round=2;round<=12;round++){
    for(const page of pages){await page.getByText('第 '+round+' 回合',{exact:true}).waitFor();await choose(page,['hit','hit','hit'])}
   const confirmedRequest=left.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm',{timeout:6000});
   await left.getByRole('button',{name:'确认本轮'}).click();
   const confirmedResponse=await confirmedRequest;assert.equal(confirmedResponse.status(),200);
    await right.getByText('我方未确认 · 对方已确认',{exact:true}).waitFor()
    await right.getByRole('button',{name:'确认本轮'}).click()
    await Promise.all(pages.map(p=>p.getByText(new RegExp('第 '+round+' 回合 · 双方确认 · 已结算一次')).waitFor()))
    const [a,b]=await Promise.all([request(0,'/pvp/arena-state'),request(1,'/pvp/arena-state')])
    await Promise.all([equalFrame(left,a),equalFrame(right,b)])
    if(a.outcome){assert.equal(a.outcome,b.outcome);terminal=a;break}
   }
   assert.ok(terminal)
   for(const [index,page] of pages.entries()){
    const expected=terminal.outcome==='draw'?'平局':terminal.outcome===(index?'enemy':'player')?'我方获胜':'对方获胜'
    assert.match(await page.frameLocator('iframe').locator('#round').innerText(),new RegExp(expected))
   }
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
   assert.equal(hex(readFileSync(v8)),approved)
   const raw=await request(0,'/pvp/snapshot')
   assert.deepEqual(projectHumanArenaFrame({...raw,own:{actions:['private']},tie:{seed:'secret'}}),await request(0,'/pvp/arena-state'))
   console.log(width+'x'+height+' authority arena: 6 original portraits, both real sides clicked, gold shield/bar/heal/impact observed on both screens, identical authoritative HP/shields, audio unlocked, reload no stale fx, same terminal seq '+terminal.seq+'.')
  }finally{
   await Promise.all(contexts.map(c=>c.close()))
   await service?.close()
   for(const p of [file,file+'-wal',file+'-shm',file+'-journal'])if(existsSync(p))unlinkSync(p)
   rmdirSync(folder)
  }
 }
}finally{await browser.close()}
