import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
assert.ok(process.env.MOJING_PLAYWRIGHT_ROOT,'Set MOJING_PLAYWRIGHT_ROOT to the QA dependency directory')
const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
const html=readFileSync(new URL('./six-human-pvp.html',import.meta.url),'utf8')
const funcs=html.slice(html.indexOf('const seasonChangedNotice='),html.indexOf("el('join').addEventListener"))
assert.match(funcs,/SEASON_CHANGED/)
const nodes=html.match(/<p id="queue-status"[^>]*>.*?<\/p>/)[0]+html.match(/<p id="notice"[^>]*>.*?<\/p>/)[0]
const b=await chromium.launch({channel:'msedge'})
try{
 const page=await b.newPage()
 await page.setContent('<section id="queue"><button id="join"></button><button id="cancel"></button>'+nodes+'</section>')
 const cases=await page.evaluate(async code=>{
   const out=[]
   const el=id=>document.getElementById(id)
   let queueBusy=false,queuedTeam=[],queueEnd=null,queueClockExpiresAt=null
   const renderQueueClock=()=>{}
   const read=async()=>{}
   let reply
   const fetch=async()=>reply
   const api=eval(code+';({readQueue,queueChange})')
   reply={ok:true,json:async()=>({status:'idle',reason:'SEASON_CHANGED',teamPetIds:[]})}
   await api.readQueue()
   out.push(el('queue-status').textContent,el('queue-status').getAttribute('role'),el('join').disabled,el('cancel').hidden)
   reply={ok:false,json:async()=>({code:'SEASON_CHANGED'})}
   await api.queueChange(false)
   out.push(el('notice').textContent,el('notice').getAttribute('role'))
   reply={ok:false,json:async()=>{throw Error('fixture bad JSON')}}
   await api.queueChange(false)
   out.push(el('notice').textContent)
   reply={ok:true,json:async()=>({status:'matched',reason:'SEASON_CHANGED'})}
   await api.readQueue()
   out.push(el('queue-status').textContent)
   return out
 },funcs)
 const msg='赛季已切换，原排队已结束。请重新确认阵容后排队。'
 assert.deepEqual(cases,[msg,'status',true,true,msg,'status','暂时不能匹配，请核对可用阵容。','匹配成功，正在进入房间。'])
 console.log('PASS Edge synthetic GET season transition, POST conflict, non-JSON fallback, matched precedence, accessible notices and fail-closed requeue')
}finally{await b.close()}
