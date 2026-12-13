import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const engine = fileURLToPath(new URL('./verify-pve-terminal-growth.mjs', import.meta.url))
const samples = JSON.parse(execFileSync(process.execPath,[engine,'--view-json'],{encoding:'utf8'}))
assert.deepEqual(samples.first.map(p=>p.xp),[30,30,30,0])
assert.deepEqual(samples.replay.map(p=>p.xp),[0,0,0,0])
assert.deepEqual(samples.loss.map(p=>p.xp),[0,0,0,0])
assert.ok(Object.values(samples).every(rows=>rows.length===4&&rows.every((row,i)=>row.participated===(i<3))))

function render(data){
 const json=JSON.stringify(data).replaceAll('<','\\u003c')
 return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>训练首通与进阶 · 离线验收</title>
 <style>
 :root{font:16px/1.55 system-ui,"Microsoft YaHei",sans-serif;color:#e8ecde;background:#152922}
 *{box-sizing:border-box}body{margin:0}main{max-width:840px;margin:auto;padding:clamp(14px,4vw,34px)}
 h1,h2,p{margin:0 0 .55rem}h1{font-size:clamp(1.4rem,7vw,2.1rem)}
 .badge{color:#f4d18e;font-weight:700}.panel{border:1px solid #557162;background:#20382e;padding:16px;border-radius:12px;margin:12px 0}
 .switches{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
 button{font:inherit;color:#e8ecde;min-height:44px;padding:6px 10px;background:#2e453a;border:1px solid #9ab3a4;border-radius:7px;cursor:pointer}
 button[aria-pressed=true]{background:#cfeacb;color:#162e23;font-weight:700}button:focus-visible{outline:3px solid #f4d18e;outline-offset:2px}
 ul{padding:0;margin:0;list-style:none}li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 14px;padding:8px 0;border-top:1px solid #557162}
 li span:last-child{text-align:right;font-weight:700}dl{margin:0}dt{font-weight:700;color:#f4d18e;margin-top:8px}dd{margin:0}
 @media(max-width:400px){.panel{padding:12px}button{font-size:.9rem}}
 </style>
 <main><h1>训练首通与灵宠进阶</h1><p class="badge">离线合成验收 · 不连账号、不发奖励</p>
 <p>正式旧版练习暂不计战绩或奖励；「我的灵宠」也不会把样例经验计到账上。</p>
 <section class="panel" aria-labelledby="result-title">
  <h2 id="result-title">训练结果样例</h2>
  <div class="switches" role="group" aria-label="选择合成结果">
   <button type="button" data-mode="first" aria-pressed="true">首次胜利</button>
   <button type="button" data-mode="replay" aria-pressed="false">重放同一结果</button>
   <button type="button" data-mode="loss" aria-pressed="false">训练失败</button>
  </div>
  <p id="result" role="status"></p><ul id="party" aria-label="参与灵宠及本次新增战斗经验"></ul>
 </section>
 <section class="panel" aria-labelledby="terms-title">
  <h2 id="terms-title">三种进度分别做什么？</h2>
  <dl>
   <dt>战斗经验</dt><dd>训练按实际参战灵宠记录，后备不加；首通奖励按账号和试炼计算，重放不会再加。本页仅演示首通。</dd>
   <dt>旧积分觉醒</dt><dd>属于旧版功能，消耗旧积分与同品阶碎片，改变旧版觉醒和形态；不使用战斗经验、学币或 Rank 分。</dd>
   <dt>Rank 分</dt><dd>用于标准斗法匹配，不是可花余额，不增加标准对战中的生命、伤害或速度。</dd>
  </dl>
  <p id="advancement"><strong>进阶提案：</strong>进阶解锁新的技能选择，让你换打法；标准 PvP 用归一模板，不靠进阶数值压制别人。技能与解锁条件待审，尚未开放。</p>
 </section></main>
 <script>
 const samples=${json}
 const descriptions={first:'本次合成首通：三只实际参战灵宠增加战斗经验，后备不增加。',replay:'这是同一场训练结果，已记录过。本次不再增加战斗经验。',loss:'本次未获训练首通，未新增首通战斗经验。'}
 const buttons=[...document.querySelectorAll('[data-mode]')]
 const result=document.getElementById('result'), party=document.getElementById('party')
 function show(mode){
  for(const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.mode===mode))
  result.textContent=descriptions[mode]
  const rows=samples[mode].map((row,index)=>{
   const li=document.createElement('li'), label=document.createElement('span'), points=document.createElement('span')
   label.textContent=row.participated?'参战灵宠 '+['A','B','C'][index]:'后备灵宠 D（未参战）'
   points.textContent=(row.xp?'+'+row.xp:'0')+' 战斗经验'
   li.append(label,points);return li
  })
  party.replaceChildren(...rows)
 }
 for(const button of buttons)button.addEventListener('click',()=>show(button.dataset.mode))
 show('first')
 </script></html>`
}

const html=render(samples)
if (!process.argv.includes('--edge')) {
 process.stdout.write(html)
} else {
 const require=process.env.MOJING_PLAYWRIGHT_ROOT
   ? createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')) : createRequire(import.meta.url)
 const {chromium}=require('playwright-core')
 const browser=await chromium.launch({channel:'msedge'})
 try {
  for(const [width,height] of [[1280,800],[390,844],[320,520]]){
   const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'})
   const network=[],errors=[]
   await ctx.route('**/*',route=>{network.push(route.request().url());return route.abort()})
   const page=await ctx.newPage()
   page.on('pageerror',err=>errors.push(err.message))
   await page.setContent(html)
   const party=page.getByRole('list',{name:'参与灵宠及本次新增战斗经验'})
   const values=()=>party.locator('li span:last-child').allTextContents()
   const first=page.getByRole('button',{name:'首次胜利'})
   assert.equal(await first.getAttribute('aria-pressed'),'true')
   assert.deepEqual(await values(),['+30 战斗经验','+30 战斗经验','+30 战斗经验','0 战斗经验'])
   assert.match(await party.locator('li').last().innerText(),/后备灵宠 D（未参战）/)
   const replay=page.getByRole('button',{name:'重放同一结果'})
   await replay.focus();await page.keyboard.press('Enter')
   assert.equal(await replay.getAttribute('aria-pressed'),'true')
   assert.match(await page.getByRole('status').innerText(),/已记录过/)
   assert.deepEqual(await values(),Array(4).fill('0 战斗经验'))
   await page.getByRole('button',{name:'训练失败'}).click()
   assert.match(await page.getByRole('status').innerText(),/未获训练首通/)
   assert.deepEqual(await values(),Array(4).fill('0 战斗经验'))
   await first.click()
   assert.equal(await party.locator('li').count(),4)
   assert.match(await page.locator('#advancement').innerText(),/技能选择.*归一模板.*尚未开放/)
   assert.equal(await page.getByText('旧积分觉醒',{exact:true}).count(),1)
   assert.equal(await page.getByText('Rank 分',{exact:true}).count(),1)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
   assert.deepEqual(network,[]);assert.deepEqual(errors,[])
   await ctx.close()
   console.log(width+'x'+height+' private static QA: four pets and three outcomes; keyboard, readable economy, zero network.')
  }
 } finally {await browser.close()}
}
