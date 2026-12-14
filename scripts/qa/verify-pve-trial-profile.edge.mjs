import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { dirname,join } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'vite'
import { openPveTrialProfile } from './start-pve-trial-profile.mjs'

assert.equal(process.platform,'win32')
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions']})
const root=realpathSync(tmpdir())
const dist=mkdtempSync(join(root,'mojing-pve-profile-proof-'))
try{
 process.env.NODE_ENV='production'
 await assert.rejects(openPveTrialProfile({enabled:true}),/disabled/)
 process.env.NODE_ENV='development'
 for(const withEntry of [false,true]){
  const app=await openPveTrialProfile({enabled:true,withEntry})
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
  const requests=[], errors=[]
  try{
   await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if([app.origin,app.story].includes(url.origin)||url.protocol==='data:')return route.continue()
    requests.push(url.origin);return route.abort()
   })
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message))
   await page.goto(app.origin+'/pet-garden/student/battle?preview=1')
   await page.locator('.start-btn:disabled').waitFor()
   const entry=page.getByRole('link',{name:'进入本机试玩',exact:true})
   if(withEntry){
    await entry.waitFor()
    assert.equal(await entry.getAttribute('href'),app.story+'/')
    assert.equal(await entry.getAttribute('target'),'_blank')
    assert.match(await entry.getAttribute('rel'),/noopener/)
    const popup=page.waitForEvent('popup');await entry.click()
    const trial=await popup
    await trial.locator('#turn').getByText(/第 1 回合/).waitFor()
    await trial.locator('#commit').waitFor()
    const state=await trial.request.get(app.story+'/state').then(r=>r.json())
    assert.equal(state.room.stage,'story-1');assert.equal(state.coin,0)
    const fromFixture=await fetch(app.origin+'/api/game/awards',{method:'POST'})
    assert.equal(fromFixture.status,404)
    await trial.close()
   }else assert.equal(await entry.count(),0)
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[])
  }finally{await context.close();await app.close()}
 }
 process.env.NODE_ENV='production'
 await build({mode:'production',logLevel:'error',define:{'import.meta.env.VITE_MOJING_PVE_TRIAL_PORT':'"43210"'},
  build:{outDir:dist,emptyOutDir:false}})
 const files=readdirSync(dist,{recursive:true}).filter(x=>/\.(?:js|html|css|map)$/.test(x))
 assert(files.length>10)
 for(const f of files)assert(!/PveLocalTrial|剧情与观山塔试玩|进入本机试玩/.test(readFileSync(join(dist,f),'utf8')),f)
 console.log('PASS Windows: DEV opt-in from student roster, independent localhost game, default off; production input forced on still excludes trial chunk and labels')
}finally{
 await browser.close()
 const resolved=realpathSync(dist)
 assert.equal(dirname(resolved).toLowerCase(),root.toLowerCase())
 rmSync(resolved,{recursive:true})
}
