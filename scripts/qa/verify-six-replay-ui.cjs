const assert=require('node:assert/strict')
const {createRequire}=require('node:module')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const toolsHome = process.env.MOJING_PLAYWRIGHT_ROOT
const testRequire = toolsHome ? createRequire(path.resolve(toolsHome,'package.json')) : require
const { chromium } = testRequire('playwright-core')
async function install(page){
  await page.goto(pathToFileURL(path.resolve(__dirname,'../../docs/previews/mojing-six-tactics-v8.html')).href)
  await page.evaluate(()=>{
    let cursor=-1
    window.replayFixture={
      snapshot(s){
        if(s.seq<=cursor)return
        for(const v of s.pets)Object.assign(pick(v.id),{hp:v.hp,shield:v.shield})
        turn=s.turn; effects={}; now=null; result=s.result; log=[]; cursor=s.seq; render()
      },
      accept(e){
        if(e.seq<=cursor)return false
        if(e.seq!==cursor+1||result)throw Error('unexpected sequence or terminal')
        effects={}
        if(e.kind==='finished'){result=e.text;now=null}
        else log.unshift(action({actor:e.actor,move:e.move,events:[e]}))
        cursor=e.seq;render();return true
      },
      current(){return {seq:cursor,turn,result,pets:pets.map(({id,hp,shield})=>({id,hp,shield}))}}
    }
  })
}
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
  for(const width of [390,1200]){
   const ctx=await b.newContext({offline:true,viewport:{width,height:900}})
   const p=await ctx.newPage()
   await install(p)
   const snap=await p.evaluate(()=>({...replayFixture.current(),turn:12,seq:40}))
   const ward={seq:41,kind:'shield',actor:'p3',target:'p1',move:'ward',amount:28}
   const heal={seq:42,kind:'heal',actor:'p2',target:'p1',move:'heal',amount:34}
   const end={seq:43,kind:'finished',text:'我方获胜'}
   const accept=e=>p.evaluate(e=>replayFixture.accept(e),e)
   async function six(){assert.equal(await p.locator('#arena figure.pet:visible').count(),6)}
   await p.evaluate(s=>replayFixture.snapshot(s),snap)
   await six()
   assert(await accept(ward))
   const target=p.locator('#arena [data-id=p1]')
   assert.equal(await target.getAttribute('data-shield'),'28')
   const orb=await target.locator('.shield-orb').evaluate(e=>getComputedStyle(e).borderColor)
   assert(orb.includes('255, 222, 143'))
   assert(await accept(heal))
   assert.equal(await target.getAttribute('data-hp'),'58')
   const glow=await target.locator('.heal-glow').evaluate(e=>getComputedStyle(e).backgroundImage)
   assert(glow.includes('127, 255, 175'))
   await six()
   const saved=await p.evaluate(()=>replayFixture.current())
   // Reconnect with an overlapping page of events. No remount means no repeated entrance animation.
   const glowNode=await target.locator('.heal-glow').elementHandle()
   await p.evaluate(s=>replayFixture.snapshot(s),snap)
   assert.equal(await accept(ward),false);assert.equal(await accept(heal),false)
   assert(await glowNode.evaluate(e=>e.isConnected))
   assert(await accept(end));const last=await target.elementHandle()
   assert.equal(await accept(end),false);assert(await last.evaluate(e=>e.isConnected))
   assert.equal(await p.locator('#message').innerText(),end.text)
   assert.equal(await p.locator('#log li').count(),2)
   await six()
   // Cold UI restored from the public checkpoint paints persistent shield but no cast or heal cue.
   await install(p);await p.evaluate(s=>replayFixture.snapshot(s),saved)
   assert.equal(await target.getAttribute('data-effect'),'')
   assert.equal(await target.locator('.heal-glow').count(),0)
   assert.equal(await target.getAttribute('data-hp'),'58')
   assert.equal(await target.getAttribute('data-shield'),'28')
   for(const e of [ward,heal])assert.equal(await accept(e),false)
   assert(await accept(end));assert.equal(await accept(end),false);await six()
   console.log(width,'six visible; seq 40→43; gold',orb,'green',glow,'HP 24→58, shield 0→28; overlap kept nodes, cold resume passed')
   await ctx.close()
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
