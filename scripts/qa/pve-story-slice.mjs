import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { resolveSixRound } from '../../shared/six/round.mjs'

const map = [
 { id:'story-1', label:'昆仑守卷 · 山门', lead:'卷页被山风卷走。三只借来的灵宠要先打开山门。', lore:'游戏改编：守卷和山门是虚构情节。原典中的陆吾守昆仑，形貌有虎身、九尾和人面。', coin:10, xp:15, enemies:[15,15,15] },
 { id:'story-boss', label:'昆仑守卷 · 守卷试炼', lead:'陆吾试探来客。三只敌宠会盯住同一个目标，试着先给它补盾。', lore:'原典：《山海经·西山经》记载陆吾守昆仑。试炼与战斗是游戏改编。', coin:20, xp:30, enemies:[30,22,20] },
 { id:'tower-1', label:'观山塔 · 第 1 层', lead:'石阶旁三影齐动。先集中火力，再决定是否要群攻。', lore:'观山塔是架空场景，这一层不把游戏设定当作原典。', coin:5, xp:15, enemies:[23,20,20] },
]
const names = { hit:'单击', cleave:'群攻', heal:'治疗', ward:'护盾' }
const starters = [
 { id:'p1', name:'狰 · 输出', max:56, speed:65, skills:['hit','cleave'] },
 { id:'p2', name:'试炼支援宠', max:56, speed:50, skills:['hit','heal'] },
 { id:'p3', name:'陆吾 · 守卫', max:56, speed:52, skills:['hit','ward'] },
]
const fight = level => ({ energy:{player:45,enemy:0}, pets:[
 ...starters.map(x=>({...x,side:'player',hp:x.max,shield:0})),
 ...level.enemies.map((hp,i)=>({id:'e'+(i+1),name:['守卷影','山石影','松风影'][i],hp,max:hp,speed:35-i,shield:0,side:'enemy',skills:['thorn']}))
] })

export function createStorySlice() {
 const cleared = new Set()
 const xp = Object.fromEntries(starters.map(x=>[x.id,0]))
 let coin=0, room=null
 const available = i => i===0 || cleared.has(map[i-1].id)
 const view = () => ({
  map:map.map(({enemies,...stage},i)=>({...stage,unlocked:available(i),cleared:cleared.has(stage.id)})),
  roster:starters.map(({id,name})=>({id,name,xp:xp[id]})), coin,
  room:structuredClone(room), names,
 })
 function start(stage) {
  const i=map.findIndex(x=>x.id===stage)
  if(i<0||!available(i))throw Error('关卡尚未解锁')
  if(room&&!room.result)throw Error('请先完成当前对战')
  room={id:randomUUID(),stage,round:1,state:fight(map[i]),result:null,reward:null,events:[]}
  return view()
 }
 function turn({id,round,choices}) {
  if(!room||id!==room.id||room.round!==round||room.result)throw Error('该回合已结束，请读取当前战况')
  if(!Array.isArray(choices)||choices.length>3||choices.some(x=>!x||!room.state.pets.some(p=>p.id===x.actor&&p.side==='player')))throw Error('请选择己方行动')
  const target=room.state.pets.filter(p=>p.side==='player'&&p.hp).sort((a,b)=>a.hp-b.hp)[0]
  const ai=room.state.pets.filter(p=>p.side==='enemy'&&p.hp).map(p=>({actor:p.id,move:'thorn',target:target.id}))
  const out=resolveSixRound(room.state,[...choices,...ai])
  if(!out.ok)throw Error(({ENERGY_INSUFFICIENT:'灵力不足',ACTION_REQUIRED:'请给每只存活灵宠安排动作'})[out.code]??'招式或目标当前不可用')
  room.state=out.state
  room.events=out.events
  const living=side=>room.state.pets.some(p=>p.side===side&&p.hp)
  const allies=living('player'), foes=living('enemy')
  room.result=!allies&&!foes?'draw':!foes?'win':!allies?'loss':round>=12?'draw':null
  if(room.result==='win'&&!cleared.has(room.stage)){
   const stage=map.find(x=>x.id===room.stage)
   cleared.add(room.stage)
   coin+=stage.coin
   for(const p of starters)xp[p.id]+=stage.xp
   room.reward={coin:stage.coin,xp:stage.xp}
  }
  if(!room.result){
   room.round+=1
   room.state.energy.player=Math.min(100,room.state.energy.player+20)
  }
  return view()
 }
 return {start,turn,view}
}

export async function startStorySlice({enabled=false}={}) {
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||!enabled)throw Error('Windows 本机 PvE QA 未开启')
 const game=createStorySlice()
 const html=await readFile(new URL('./pve-story-slice.html',import.meta.url),'utf8')
 const server=createServer(async(req,res)=>{
  const send=(status,value,json=true)=>{
   res.writeHead(status,{'Content-Type':json?'application/json; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store'})
   res.end(json?JSON.stringify(value):value)
  }
  try {
   if(req.method==='GET'&&req.url==='/')return send(200,html,false)
   if(req.method==='GET'&&req.url==='/state')return send(200,game.view())
   if(req.method!=='POST'||!['/start','/turn'].includes(req.url))return send(404,{error:'没有该入口'})
   if(req.headers.origin&&req.headers.origin!=='http://127.0.0.1:'+server.address().port)return send(403,{error:'仅本机试玩页面'})
   if(req.headers['content-type']!=='application/json')return send(400,{error:'无效请求'})
   let body=''
   for await(const chunk of req){
    body+=chunk
    if(body.length>4096)return send(413,{error:'请求过长'})
   }
   const input=JSON.parse(body)
   return send(200,req.url==='/start'?game.start(input.stage):game.turn(input))
  } catch(e) {return send(400,{error:e instanceof SyntaxError?'无效请求':e.message})}
 })
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
 return {url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const app=await startStorySlice({enabled:process.argv.includes('--play')})
 console.log('本机 PvE 纵切，按 Ctrl+C 结束：'+app.url)
}
