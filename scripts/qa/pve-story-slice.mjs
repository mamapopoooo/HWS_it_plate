import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { openStorySave, validStorySlot } from './pve-story-save.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'
import { enemyChoices, enemySkills, towerLossHint } from './pve-story-enemy.mjs'
import { towerStages } from './pve-story-tower.mjs'
import { zhangeStages } from './pve-story-chapter-zhange.mjs'

export const kunlunGuardLevel = {
 id:'story-boss', label:'昆仑守卷 · 守卷试炼',
 lead:'守卷将会群攻，风锋影点名高速重击狰，护卷卫会先给守卷将补盾。先让陆吾护住被点名的狰，再集火护卷卫；慢疗要留给能撑到出手的队友。',
 lore:'原典：《山海经·西山经》记载陆吾守昆仑。试炼与战斗是游戏改编。',
 coin:20, xp:30, enemies:[82,30,50], enemyEnergy:55,
 enemyRules:[
  {name:'守卷将',move:'cleave',speed:70,warn:true,signal:'群攻'},
  {name:'护卷卫',move:'ward',speed:36,target:'e1',warn:true,signal:'先手护盾'},
  {name:'风锋影',move:'bite',speed:66,target:'p1',warn:true,signal:'高速重击'},
 ],
}

const map = [
 { id:'story-1', label:'昆仑守卷 · 山门', lead:'卷页被山风卷走。三只借来的灵宠要先打开山门。', lore:'游戏改编：守卷和山门是虚构情节。原典中的陆吾守昆仑，形貌有虎身、九尾和人面。', coin:10, xp:15, enemies:[15,15,15] },
 { id:'story-focus', label:'昆仑守卷 · 合击石阶', lead:'石甲影行动慢但打得重。把三只灵宠的普攻都指向它，能在它出手前击倒。', lore:'合击石阶是游戏改编。初识昆仑可回看山门的陆吾图鉴。', coin:10, xp:15, enemies:[45,18,18], enemyRules:[{name:'石甲影',move:'bite',speed:34}] },
 { id:'story-ward', label:'昆仑守卷 · 护印风口', lead:'风口的冲击会预先点名。让陆吾先替被点名的灵宠上盾，护盾会先吸收伤害。', lore:'护印风口是游戏改编；陆吾守昆仑取自《山海经·西山经》。', coin:10, xp:15, enemies:[38,18,18], enemyRules:[{name:'风压影',move:'bite',speed:44,target:'p1',warn:true}] },
 { id:'story-heal', label:'昆仑守卷 · 回春书廊', lead:'狰带伤入场，两个敌影准备围攻。支援宠的治疗在它们之后；可以先拆掉一击，也可以给能撑过攻击的队友治疗。倒下不能靠慢疗复活。', lore:'回春书廊、慢疗和对战均为游戏改编。', coin:10, xp:15, enemies:[38,20,38], wounds:{p1:20,p3:45}, enemyRules:[{name:'书页影',target:'p1',warn:true},{name:'回声影',target:'p1',warn:true},{name:'墨迹影',target:'p3',warn:true}] },
 kunlunGuardLevel,
 ...zhangeStages,
 { id:'tower-1', requires:['story-boss'], label:'观山塔 · 第 1 层', lead:'石阶旁三影齐动。先集中火力，再决定是否要群攻。', lore:'观山塔是架空场景，这一层不把游戏设定当作原典。', coin:5, xp:15, enemies:[23,20,20] },
 ...towerStages,
]
const names = { hit:'单击', cleave:'群攻', heal:'治疗', ward:'护盾' }
const starters = [
 { id:'p1', species:'practice_zheng', name:'狰 · 输出', max:56, speed:65, skills:['hit','cleave'] },
 { id:'p2', species:'practice_chiru', name:'试炼支援宠', max:56, speed:50, skills:['hit','heal'] },
 { id:'p3', species:'practice_luwu', name:'陆吾 · 守卫', max:56, speed:52, skills:['hit','ward'] },
]
const fight = level => ({ energy:{player:45,enemy:level.enemyEnergy??0}, pets:[
 ...starters.map(x=>({...x,side:'player',hp:level.wounds?.[x.id]??x.max,shield:0})),
 ...level.enemies.map((hp,i)=>({id:'e'+(i+1),name:level.enemyRules?.[i]?.name??['守卷影','山石影','松风影'][i],hp,max:hp,speed:level.enemyRules?.[i]?.speed??35-i,shield:0,side:'enemy',skills:enemySkills(level.enemyRules?.[i])}))
] })


