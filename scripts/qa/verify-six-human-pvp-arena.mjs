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
const expectedNames={'left-1':'白虎','left-2':'阳鱼','left-3':'玄武','right-1':'青龙','right-2':'朱雀','right-3':'阴鱼'}
async function assertNameplates(page){
 const frame=page.frameLocator('iframe')
 const labels=await frame.locator('#arena .pet').evaluateAll(items=>items.map(figure=>{
  const badge=figure.querySelector('.pvp-nameplate'), stack=badge.querySelector('.pvp-nameplate-stack')
  const name=stack.querySelector('b'), hp=stack.querySelector('progress'), bars=stack.querySelector('.vital-bars')??hp
  const rect=x=>{const b=x.getBoundingClientRect();return {l:b.left,r:b.right,t:b.top,b:b.bottom}}
  const nr=rect(name), br=rect(bars)
  return {id:figure.dataset.publicId,name:name.textContent,hp:hp.getAttribute('aria-label'),gap:br.t-nr.b,display:rect(badge),
   arena:rect(figure.closest('#arena')), hpGap:rect(hp).t-nr.b}
 }))
 assert.equal(labels.length,6)
 for(const item of labels){
  assert.equal(item.name,expectedNames[item.id])
  assert.equal(item.hp,item.name+' 生命')
  assert(item.gap>=-.1&&item.gap<=2,JSON.stringify(item))
  assert(item.hpGap<=6,JSON.stringify(item))
  assert(item.display.l>=item.arena.l-.3&&item.display.r<=item.arena.r+.3&&item.display.t>=item.arena.t-.3&&item.display.b<=item.arena.b+.3,JSON.stringify(item))
 }
 for(let i=0;i<labels.length;i++)for(let j=0;j<i;j++){
  const a=labels[i].display,b=labels[j].display
  assert(Math.min(a.r,b.r)-Math.max(a.l,b.l)<=.5||Math.min(a.b,b.b)-Math.max(a.t,b.t)<=.5,'nameplates overlap: '+JSON.stringify([labels[i],labels[j]]))
 }
}
const makeState=()=>{
 const state=fixture().state
 for(const p of state.pets){p.max=50;p.hp=p.id==='player0'?21:50;p.skills=['hit',['cleave','heal','ward'][Number(p.id.at(-1))]]}
 return state
}
try {
 const viewports=process.argv.includes('--compact')?[[320,520]]:
  process.argv.includes('--narrow')?[[390,844]]:[[1920,960],[1280,800],[390,844],[320,520]]
 for(const [width,height] of viewports){
  const folder=mkdtempSync(join(tmpdir(),'mojing-authority-arena-'))
  const file=join(folder,'fixture.sqlite')
  let service
  const contexts=[]
  try{
   service=await startHumanPvpArena({enabled:true,lookupAccount,accounts,filename:file,state:makeState(),turnMs:60000})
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
    await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{const options=document.getElementById('pvp-action-fallback');if(options)options.open=true}))
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(service.origin+'/pvp')
    await page.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()
    assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts')
    assert.equal(await page.frameLocator('iframe').locator('#arena .pet:visible img').count(),6)
    await assertNameplates(page)
    const arenaFrame=page.frameLocator('iframe')
    const allySide=arenaFrame.locator('#arena .side[data-pvp-relation=ally]')
    const enemySide=arenaFrame.locator('#arena .side[data-pvp-relation=enemy]')
    assert.equal(await allySide.getAttribute('aria-label'),side===0?'左侧我方':'右侧我方')
    assert.equal(await enemySide.getAttribute('aria-label'),side===0?'右侧对方':'左侧对方')
    assert.deepEqual(await allySide.locator('.pvp-nameplate').evaluateAll(ps=>ps.map(p=>getComputedStyle(p).borderTopColor)),Array(3).fill('rgb(103, 204, 138)'))
    assert.deepEqual(await enemySide.locator('.pvp-nameplate').evaluateAll(ps=>ps.map(p=>getComputedStyle(p).borderTopColor)),Array(3).fill('rgb(233, 135, 129)'))
    if(width>=1900){const frameBounds=await page.locator('iframe').boundingBox();assert.ok(frameBounds&&frameBounds.width>=width-70)}
    assert.ok(await page.frameLocator('iframe').locator('#step').isHidden())
    assert.ok(await page.frameLocator('iframe').locator('#timeline').isHidden())
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
    {const button=await page.getByRole('button',{name:'确认本轮'}).boundingBox();assert.ok(button&&button.x>=0&&button.y>=0&&button.x+button.width<=width&&button.y+button.height<=height)}
    const frame=page.frames().find(x=>x!==page.mainFrame())
    await frame.evaluate(()=>{
     window.__testFx=new Set()
     const check=()=>{
      const arena=document.getElementById('arena')
      const bar=arena.querySelector('.shield-bar[aria-valuenow="28"]')
      if(arena.querySelector('.shield-orb')&&bar){
       window.__testFx.add('shield28')
       const stack=bar.closest('.pvp-nameplate-stack'),name=stack?.querySelector('b')
       if(name&&bar.getBoundingClientRect().top-name.getBoundingClientRect().bottom<=2)window.__testFx.add('shieldNameplate')
      }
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
   const names={hit:'普攻',heal:'慢疗',ward:'急护',cleave:'横扫'}
   const actor=(page,index)=>page.getByRole('button',{name:'我方'+['甲','乙','丙'][index]+'灵宠卡',exact:true})
   const targets=page=>page.getByRole('group',{name:'选择技能目标',exact:true})
   const skill=(page,move)=>page.getByRole('group',{name:'技能按钮',exact:true}).getByRole('button',{name:names[move],exact:true})
   async function choose(page,skills,keyboard=false){
    const activate=control=>keyboard?control.press('Enter'):control.click()
    for(let i=0;i<3;i++){
     const pet=actor(page,i)
     if(await pet.isDisabled())continue
     await activate(pet)
     const move=skills[i]
     const revision=await page.evaluate(()=>view.own.revision)
     if(move==='cleave'){
      const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
      await activate(skill(page,move))
      assert.equal((await saved).status(),200)
     }else{
      await activate(skill(page,move))
      const options=targets(page).getByRole('button')
      await options.first().waitFor({timeout:2500}).catch(async error=>{console.log('Picker diagnostic',i,move,await page.evaluate(()=>({actionSlot,actionTarget,humanArenaOpen,busy,remaining:remaining(),turn:view.turn,locked:view.own.locked,open:el('pvp-action-fallback').open})));throw error})
      assert.ok(await options.count())
      for(const name of await options.allTextContents())assert.match(name,move==='hit'?/^对方/:/^我方/)
      const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
      if(keyboard){
       assert.ok(await options.first().evaluate(button=>document.activeElement===button))
       await page.keyboard.press('Enter')
      }else await options.first().click()
      assert.equal((await saved).status(),200)
     }
     await page.waitForFunction(previous=>!busy&&view.own.revision>previous,revision)
     if(keyboard){
      const label=await pet.getAttribute('aria-label')
      await page.waitForFunction(label=>document.activeElement?.getAttribute('aria-label')===label,label,{timeout:1800})
      if(i<2){
       await page.keyboard.press('Tab')
       assert.ok(await actor(page,i+1).evaluate(button=>document.activeElement===button))
      }
     }
    }
   }
   async function equalFrame(page,packet){
    const frame=page.frameLocator('iframe')
    await frame.locator('#arena[data-committed-seq="'+packet.seq+'"]').waitFor()
    await assertNameplates(page)
    assert.equal(await frame.locator('#arena').getAttribute('data-scene'),packet.scene)
    const got=await frame.locator('#arena .pet').evaluateAll(items=>items.map(p=>[p.dataset.publicId,Number(p.dataset.hp),Number(p.dataset.shield),p.querySelector('img')?.src]).sort())
    assert.deepEqual(got.map(x=>x.slice(0,3)),packet.pets.map(p=>[p.id,p.hp,p.shield]).sort())
    return got
   }
   const [left,right]=pages
   for(const [idx,page] of pages.entries()){
    const frame=page.frameLocator('iframe'), own=idx?'right':'left'
    const standee=id=>frame.locator('[data-public-id="'+id+'"] .standee')
    await standee(own+'-3').click()
    const ward=frame.locator('#arena-picker [data-skill=ward]')
    await ward.waitFor()
    assert.equal(await ward.locator('svg.mojing-skill-icon').count(),1)
    await ward.click()
    const ink=frame.locator('#arena .arena-pick-ready')
    await frame.locator('[data-public-id="'+own+'-1"].arena-pick-ready').waitFor()
    assert.equal(await ink.count(),3)
    const saving=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
    await standee(own+'-1').click()
    assert.equal((await saving).status(),200)
    await frame.locator('[data-public-id="'+own+'-1"].arena-pick-locked').waitFor()
    await standee(own+'-3').click()
    await frame.locator('#arena-picker').getByRole('button',{name:'清除此宠行动',exact:true}).click()
    await page.waitForFunction(()=>!busy&&view.own.actions.length===0)
    await frame.locator('#arena-picker').getByRole('button',{name:'取消',exact:true}).click()
    await frame.locator('#arena-picker').waitFor({state:'hidden'})
    await page.waitForFunction(()=>!humanArenaOpen&&actionTarget===null)
   }
   await actor(left,0).press('Enter')
   assert.match(await skill(left,'cleave').innerText(),/群攻 13/)
   assert.match(await skill(left,'cleave').getAttribute('title'),/每名存活敌方/)
   await actor(left,1).press('Enter')
   assert.match(await skill(left,'heal').innerText(),/单体治疗 34/)
   assert.match(await skill(left,'heal').getAttribute('aria-description'),/目标先倒则落空，不复活/)
   await actor(left,2).press('Enter')
   assert.match(await skill(left,'ward').innerText(),/单体护盾 \+28/)
   assert.match(await skill(left,'ward').getAttribute('title'),/优先吸收伤害/)
   assert.deepEqual((await request(0,'/pvp/snapshot')).own.actions,[])
   await choose(left,['hit','heal','ward'],true)
   await choose(right,['hit','hit','ward'],true)
   assert.match(await left.locator('#energy').innerText(),/共享灵力 100\/100 · 已用 40 · 还可用 60/)
   const savedOrder=page=>page.getByRole('list',{name:'已保存的我方预计动作'})
   const order=page=>savedOrder(page).getByRole('listitem').allTextContents()
   const saveSkill=async(page,index,move)=>{
    await actor(page,index).click()
    const rev=await page.evaluate(()=>view.own.revision)
    await skill(page,move).click()
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
    await targets(page).getByRole('button').first().click()
    assert.equal((await response).status(),200)
    await page.waitForFunction(x=>!busy&&view.own.revision>x,rev)
   }
   assert.deepEqual(await order(left),['我方丙 · 急护 · 113','我方甲 · 普攻 · 60','我方乙 · 慢疗 · 33'])
   assert.doesNotMatch(await savedOrder(right).innerText(),/慢疗/)
   await actor(left,2).click()
   await skill(left,'hit').click()
   await left.getByText(/未保存：我方丙 · 普攻 · 58/).waitFor()
   assert.deepEqual(await order(left),['我方丙 · 急护 · 113','我方甲 · 普攻 · 60','我方乙 · 慢疗 · 33'])
   await left.getByRole('button',{name:'取消选目标',exact:true}).click()
   await saveSkill(left,2,'hit')
   assert.deepEqual(await order(left),['我方甲 · 普攻 · 60','我方丙 · 普攻 · 58','我方乙 · 慢疗 · 33'])
   await saveSkill(left,1,'hit')
   assert.deepEqual(await order(left),['我方甲 · 普攻 · 60','我方乙 · 普攻 · 59','我方丙 · 普攻 · 58'])
   await saveSkill(left,1,'heal')
   await saveSkill(left,2,'ward')
   assert.deepEqual(await order(left),['我方丙 · 急护 · 113','我方甲 · 普攻 · 60','我方乙 · 慢疗 · 33'])
   if(width<900){const ready=await left.getByRole('button',{name:'确认本轮'}).boundingBox();assert.ok(ready&&ready.y+ready.height<=height)}
   const rootDraft=await request(0,'/pvp/snapshot')
   await actor(left,0).click()
   await skill(left,'hit').click()
   assert.ok(await left.getByRole('button',{name:'确认本轮'}).isDisabled())
   assert.match(await left.locator('#controls').innerText(),/原行动仍有效/)
   assert.deepEqual((await request(0,'/pvp/snapshot')).own.actions,rootDraft.own.actions)
   for(const [text,expect] of [['对方乙','enemy1'],['对方甲','enemy0']]){
    if(text==='对方甲')await skill(left,'hit').click()
    const revision=await left.evaluate(()=>view.own.revision)
    const edit=left.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/draft')
    await targets(left).getByRole('button',{name:text,exact:true}).click()
    assert.equal((await edit).status(),200)
    await left.waitForFunction(previous=>!busy&&view.own.revision>previous,revision)
    assert.equal((await request(0,'/pvp/snapshot')).own.actions.find(a=>a.actor==='player0').target,expect)
   }
   const confirmedRequest=left.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm',{timeout:6000});
   await left.getByRole('button',{name:'确认本轮'}).press('Enter');
   const confirmedResponse=await confirmedRequest;assert.equal(confirmedResponse.status(),200);
   await right.getByText('我方未确认 · 对方已确认',{exact:true}).waitFor()
   assert.ok(await skill(left,'hit').isDisabled())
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
   assert.equal(frameA.scene,frameB.scene)
   assert.match(frameA.scene,/^(kunlun-court|zhange-stonefield|guanshan-terrace)$/)
   assert.ok(frameA.last.events.some(e=>e.kind==='shield'&&e.amount===28))
   assert.ok(frameA.last.events.some(e=>e.kind==='heal'&&e.amount>0))
   assert.ok(frameA.last.events.some(e=>e.kind==='damage'&&e.absorbed>0))
   assert.deepEqual(await equalFrame(left,frameA),await equalFrame(right,frameB))
   for(const page of pages){
    const frame=page.frames().find(x=>x!==page.mainFrame())
    assert.deepEqual((await frame.evaluate(()=>[...window.__testFx])).sort(),['heal','impact','shield28','shieldNameplate'])
    assert.ok(await frame.evaluate(()=>window.__legacyOscillators>0))
   }
   assert.deepEqual(await order(left),[])
   assert.deepEqual(await order(right),[])
   // Reconnection receives the snapshot without refiring effects from an earlier round.
   await right.reload()
   await equalFrame(right,frameB)
   assert.equal(await right.frameLocator('iframe').locator('.strike-mark,.heal-glow,.shield-orb').count(),0)

   let seenDead=false,terminal
   for(let round=2;round<=12;round++){
    for(const page of pages){await page.getByText('第 '+round+' 回合',{exact:true}).waitFor();const team=page.getByRole('group',{name:'我方灵宠卡'});assert.equal(await team.getByRole('button').count(),3);for(const card of await team.getByRole('button').all()){if((await card.innerText()).includes('已倒下')){assert.ok(await card.isDisabled());seenDead=true}}await choose(page,['hit','hit','hit'])}
   const confirmedRequest=left.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm',{timeout:6000});
   await left.getByRole('button',{name:'确认本轮'}).press('Enter');
   const confirmedResponse=await confirmedRequest;assert.equal(confirmedResponse.status(),200);
    await right.getByText('我方未确认 · 对方已确认',{exact:true}).waitFor()
    await right.getByRole('button',{name:'确认本轮'}).click()
    await Promise.all(pages.map(p=>p.getByText(new RegExp('第 '+round+' 回合 · 双方确认 · 已结算一次')).waitFor()))
    const [a,b]=await Promise.all([request(0,'/pvp/arena-state'),request(1,'/pvp/arena-state')])
    await Promise.all([equalFrame(left,a),equalFrame(right,b)])
    if(a.outcome){assert.equal(a.outcome,b.outcome);terminal=a;break}
   }
   assert.ok(terminal)
   assert.ok(await left.getByRole('region',{name:'本方预计出手顺序'}).isHidden())
   assert.ok(seenDead,'tested at least one disabled dead actor card')
   for(const [index,page] of pages.entries()){
    const expected=terminal.outcome==='draw'?'平局':terminal.outcome===(index?'enemy':'player')?'我方获胜':'对方获胜'
    assert.match(await page.frameLocator('iframe').locator('#round').innerText(),new RegExp(expected))
   }
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
   assert.equal(hex(readFileSync(v8)),approved)
   const raw=await request(0,'/pvp/snapshot')
   assert.deepEqual(projectHumanArenaFrame({...raw,own:{actions:['private']},tie:{seed:'secret'}}),await request(0,'/pvp/arena-state'))
   console.log(width+'x'+height+' authority arena: 6 original named portraits and tight, nonoverlapping HP labels, both real sides clicked, gold shield/bar/heal/impact observed on both screens, identical authoritative HP/shields, audio unlocked, reload no stale fx, same terminal seq '+terminal.seq+'.')
  }finally{
   await Promise.all(contexts.map(c=>c.close()))
   await service?.close()
   for(const p of [file,file+'-wal',file+'-shm',file+'-journal'])if(existsSync(p))unlinkSync(p)
   rmdirSync(folder)
  }
 }
}finally{await browser.close()}
