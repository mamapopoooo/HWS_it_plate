import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import http from 'node:http'
import { resolveSixRound as resolve } from '../../shared/six/round.mjs'
import { fixture } from './six-replay-fixture.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production','QA loadout is not a production feature')
const engine=fileURLToPath(new URL('./verify-pve-terminal-growth.mjs',import.meta.url))
const proof=JSON.parse(execFileSync(process.execPath,[engine,'--loadout-proof-json'],{encoding:'utf8'}))
assert.ok(proof.receipt.eventId.startsWith('qa-six-pve-terminal-v1:'))
assert.equal(proof.receipt.account,proof.support.account)
assert.ok(proof.receipt.participants.includes(proof.support.id))
assert.equal(proof.support.role,'support')
const proposal=JSON.parse(readFileSync(new URL('../../docs/mojing-six-starter-trial-qa.json',import.meta.url),'utf8'))
assert.equal(proposal.businessReadable,false)
const max=proposal.hpScenarios.find(x=>x.id==='survive-two-hits').hp
const initial=fixture().state
const spiritMax=initial.energy.player
for(const p of initial.pets){p.max=max;p.hp=max;p.skills=p.side==='player'?['hit']:['hit','ward']}
initial.pets.find(p=>p.id==='player0').hp=25
initial.energy={player:45,enemy:45}
const initialHp=initial.pets[0].hp
const locked='qa-unawarded-support'
const cookies=new Map([['qa_support=before',locked],['qa_support=after',proof.support.account]])
const slots=new Map([[locked,'heal'],[proof.support.account,'heal']])
const traits={hpMax:max,speed:initial.pets[1].speed,openingSpirit:initial.energy.player,spiritMax}
const unlocked=account=>account===proof.support.account
const loadout=account=>({slot:slots.get(account),basic:'hit',unlocked:unlocked(account),traits})
const options=['heal','ward']

function replay(account){
 const slot=slots.get(account)
 const turn=structuredClone(initial)
 turn.pets[1].skills=['hit',slot]
 const steps=[
  {actor:'player0',move:'hit',target:'enemy0'},
  {actor:'player1',move:slot,target:'player0'},
  {actor:'player2',move:'hit',target:'enemy0'},
  {actor:'enemy0',move:'hit',target:'player0'},
  {actor:'enemy1',move:'ward',target:'enemy1'},
  {actor:'enemy2',move:'ward',target:'enemy2'},
 ]
 const result=resolve(turn,steps)
 assert.equal(result.ok,true,result.code)
 const events=result.events.filter(event=>event.target==='player0')
 const absorbed=events.reduce((sum,e)=>sum+(e.absorbed??0),0)
 const healed=events.filter(e=>e.kind==='heal').reduce((sum,e)=>sum+e.amount,0)
 return {slot,initialHp,finalHp:result.state.pets[0].hp,shield:result.state.pets[0].shield,absorbed,healed,
  spent:initial.energy.player-result.state.energy.player,traits}
}