export function createStorySlice(save=null, catalog=map) {
 if(new Set(catalog.map(x=>x.id)).size!==catalog.length)throw Error('Duplicate QA stage ID')
 const memory=new Map()
 let room=null
 const progress=()=>save?save.read():[...memory.values()]
 const unlocked=(i,cleared)=>cleared.has(catalog[i].id)||
  (catalog[i].requires?catalog[i].requires.every(x=>cleared.has(x)):i===0||cleared.has(catalog[i-1].id))
 const view = () => {
  const receipts=progress(), cleared=new Set(receipts.map(x=>x.stage))
  const coin=receipts.reduce((total,x)=>total+x.coin,0), xp=receipts.reduce((total,x)=>total+x.xp,0)
  return {
   map:catalog.map(({enemies,enemyRules,wounds,enemyEnergy,...stage},i)=>({...stage,unlocked:unlocked(i,cleared),cleared:cleared.has(stage.id)})),
   roster:starters.map(({id,name})=>({id,name,xp})), coin, saved:!!save,
   towerKeepsakes:catalog.filter(x=>x.id.startsWith('tower-')&&cleared.has(x.id)).flatMap(x=>[x.badge,x.decoration].filter(Boolean)),
   room:room?{...structuredClone(room),warnings:room.result?[]:enemyChoices(room.state,catalog.find(x=>x.id===room.stage),room.round).filter(x=>x.warn).map(({actor,target,signal})=>({actor,target,...(signal?{signal}:{})}))}:null, names,
  }
 }
 function start(stage) {
  const i=catalog.findIndex(x=>x.id===stage)
  if(i<0||!unlocked(i,new Set(progress().map(x=>x.stage))))throw Error('关卡尚未解锁')
  if(room&&!room.result)throw Error('请先完成当前对战')
  room={id:randomUUID(),stage,round:1,state:fight(catalog[i]),result:null,reward:null,events:[]}
  return view()
 }
 function turn({id,round,choices}) {
  if(!room||id!==room.id||room.round!==round||room.result)throw Error('该回合已结束，请读取当前战况')
  if(!Array.isArray(choices)||choices.length>3||choices.some(x=>!x||!room.state.pets.some(p=>p.id===x.actor&&p.side==='player')))throw Error('请选择己方行动')
  const level=catalog.find(x=>x.id===room.stage)
  const ai=enemyChoices(room.state,level,room.round)
  const out=resolveSixRound(room.state,[...choices,...ai])
  if(!out.ok)throw Error(({ENERGY_INSUFFICIENT:'灵力不足',ACTION_REQUIRED:'请给每只存活灵宠安排动作'})[out.code]??'招式或目标当前不可用')
  const living=side=>out.state.pets.some(p=>p.side===side&&p.hp)
  const allies=living('player'), foes=living('enemy')
  const result=!allies&&!foes?'draw':!foes?'win':!allies?'loss':round>=12?'draw':null
  let reward=null
  if(result==='win'){
   const {id:stage,coin,xp}=catalog.find(x=>x.id===room.stage)
   const receipt={stage,coin,xp}
   const added=save?save.claim(receipt):!memory.has(stage)&&(memory.set(stage,receipt),true)
   if(added)reward={coin,xp}
  }
  const lossHint=towerLossHint(room.stage,result,out.state,out.events)
  Object.assign(room,{state:out.state,events:out.events,result,reward,...(lossHint?{lossHint}:{})})
  if(!room.result){
   room.round+=1
   room.state.energy.player=Math.min(100,room.state.energy.player+20)
   if(level.enemyEnergy!==undefined)room.state.energy.enemy=Math.min(100,room.state.energy.enemy+20)
  }
  return view()
 }
 return {start,turn,view}
}

