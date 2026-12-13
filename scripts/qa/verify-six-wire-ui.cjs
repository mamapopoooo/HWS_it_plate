const assert=require('node:assert/strict')
const fs=require('node:fs'),http=require('node:http'),path=require('node:path')
const {createRequire}=require('node:module')
const toolsHome=process.env.MOJING_PLAYWRIGHT_ROOT
const {chromium}=(toolsHome?createRequire(path.resolve(toolsHome,'package.json')):require)('playwright-core')
const html=fs.readFileSync(path.resolve(__dirname,'../../docs/previews/mojing-six-tactics-v8.html'))
const source=[
 {kind:'round_locked'},
 {kind:'shield',actor:'player2',target:'player0',amount:28},
 {kind:'heal',actor:'player1',target:'player0',amount:34},
 {kind:'damage',actor:'enemy0',target:'player0'},
 {kind:'damage',actor:'enemy0',target:'player0',move:'bite',absorbed:28,loss:4,ko:false},
 {kind:'finished',outcome:'player',reason:'turn_limit'}
]
async function main(){
 let batch=[],reads=0
 const server=http.createServer((req,res)=>{
   if(req.url==='/arena'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}
   if(req.url==='/public-events' && req.method==='GET' && req.headers.cookie==='fixture=viewer'){
     reads++;res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
     return res.end(JSON.stringify(batch))
   }
   res.writeHead(403);res.end()
 })
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const origin='http://127.0.0.1:'+server.address().port
 let b
 try{
  b=await chromium.launch({channel:'msedge'})
  const ctx=await b.newContext()
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  await ctx.addCookies([{name:'fixture',value:'viewer',url:origin,httpOnly:true,sameSite:'Strict'}])
  const p=await ctx.newPage();await p.goto(origin+'/arena')
  await p.evaluate(()=>{
    const ids=new Map(['player0','player1','player2','enemy0','enemy1','enemy2'].map((v,i)=>[v,pets[i].id]))
    const labels=new Map([['player','我方获胜'],['enemy','敌方获胜'],['draw','平局']])
    const uint=n=>Number.isSafeInteger(n)&&n>=0
    const requireValue=ok=>{if(!ok)throw Error('Invalid public event')}
    let cursor=0
    function apply(e){
      requireValue(e && uint(e.seq) && e.seq>0)
      if(e.seq<=cursor)return
      requireValue(!result && e.seq===cursor+1 && e.turn===turn)
      const fields={round_locked:[],shield:['actor','target','amount'],heal:['actor','target','amount'],
        damage:['actor','target','move','absorbed','loss','ko'],finished:['outcome','reason']}
      requireValue(Object.hasOwn(fields,e.kind))
      const keys=['seq','turn','kind',...fields[e.kind]]
      requireValue(Object.keys(e).length===keys.length && keys.every(k=>Object.hasOwn(e,k)))
      if(e.kind==='finished'){
        requireValue(labels.has(e.outcome)&&['turn_limit','wipe'].includes(e.reason))
        result=labels.get(e.outcome);effects={};now=null;render()
      }else if(e.kind!=='round_locked'){
        requireValue(ids.has(e.actor)&&ids.has(e.target))
        const actor=pick(ids.get(e.actor)),target=pick(ids.get(e.target))
        const move=e.kind==='shield'?'ward':e.kind==='heal'?'heal':e.move
        requireValue(owned(actor).includes(move) && living(actor)&&living(target))
        const event={kind:e.kind,actor:actor.id,target:target.id,move}
        if(e.kind==='damage'){
          requireValue(team(actor.id)!==team(target.id)&&moves[move].mode==='foe'&&uint(e.absorbed)&&e.absorbed<=target.shield&&uint(e.loss)&&e.loss<=target.hp&&e.ko===(e.loss===target.hp))
          Object.assign(event,{absorbed:e.absorbed,loss:e.loss,ko:e.ko})
        }else{
          requireValue(team(actor.id)===team(target.id)&&uint(e.amount)&&e.amount<=moves[move].value)
          if(e.kind==='heal')requireValue(e.amount<=target.max-target.hp)
          event.amount=e.amount
        }
        effects={};log.unshift(action({actor:actor.id,move,events:[event]}));render()
      }
      cursor=e.seq
    }
    window.pollFixture=async()=>{
      const response=await fetch('/public-events',{redirect:'error'})
      if(!response.ok)throw Error('unavailable')
      for(const event of await response.json())apply(event)
      return cursor
    }
  })
  const send=async(data)=>{batch=data;return p.evaluate(()=>window.pollFixture())}
  const event=(seq,raw)=>({seq,turn:1,...raw})
  const state=()=>p.evaluate(()=>[pick('p1').hp,pick('p1').shield,result,log.length])
  for(const bad of [{...source[1],html:'untrusted'},{...source[1],actor:'outside'},{...source[1],target:'enemy0'},{...source[1],plan:[]},{...source[5],outcome:'arbitrary text'}]){
    await assert.rejects(send([event(1,bad)]),/Invalid public event/)
    assert.deepEqual(await state(),[24,0,'',0])
  }
  assert.equal(await send([event(1,source[0]),event(2,source[1])]),2)
  assert.equal(await p.locator('[data-id=p1] .shield-orb').count(),1)
  assert.equal(await send([event(2,source[1]),event(3,source[2])]),3)
  assert.equal(await p.locator('[data-id=p1] .heal-glow').count(),1)
  await assert.rejects(send([event(4,source[3])]),/Invalid public event/)
  assert.deepEqual(await state(),[58,28,'',2])
  assert.equal(await send([event(4,source[4])]),4)
  assert.deepEqual(await state(),[54,0,'',3])
  assert.equal(await send([event(5,source[5]),event(5,source[5])]),5)
  assert.deepEqual(await state(),[54,0,'我方获胜',3])
  assert.equal(await p.locator('#arena .pet:visible').count(),6)
  assert.equal((await fetch(origin+'/public-events')).status,403)
  console.log('PASS HTTP/Edge; authenticated reads='+reads+'; rejected extra fields, private plan, unknown actor, wrong side, arbitrary outcome and incomplete damage; seq=5 HP=54 shield=0; six visible')
 }finally{if(b)await b.close();server.closeAllConnections();await new Promise(ok=>server.close(ok))}
}
main().catch(e=>{console.error(e);process.exitCode=1})
