import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import express from 'express'
import {openBetaAccounts} from '../../candidates/beta/beta-accounts.mjs'
import {createBetaSessionRouter} from '../../candidates/beta/beta-session-router.mjs'

if(process.env.NODE_ENV!=='test'||process.env.MOJING_BETA_LOOPBACK_QA!=='1')throw Error('Disabled by default')
const root=fileURLToPath(new URL('../../',import.meta.url)),pwroot=process.env.MOJING_PLAYWRIGHT_ROOT
if(!root||!pwroot)throw Error('QA requires the Windows Playwright path')
const {openBetaCollectibles}=await import(pathToFileURL(join(root,'candidates/beta/beta-collectibles.mjs')).href)
const {chromium}=createRequire(join(pwroot,'package.json'))('playwright-core')
const tmp=await mkdtemp(join(tmpdir(),'beta-shared-pc-qa-'))
const file=join(tmp,'mojing-beta.sqlite')
const accounts=openBetaAccounts({file,enabled:true})
const items=openBetaCollectibles({file,enabled:true,catalog:{pet:new Set(['qa-pet']),skin:new Set(['qa-skin'])}})
const app=express();app.disable('x-powered-by')
const deactivated=express()
deactivated.use('/beta',createBetaSessionRouter())
const shell=await readFile(new URL('../../candidates/beta/beta-entry.html',import.meta.url),'utf8')
const view=`<!doctype html><meta charset="utf-8"><a href="/">切换或退出</a><output id="items">Loading</output><script>
window.addEventListener('pageshow',async()=>{
 const out=document.querySelector('#items')
 out.textContent='Loading'
 const token=sessionStorage.getItem('beta')
 if(!token){out.textContent='Signed out';return}
 const r=await fetch('/qa/my-collection',{headers:{Authorization:'Bearer '+token},cache:'no-store'})
 out.textContent=r.status===200?JSON.stringify(await r.json()):'Signed out'
})
</script>`
let origin,host,disabledHost,browser,ownerA
const allowOrigin=req=>req.get('origin')===origin
const subject=req=>accounts.read(req.get('authorization')?.match(/^Bearer (.+)$/)?.[1])?.id
try{
 app.use(express.json({limit:'2kb'}))
 app.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next()})
 app.use('/beta',createBetaSessionRouter({enabled:true,accounts,allowOrigin}))
 app.get('/',(_req,res)=>res.type('html').send(shell))
 app.get('/friendly-preview',(_req,res)=>res.type('html').send(view))
 app.get('/qa/my-collection',(req,res)=>{
  const id=subject(req)
  return id?res.json(items.read(id)):res.sendStatus(401)
 })
 app.post('/beta/join',(req,res)=>{
  if(!allowOrigin(req))return res.sendStatus(403)
  const result=accounts.join(req.body?.nickname)
  if(!result.account)return res.status(result.code==='NICKNAME_UNAVAILABLE'?409:400).json(result)
  if(result.account.nickname==='AlphaQA'){
   ownerA=result.account.id
   items.grant({owner:ownerA,grantKey:'g1',kind:'pet',item:'qa-pet'})
   items.grant({owner:ownerA,grantKey:'g2',kind:'skin',item:'qa-skin'})
  }
  return res.status(201).json(result)
 })
 host=app.listen(0,'127.0.0.1');await once(host,'listening')
 origin='http://127.0.0.1:'+host.address().port
 disabledHost=deactivated.listen(0,'127.0.0.1');await once(disabledHost,'listening')
 const disabledOrigin='http://127.0.0.1:'+disabledHost.address().port
 for(const [path,method] of [['me','GET'],['logout','POST']]){
  assert.equal((await fetch(disabledOrigin+'/beta/'+path,{method})).status,404)
 }
 browser=await chromium.launch({channel:'msedge'})
 const shared=await browser.newContext(),fresh=await browser.newContext()
 const a=await shared.newPage(),b=await fresh.newPage()
 async function enter(page,nickname,status){
  await page.locator('#nickname').fill(nickname)
  const response=page.waitForResponse(x=>x.url()===origin+'/beta/join'&&x.request().method()==='POST')
  await page.locator('#join-form button').click()
  assert.equal((await response).status(),status)
 }
 const tokenFor=page=>page.evaluate(()=>sessionStorage.getItem('beta'))
 const waitItems=(page,t)=>page.waitForFunction(v=>document.querySelector('#items')?.textContent===v,t)
 const own='[{"kind":"pet","item":"qa-pet"},{"kind":"skin","item":"qa-skin"}]'
 await a.goto(origin);await enter(a,'AlphaQA',201);await a.waitForURL('**/friendly-preview')
 const at=await tokenFor(a)
 assert.equal(accounts.read(at).id,ownerA)
 await waitItems(a,own)
 await a.reload();await waitItems(a,own)
 assert.equal(await tokenFor(a),at)
 await b.goto(origin);await enter(b,' ＡＬＰＨＡqa ',409)
 await b.waitForFunction(()=>document.querySelector('#notice').textContent.includes('已经有人用了'))
 assert.equal(await tokenFor(b),null)
 assert.equal((await fetch(origin+'/beta/logout',{method:'POST',headers:{Authorization:'Bearer '+at,Origin:'http://127.0.0.1:1'}})).status,403)
 assert.equal(accounts.read(at).id,ownerA)
 await a.locator('a').click();await a.locator('#current-name').waitFor()
 assert.equal(await a.locator('#current-name').textContent(),'AlphaQA')
 let reply=a.waitForResponse(x=>x.url()===origin+'/beta/logout'&&x.request().method()==='POST')
 await a.locator('#sign-out').click();const loggedOut=await reply
 assert.equal(loggedOut.status(),204)
 assert.match(loggedOut.headers()['cache-control'],/no-store/)
 await a.locator('#join-form').waitFor()
 assert.equal(await tokenFor(a),null);assert.equal(accounts.read(at),null)
 assert.deepEqual(items.read(ownerA),JSON.parse(own))
 await a.goto(origin+'/friendly-preview');await waitItems(a,'Signed out')
 await a.locator('a').click()
 await enter(a,'AlphaQA',409);assert.equal(await tokenFor(a),null)
 await enter(b,'AlphaQA',409);assert.equal(await tokenFor(b),null)
 await enter(a,'BravoQA',201);await a.waitForURL('**/friendly-preview');await waitItems(a,'[]')
 const bt=await tokenFor(a)
 assert.notEqual(accounts.read(bt).id,ownerA)
 await b.goto(origin+'/friendly-preview');await waitItems(b,'Signed out')
 assert.deepEqual(items.read(ownerA),JSON.parse(own))
 console.log('PASS Edge same-browser A reload/explicit logout/B new ID and empty collection; independent profile duplicate refused; old A token retired, A pet + skin preserved; cross-origin logout refused; routes default off')
}finally{
 if(browser)await browser.close()
 for(const s of [host,disabledHost])if(s)await new Promise(r=>s.close(r))
 items.close();accounts.close()
}