const ui=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>虚构支援宠 · 合成装配验收</title>
<style>
:root{font:16px/1.5 system-ui,"Microsoft YaHei",sans-serif;color:#f6f1df;background:#172d25}*{box-sizing:border-box}body{margin:0}
main{max-width:600px;margin:auto;padding:16px}h1{font-size:1.65rem}section{padding:13px;border:1px solid #7c9a8a;border-radius:10px;background:#294135}
button{min-height:44px;padding:5px 9px;font:inherit;border-radius:7px;border:1px solid #bad4c1;background:#d6e9c9;color:#183c26;margin:3px}
button:disabled{opacity:.6}button[aria-pressed=true]{outline:2px solid #ffc469}button:focus-visible{outline:3px solid #ffc469}p{margin:8px 0}
</style>
<main><h1>虚构支援宠 · 附加技能槽</h1><p>本机合成，不关联正式灵宠、不发奖励</p>
<section aria-label="装配选择"><p id="unlock"></p><p id="traits"></p><p id="slot"></p>
<button type="button" id="heal" disabled>装配单体治疗</button>
<button type="button" id="ward" disabled>装配急护</button>
<p id="help"></p></section><p id="notice" role="status"></p>
<button type="button" id="run" disabled>试同一回合</button><p id="result"></p></main>
<script>
'use strict'
let busy=false
const el=id=>document.getElementById(id), names={heal:'单体治疗',ward:'急护'}
function display(data){
 el('unlock').textContent=data.unlocked?'已解锁 · 来自已验证的合成首通':'未解锁 · 急护不可装配'
 el('traits').textContent='归一上限 HP '+data.traits.hpMax+' · 速度 '+data.traits.speed+' · 开局灵力 '+data.traits.openingSpirit+' / 上限 '+data.traits.spiritMax
 el('slot').textContent='普攻固定 · 附加槽仅有 '+names[data.slot]
 el('help').textContent=data.unlocked?'两招二选一，只换附加槽，不加面板。':'当前可用单体治疗；没有绑定的合成首通收据。'
 for(const name of ['heal','ward']){
  el(name).setAttribute('aria-pressed',String(name===data.slot))
  el(name).disabled=busy||(name==='ward'&&!data.unlocked)
 }
 el('run').disabled=busy
}
async function req(path,body){
 const res=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!res.ok)throw Error('未完成操作。')
 return res.json()
}
async function change(slot){
 if(busy)return
 busy=true
 try{const loaded=await req('/qa/equip',{move:slot});el('result').textContent='';busy=false;display(loaded)}
 catch(e){el('notice').textContent=e.message;busy=false}
}
for(const name of ['heal','ward'])el(name).addEventListener('click',()=>void change(name))
el('run').addEventListener('click',async()=>{
 if(busy)return
 busy=true
 try{
  const r=await req('/qa/run',{})
  el('result').textContent=names[r.slot]+'：队友生命 '+r.finalHp+' · 治疗 '+r.healed+' · 盾吸收 '+r.absorbed+' · 剩余盾 '+r.shield+' · 耗灵力 '+r.spent
 }catch(e){el('notice').textContent=e.message}finally{busy=false}
})
req('/qa/loadout').then(display).catch(e=>{el('notice').textContent=e.message})
</script>`
const server=http.createServer(async(req,res)=>{
 const send=(status,value)=>{
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'})
  res.end(JSON.stringify(value))
 }
 const account=cookies.get(req.headers.cookie)
 if(!account)return send(401,{code:'LOGIN_REQUIRED'})
 if(req.method==='GET'&&req.url==='/qa/support'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
   'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"})
  return res.end(ui)
 }
 if(req.method==='GET'&&req.url==='/qa/loadout')return send(200,loadout(account))
 if(req.method!=='POST'||!['/qa/equip','/qa/run'].includes(req.url))return send(404,{code:'ROUTE'})
 if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return send(403,{code:'ORIGIN'})
 let msg
 try{
  let raw=''
  for await(const chunk of req){raw+=chunk;if(raw.length>256)return send(413,{code:'SIZE'})}
  msg=JSON.parse(raw)
 }catch{return send(400,{code:'BODY'})}
 if(!msg||Array.isArray(msg)||typeof msg!=='object')return send(400,{code:'BODY'})
 if(req.url==='/qa/run')return Object.keys(msg).length?send(400,{code:'BODY'}):send(200,replay(account))
 if(Object.keys(msg).join()!=='move'||!options.includes(msg.move))return send(400,{code:'BODY'})
 if(msg.move==='ward'&&!unlocked(account))return send(403,{code:'NOT_UNLOCKED'})
 slots.set(account,msg.move)
 return send(200,loadout(account))
})
server.listen(0,'127.0.0.1');await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const require=process.env.MOJING_PLAYWRIGHT_ROOT ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const interactive=process.argv.includes('--open-edge')
let browser
try{
 browser=await chromium.launch({channel:'msedge',headless:!interactive,args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
 const outside=[],errors=[],opened=[]
 for(const [width,height,key] of [[1280,800,'before'],[390,844,'after']]){
  const cookie='qa_support='+key, context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'})
  await context.addCookies([{name:'qa_support',value:key,url:origin,httpOnly:true,sameSite:'Strict'}])
  await context.route('**/*',route=>{
   if(new URL(route.request().url()).origin===origin)return route.continue()
   outside.push(route.request().url());return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(origin+'/qa/support')
  if(interactive){opened.push(page);continue}
  const ward=page.getByRole('button',{name:'装配急护',exact:true})
  const heal=page.getByRole('button',{name:'装配单体治疗',exact:true})
  const run=page.getByRole('button',{name:'试同一回合',exact:true})
  await page.getByText(key==='before'?'未解锁 · 急护不可装配':'已解锁 · 来自已验证的合成首通',{exact:true}).waitFor()
  assert.equal(await ward.isDisabled(),key==='before')
  assert.equal(await heal.getAttribute('aria-pressed'),'true')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
  async function testRound(useWard){
   const reply=page.waitForResponse(r=>new URL(r.url()).pathname==='/qa/run')
   await run.click()
   const after=await(await reply).json()
   assert.deepEqual(after,{slot:useWard?'ward':'heal',initialHp,finalHp:useWard?25:max,shield:useWard?10:0,
    absorbed:useWard?18:0,healed:useWard?0:30,spent:resolve.moveRule(useWard?'ward':'heal').cost,traits})
   assert.match(await page.locator('#result').innerText(),useWard?/盾吸收 18/:/治疗 30/)
  }
  async function forged(body){
   return fetch(origin+'/qa/equip',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  }
  assert.equal((await forged({move:'ward',receipt:proof.receipt})).status,400)
  if(key==='before')assert.equal((await forged({move:'ward'})).status,403)
  await testRound(false)
  if(key==='after'){
   const stats=await page.locator('#traits').innerText()
   await ward.click()
   await page.getByText('普攻固定 · 附加槽仅有 急护',{exact:true}).waitFor()
   assert.equal(await heal.getAttribute('aria-pressed'),'false')
   assert.equal(await page.locator('#traits').innerText(),stats)
   await testRound(true)
   await heal.click()
   await page.getByText('普攻固定 · 附加槽仅有 单体治疗',{exact:true}).waitFor()
   assert.equal(await ward.getAttribute('aria-pressed'),'false')
   await testRound(false)
  }
  console.log(width+'x'+height+' '+key+': true synthetic receipt bound to one support slot, normalized traits unchanged, shared resolver verified.')
  await context.close()
 }
 if(interactive){
  console.log('两个 Windows Edge 合成装配窗口，宽屏未解锁，窄屏已解锁。关闭任一窗口或按 Ctrl+C 停止。')
  const signal=new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve)})
  await Promise.race([signal,...opened.map(page=>once(page,'close'))])
 }else{assert.deepEqual(outside,[]);assert.deepEqual(errors,[])}
}finally{
 await browser?.close()
 server.close();await once(server,'close')
}