export async function startStorySlice({enabled=false,saveSlot}={}) {
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||!enabled)throw Error('Windows 本机 PvE QA 未开启')
 const [template,picker,pickerCss]=await Promise.all(['pve-story-slice.html','mojing-battle-picker.js','mojing-battle-picker.css'].map(f=>readFile(new URL('./'+f,import.meta.url),'utf8')))
 const rules=Object.fromEntries(['hit','cleave','wave','heal','ward'].map(move=>[move,resolveSixRound.moveRule(move)]))
 const html=template.replace('/* SHARED_BATTLE_PICKER_CSS */',()=>pickerCss)
  .replace('// SHARED_BATTLE_PICKER_JS',()=>picker+'\nconst battleRules='+JSON.stringify(rules)+';')
 const assets=new Map(await Promise.all(Object.entries({
  '/art/kunlun-gate.webp':'./pve-art/kunlun-gate.webp',
  '/art/kunlun-seal-wind-pass.webp':'./pve-art/kunlun-seal-wind-pass.webp',
  '/art/tower-battle.webp':'./pve-art/tower-battle.webp',
 '/art/guanshan-mid-cloister.webp':'./pve-art/guanshan-mid-cloister.webp',
  '/art/zhange-battle.webp':'./pve-art/zhange-battle.webp',
  '/art/stonefoe.webp':'./pve-art/stonefoe.webp',
  '/art/windfoe.webp':'./pve-art/windfoe.webp',
  '/art/bossfoe.webp':'./pve-art/bossfoe.webp',
  '/art/zhujiajiao-huitangzong.webp':'./pve-art/zhujiajiao-huitangzong.webp',
  '/art/pet-chiru-form1.webp':'./pve-art/pet-chiru-form1.webp',
  '/art/pet-zheng-form1.webp':'../../public/pets/zheng/form1.webp',
  '/art/pet-luwu-form1.webp':'../../public/pets/luwu/form1.webp',
 }).map(async ([route,file])=>[route,await readFile(new URL(file,import.meta.url))])))
 const save=saveSlot===undefined?null:openStorySave(saveSlot)
 const game=createStorySlice(save)
 const server=createServer(async(req,res)=>{
  const send=(status,value,json=true)=>{
   res.writeHead(status,{'Content-Type':json?'application/json; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store'})
   res.end(json?JSON.stringify(value):value)
  }
  try {
   if(req.method==='GET'&&req.url==='/')return send(200,html,false)
   if(req.method==='GET'&&req.url==='/state')return send(200,game.view())
   if(req.method==='GET'&&assets.has(req.url)){
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    return res.end(assets.get(req.url))
   }
   if(req.method!=='POST'||!['/start','/turn'].includes(req.url))return send(404,{error:'没有该入口'})
   if(req.headers.origin&&req.headers.origin!=='http://127.0.0.1:'+server.address().port)return send(403,{error:'仅本机试玩页面'})
   if(req.headers['content-type']!=='application/json')return send(400,{error:'无效请求'})
   let body=''
   for await(const chunk of req){
    body+=chunk
    if(body.length>4096)return send(413,{error:'请求过长'})
   }
   const input=JSON.parse(body), fields=req.url==='/start'?['stage']:['id','round','choices']
   if(!input||Array.isArray(input)||Object.keys(input).length!==fields.length||!fields.every(k=>Object.hasOwn(input,k)))return send(400,{error:'无效请求'})
   return send(200,req.url==='/start'?game.start(input.stage):game.turn(input))
  } catch(e) {return send(400,{error:e instanceof SyntaxError?'无效请求':e.message})}
 })
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})}catch(e){save?.close();throw e}
 return {url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise((resolve,reject)=>server.close(e=>{if(e)reject(e);else{save?.close();resolve()}}))}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const args=process.argv.slice(2), slots=args.filter(x=>x.startsWith('--save-slot=')).map(x=>x.slice(12))
 if(args.some(x=>x!=='--play'&&x!=='--new-save'&&!x.startsWith('--save-slot='))||slots.length>1||
    (slots.length&&args.includes('--new-save'))||slots.some(x=>!validStorySlot(x)))throw Error('INVALID_STORY_SAVE')
 const saveSlot=args.includes('--new-save')?randomUUID():slots[0]
 const app=await startStorySlice({enabled:args.includes('--play'),saveSlot})
 console.log('本机 PvE 纵切，按 Ctrl+C 结束：'+app.url)
 if(saveSlot)console.log('再次载入同一测试存档：--save-slot='+saveSlot)
}
