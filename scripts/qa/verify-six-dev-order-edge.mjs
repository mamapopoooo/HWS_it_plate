import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {loadSixDevPreview} from './six-dev-preview-shell.mjs'
import {createRequire} from 'node:module'
import {resolve as pathResolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {startPractice} from './six-dev-lock.mjs'
import {resolveSixRound} from '../../shared/six/round.mjs'

assert.equal(process.platform,'win32')
const {chromium}=createRequire(pathResolve(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
const html=loadSixDevPreview()
const adapter=fileURLToPath(new URL('./six-dev-practice-adapter.js',import.meta.url))
const tokens=new Map([390,1280].map(width=>[randomUUID(),String(width)]))
const server=await startPractice({enabled:true,accounts:[...tokens.values()],lookupAccount:h=>tokens.get(h.slice(7))})
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
 browser=await chromium.launch({channel:'msedge'})
 for(const [token,account] of tokens){
  const width=Number(account), height=width===390?844:850
  const context=await browser.newContext({viewport:{width,height},hasTouch:width===390,reducedMotion:'reduce',serviceWorkers:'block'})
  const page=await context.newPage()
  const errors=[],external=[],locks=[]
  let loseCommittedReply=false
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url()===origin+'/lock')locks.push(r.postDataJSON())})
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url())
   if(u.origin!==origin){external.push(u.origin);return r.abort()}
   if(u.pathname==='/qa-v8')return r.fulfill({contentType:'text/html;charset=utf-8',body:html})
   if(u.pathname==='/lock'&&loseCommittedReply){
    loseCommittedReply=false
    const committed=await r.fetch()
    assert.equal(committed.status(),200)
    return r.abort()
   }
   if(u.pathname==='/start'){
    // Preview only: default server player has no heal. Supply a synthetic display loadout
    // for the healing hint, then switch back to a genuinely legal move before HTTP lock.
    const response=await r.fetch()
    const json=await response.json()
    json.state.pets.find(p=>p.id==='player1').skills.push('heal')
    json.tie={seed:'FORBIDDEN_TEST_LABEL'}
    return r.fulfill({response,json})
   }
   return r.continue()
  })
  const oldTimeline=page.locator('#timeline')
  const checkNoOfflineOrder=async()=>{
   assert.ok(await oldTimeline.isHidden())
   assert.equal(await oldTimeline.getAttribute('aria-hidden'),'true')
   assert.equal(await oldTimeline.evaluate(node=>{
     node.tabIndex=0;node.focus()
     return document.activeElement===node
   }),false)
   assert.doesNotMatch(await page.locator('body').ariaSnapshot(),/list "行动顺序"/)
  }
  const attach=async()=>{
   await checkNoOfflineOrder() // parser-set before any adapter attach, not a later hiding race
   await page.addScriptTag({path:adapter})
   await page.evaluate(t=>attachPractice(t),token)
   await checkNoOfflineOrder()
  }
  await page.goto(origin+'/qa-v8')
  await attach()
  const own=page.locator('#dev-own-order')
  const list=own.locator('li')
  const clear=own.getByRole('button',{name:'清空我方动作'})
  const choose=async(id,move)=>{
   await page.locator('[data-tab="'+id+'"]').click()
   await page.locator('[data-tile="'+move+'"]').click()
  }
  assert.ok(await own.getByText('预计出手 · 只显示我方',{exact:true}).isVisible())
  assert.ok(await own.getByText('同速及对手行动可能改变结果。',{exact:true}).isVisible())
  assert.ok(await clear.isDisabled())
  await choose('p1','hit');await choose('p2','heal');await choose('p3','ward')
  await own.getByText('慢疗：目标先倒会落空。',{exact:true}).waitFor()
  const read=async()=>list.evaluateAll(nodes=>nodes.map(n=>[n.dataset.actor,n.dataset.move,Number(n.dataset.initiative)]))
  assert.deepEqual(await read(),[
   ['p3','ward',58+resolveSixRound.moveRule('ward').offset],
   ['p1','hit',60+resolveSixRound.moveRule('hit').offset],
   ['p2','heal',59+resolveSixRound.moveRule('heal').offset],
  ])
  assert.equal(await own.locator('[data-team="e"]').count(),0)
  assert.doesNotMatch(await own.innerText(),/FORBIDDEN_TEST_LABEL/)
  assert.ok(await page.locator('#timeline').isHidden())
  const widthFit=await own.evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}))
  assert.ok(widthFit.left>=0&&widthFit.right<=widthFit.client&&widthFit.scroll<=widthFit.client)
  await choose('p2','hit')
  assert.ok(await own.getByText('慢疗：目标先倒会落空。',{exact:true}).isHidden())
  assert.deepEqual((await read()).map(x=>x[1]),['ward','hit','hit'])
  await clear.click()
  await own.getByText('本轮尚未选择动作。',{exact:true}).waitFor()
  assert.equal(await list.count(),0)
  assert.ok(await clear.isDisabled())
  await choose('p1','hit');await choose('p2','hit');await choose('p3','ward')
  assert.equal(await list.count(),3)
  await page.locator('#rest').click()
  await page.waitForFunction(()=>Number(document.querySelector('#round').dataset.seq)>0)
  assert.equal(await list.count(),0)
  assert.ok(await clear.isDisabled())
  assert.deepEqual(locks.map(m=>Object.keys(m).sort()),[['actions','battleId','id','turn']])
  assert.equal(locks[0].actions.length,3)
  assert.ok(locks[0].actions.every(a=>a.actor.startsWith('player')&&['ward','hit'].includes(a.move)))
  const view=async()=> (await fetch(origin+'/snapshot',{headers:{Authorization:'Bearer '+token}})).json()
  const before=await view()
  assert.equal(before.outcome,null)
  for(const p of before.state.pets.filter(x=>x.side==='player'&&x.hp>0)){
   const id='p'+(1+Number(p.id.slice(-1)))
   await choose(id,'hit')
  }
  assert.ok(await list.count()>0)
  loseCommittedReply=true
  await page.locator('#rest').click()
  await page.getByText('连接中断，已清空预览。请刷新后继续。',{exact:true}).waitFor()
  assert.equal(await list.count(),0)
  assert.ok(await page.locator('#rest').isDisabled())
  await checkNoOfflineOrder()
  const after=await view()
  assert.ok(after.seq>before.seq)
  await page.reload()
  await attach()
  assert.equal(await list.count(),0)
  assert.equal(await page.locator('#round').getAttribute('data-seq'),String(after.seq))
  assert.equal(locks.length,2)
  assert.ok(locks[1].actions.every(a=>a.actor.startsWith('player')&&a.move==='hit'))
  assert.deepEqual(errors,[]);assert.deepEqual(external,[])
  console.log(width+' px: sorted own-only preview, heal hint, switch, clear, POST round/reset, lost reply and reload; prepaint/ARIA guard; zero external')
  await context.close()
 }
}finally{await browser?.close();await new Promise(done=>server.close(done))}
