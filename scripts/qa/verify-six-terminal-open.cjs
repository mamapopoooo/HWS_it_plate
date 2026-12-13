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
 const {fixture,worker,plan,sides}=await import('./six-replay-fixture.mjs')
 const db={row:fixture()},submit=worker(db)
 for(let turn=1;turn<=12;turn++)for(const side of sides)submit(side,turn,'test-'+turn,plan(side))
 assert.equal(db.row.outcome,'draw');assert.equal(db.row.events.at(-1).kind,'finished')
 const snapshot={seq:db.row.events.length,turn:db.row.turn,result:'平局',pets:db.row.state.pets.map(p=>({
   id:(p.side==='player'?'p':'e')+(1+Number(p.id.at(-1))),hp:p.hp,shield:p.shield.valueOf()
 }))}
 const before=JSON.stringify(db.row)
 const b=await chromium.launch({channel:'msedge'})
 try{for(const width of [390,1200]){
   const ctx=await b.newContext({offline:true,viewport:{width,height:900}})
   let req=0
   ctx.on('request',r=>{if(/^https?:/.test(r.url()))req++})
   const p=await ctx.newPage()
   for(let open=0;open<2;open++){
     await install(p)
     const metrics=await p.evaluate(s=>{
       const stats={renders:0,actions:0,sounds:0}
       const drawPage=render;render=(...args)=>{stats.renders++;return drawPage(...args)}
       const act=action;action=(...args)=>{stats.actions++;return act(...args)}
       const sound=playSkillSound;playSkillSound=(...args)=>{stats.sounds++;return sound(...args)}
       replayFixture.snapshot(s)
       replayFixture.snapshot(s)
       for(const seq of [s.seq-1,s.seq])if(replayFixture.accept({seq,kind:'finished',text:'重复'}))throw Error('duplicate accepted')
       return {...stats,state:replayFixture.current(),message:byId('message').textContent,
         figures:document.querySelectorAll('#arena figure.pet').length,log:log.length,
         fx:document.querySelectorAll('#arena [data-effect="ward"],#arena [data-effect="heal"],#arena .heal-light').length,
         blocked:byId('step').disabled&&byId('rest').disabled}
     },snapshot)
     assert.deepEqual(metrics.state,snapshot);assert.equal(metrics.message,'平局')
     assert.deepEqual([metrics.renders,metrics.actions,metrics.sounds,metrics.figures,metrics.log,metrics.fx,metrics.blocked],[1,0,0,6,0,0,true])
   }
   assert.equal(req,0);console.log(width,'cold open + revisit: draw turn=12 seq='+snapshot.seq+'; renders=1/document, actions=0, skillSounds=0, transient cues=0, HTTP=0')
   await ctx.close()
 }}finally{await b.close()}
 assert.equal(JSON.stringify(db.row),before)
})().catch(e=>{console.error(e);process.exitCode=1})
