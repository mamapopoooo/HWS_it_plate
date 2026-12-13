import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {buildFrozenTeacherHtml} from './teacher-frozen-export.mjs'

export async function verifyTeacherFrozenEdge(plan,fixtureFile){
 const directory=dirname(fixtureFile), install=process.env.MOJING_PLAYWRIGHT_ROOT
 const require=createRequire(install?pathToFileURL(join(install,'package.json')):new URL('../../../package.json',import.meta.url))
 const {chromium}=require('playwright-core')
 const valid=await buildFrozenTeacherHtml(plan)
 assert.match(valid,/connect-src 'none'/)
 assert.doesNotMatch(valid,/<(?:button|input|select)\b|makePreviewFixture|snapshotVerified|answerKey|accepted|qa-private-account|answersPreviouslyShown|OFFLINE_SIMULATION/i)
 const tag=/<script type="application\/json" id="frozen-monthly-data">([\s\S]*?)<\/script>/
 assert.deepEqual(JSON.parse(valid.match(tag)[1]),plan)
 const invalid=await buildFrozenTeacherHtml({...plan,account:'private-test-marker'})
 assert(!invalid.includes('private-test-marker'))
 assert.equal(JSON.parse(invalid.match(tag)[1]),null)
 const entries=[
  ['frozen',valid],
  ['missing',valid.replace(tag,'')],
  ['damaged',valid.replace(tag,'<script type="application/json" id="frozen-monthly-data">{bad json}</script>')]
 ]
 for(const [label,text] of entries)await writeFile(join(directory,'teacher-'+label+'.html'),text,{flag:'wx'})
 const browser=await chromium.launch({headless:true,channel:'msedge',args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
 try{
  for(const [width,height,mobile] of [[1280,800,false],[390,844,true]]){
   const env=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,offline:true,serviceWorkers:'block'})
   try{
    for(const [name] of entries){
     const page=await env.newPage(), network=[],errors=[]
     page.on('request',r=>{if(/^https?:/u.test(r.url()))network.push(r.url())})
     page.on('pageerror',e=>errors.push(e.message))
     await page.goto(pathToFileURL(join(directory,'teacher-'+name+'.html')).href)
     assert.equal(await page.locator('input,select,button,form,[contenteditable]').count(),0)
     assert(await page.evaluate(w=>innerWidth===w&&document.documentElement.scrollWidth<=w,width))
     assert.match(await page.locator('#preview-badge').innerText(),/合成实冻计划.*不会发放/)
     if(name==='frozen'){
      assert.match(await page.locator('#server-month').innerText(),new RegExp('北京时间 '+plan.month+'.*不可发放'))
      assert.match(await page.locator('#cutoff').innerText(),/第 10 名有并列.*预算须复核.*不会发放/)
      assert.equal(await page.locator('#monthly table').count(),2)
      for(const [i,g] of plan.grades.entries()){
       const table=page.locator('#monthly table').nth(i)
       assert.match(await table.locator('caption').innerText(),new RegExp(g.grade))
       const rows=await table.locator('tbody tr').allTextContents()
       assert.deepEqual(rows,g.rows.map(r=>String(r.rank)+r.label+r.amount))
      }
      assert.match(await page.locator('#diagnostics').innerText(),new RegExp(plan.digest))
      await page.screenshot({path:join(directory,'teacher-frozen-'+width+'.png'),fullPage:true})
     }else{
      assert.match(await page.locator('#cutoff').innerText(),/暂不可用.*不展示示例名单.*不会发放/)
      assert.equal(await page.locator('#monthly tbody tr').count(),0)
      assert.doesNotMatch(await page.locator('body').innerText(),/Demo-\d|北京时间 \d{4}-\d{2}/)
     }
     assert.deepEqual(network,[]);assert.deepEqual(errors,[])
     await page.close()
    }
   }finally{await env.close()}
   console.log('PASS '+width+'x'+height+' Edge offline frozen service preview, no controls/network/private fields, both failures blank')
  }
 }finally{await browser.close()}
 console.log('Frozen offline artifact: '+join(directory,'teacher-frozen.html'))
}
