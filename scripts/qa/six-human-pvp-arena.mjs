import { readFileSync } from 'node:fs'
import { startHumanPvp } from './six-human-pvp.mjs'
import { resolveSixRound } from '../../shared/six/round.mjs'
import { chooseHumanPvpMap,humanPvpMapCatalog,HUMAN_PVP_FRIENDLY_SEASON,HUMAN_PVP_MAP_V3 } from './six-human-pvp-map.mjs'

const raw=(name)=>readFileSync(new URL(name,import.meta.url),'utf8')
const original=()=>raw('../../docs/previews/mojing-six-tactics-v8.html')
const marker='<ol class="timeline" id="timeline"'
const scriptEnd='</'+'script>'
function onceReplace(page,from,to){
 const index=page.indexOf(from)
 if(index<0||page.lastIndexOf(from)!==index)throw Error('Unrecognized replay markup: '+from)
 return page.slice(0,index)+to+page.slice(index+from.length)
}

export function renderHumanPvpBoard(scene){
 const mapNames=Object.fromEntries(humanPvpMapCatalog(HUMAN_PVP_MAP_V3).map(({id,label})=>[id,label]))
 const textureCss=humanPvpMapCatalog(HUMAN_PVP_MAP_V3).filter(map=>!scene||map.id===scene).map(({id,asset})=>'.arena[data-scene="'+id+'"] .arena-bg{background-image:linear-gradient(180deg,#11242133,transparent 45%,#17252338),url("data:image/webp;base64,'+
  readFileSync(new URL('./pve-art/'+asset,import.meta.url)).toString('base64')+'")}').join('\n')
 const inject='const humanArenaMaps='+JSON.stringify(mapNames)+';\n'+raw('./mojing-battle-picker.js')+'\n'+raw('./six-human-arena-bridge.js')
 if(inject.toLowerCase().includes(scriptEnd))throw Error('Invalid bridge script boundary')
 let board=original()
 board=onceReplace(board,marker,marker+' hidden inert aria-hidden="true"')
 board=onceReplace(board,'<div class="hud-bottom">','<div class="hud-bottom" hidden inert aria-hidden="true">')
 const timeline=/^.*byId\("timeline"\)\.innerHTML=.*$/m
 if(!timeline.test(board))throw Error('Missing legacy local timeline')
 board=board.replace(timeline,'   byId("timeline").replaceChildren();')
 board=onceReplace(board,'<title>',`<style>.hud-bottom,#timeline{display:none!important}#arena:not([data-committed-seq]){visibility:hidden}#authoritative-side{font-size:12px}
 .game #arena .pet .identity.pvp-nameplate{display:flex;flex-direction:column;align-items:stretch;gap:2px;height:auto;min-height:0;
 width:clamp(54px,12vw,89px);padding:2px 3px;border:1px solid #9eb29478;background:#102723e8;border-radius:5px}
 .game #arena .side[data-pvp-relation=ally] .identity.pvp-nameplate{background:#0e3227ee;border-color:#67cc8a}
 .game #arena .side[data-pvp-relation=enemy] .identity.pvp-nameplate{background:#392020ee;border-color:#e98781}
 .game #arena .pet .pvp-nameplate-stack{display:flex;flex-direction:column;align-items:stretch;gap:1px}
 .game #arena .pet .pvp-nameplate-stack b{font-size:clamp(10px,2.65vw,13px);line-height:12px}
 .game #arena .pet .pvp-nameplate-stack progress{width:100%;height:5px;margin:0}
 .game #arena .pet .pvp-nameplate-stack .vital-bars{width:100%;height:8px;margin:0}
 .game #arena .pet .pvp-nameplate-stack .vital-bars progress{height:4px}
 .game #arena .pet .pvp-nameplate .hp{font-size:clamp(8px,2.5vw,11px)!important;line-height:11px}

 #arena-picker{position:fixed;z-index:200;width:min(212px,calc(100% - 8px));background:#162c28f5;color:#f4fff7;border:1px solid #c6a96c;border-radius:7px;padding:5px;box-shadow:0 4px 16px #0009}
 #arena-picker strong{display:block;font-size:.8rem}
 #arena-picker button{font-size:.76rem;margin:3px;padding:3px}
 #arena-picker .mojing-skill{display:inline-grid}
 #arena-picker .mojing-skill-icon{width:1rem;height:1rem;color:#2b5748}
 #arena-picker .mojing-skill small{color:#213d34}
 #arena .pet.arena-pick-ready .standee{outline:2px solid #76e9ff;outline-offset:-2px}
 #arena .pet.arena-pick-locked .standee{outline:2px solid #ff665b;outline-offset:-2px}
 #arena .pet.arena-pick-actor .standee{box-shadow:inset 0 -2px 0 #ffd26f}

@media(max-width:355px){
  .game #arena .side:not(.enemy) .pet:nth-child(2) .identity.pvp-nameplate{left:6px}
  .game #arena .side.enemy .pet:nth-child(2) .identity.pvp-nameplate{left:-6px}
 }
${textureCss}
${raw('./mojing-battle-picker.css')}
 </style><title>`)
 board=onceReplace(board,'墨境 · 六宠演练</h1>','墨境 · 真人战场回放</h1>')
 return onceReplace(board,scriptEnd,scriptEnd+'<script>\n'+inject+'\n'+scriptEnd)
}

const relay=`<script>
;(() => {
 const arena=document.getElementById('authoritative-arena');
 let busy=false;
 async function send(){
  if(busy||!arena.contentWindow)return;
  busy=true;
  try{const r=await fetch('/pvp/arena-state',{cache:'no-store'});
   if(r.ok)arena.contentWindow.postMessage(await r.json(),'*');
  }finally{busy=false;}
 }
 const poll=()=>send().catch(()=>{});
 arena.addEventListener('load',()=>{poll();if(typeof publishHumanPicker==='function')publishHumanPicker()});
 setInterval(poll,450);
})();
</script>`
const actionCardRules=Object.fromEntries(['hit','cleave','wave','heal','ward','bite','thorn','swoop'].map(move=>{
 const {cost,mode,offset,value}=resolveSixRound.moveRule(move)
 return [move,{cost,mode,offset,value}]
}))
export function renderHumanPvpArenaShell(){
 let shell=raw('./six-human-pvp.html')
 const component=raw('./mojing-battle-picker.js')+'\n'+raw('./six-human-pvp-action-cards.js')
 if(component.toLowerCase().includes(scriptEnd))throw Error('Invalid action card boundary')
 const begin=shell.indexOf(" el('controls').replaceChildren(...owned.map")
 const end=shell.indexOf('\n if(view.last){',begin)
 if(begin<0||end<=begin)throw Error('Unrecognized action selection markup')
 shell=shell.slice(0,begin)+' renderHumanPvpActionCards()'+shell.slice(end)
 shell=onceReplace(shell,'view.own.actions.length!==owned.length','view.own.actions.length!==owned.length||humanActionHasPending()')
 shell=onceReplace(shell,'<script>','<script>const humanActionRules='+JSON.stringify(actionCardRules)+';\n'+component+'\n')
 shell=onceReplace(shell,'<form id="controls"></form>','<details id="pvp-action-fallback"><summary>键盘操作列表与出手顺序</summary><form id="controls"></form></details>')
 const board='<section id="arena-panel" class="panel" aria-label="权威战场">' +
  '<iframe id="authoritative-arena" title="六宠权威战场" sandbox="allow-scripts" allow="autoplay" src="/pvp/arena"></iframe>' +
  '<small>点我方灵宠选技能，再点蓝色目标确认；红标是已选目标，提交本轮请点「确认本轮」。战场内音效可切换。</small></section>'
 shell=onceReplace(shell,'<section class="panel" aria-label="阵容和行动">',board+'<section class="panel" aria-label="阵容和行动">')
 shell=onceReplace(shell,'</style>',raw('./mojing-battle-picker.css')+`main{width:100%;max-width:none;min-width:0}.teams{display:none}
 #arena-panel{min-width:0}
 #authoritative-arena{display:block;border:0;width:100%;height:clamp(325px,54vh,515px)}
 .pvp-pet-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
 .pvp-pet-card{min-height:62px;text-align:left;padding:6px;font-size:.88rem;overflow-wrap:anywhere}
 .pvp-pet-card small{color:inherit;font-size:.8rem}.pvp-pet-card[aria-pressed=true],.pvp-action-buttons button[aria-pressed=true]{outline:2px solid #ffcf74;outline-offset:-2px}
 .pvp-action-buttons{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.pvp-action-buttons button{min-height:44px}.pvp-action-buttons button small{color:inherit}
 .pvp-action-buttons button[data-skill-kind="damage"]:not(:disabled){background:#f5d18d}
 .pvp-action-buttons button[data-skill-kind="group"]:not(:disabled){background:#ead7fb}
 .pvp-action-buttons button[data-skill-kind="shield"]:not(:disabled){background:#cdeaf1}
 .pvp-action-buttons button[data-skill-kind="heal"]:not(:disabled){background:#ccecbf}
 .pvp-own-order{border-top:1px solid #635a49;margin-top:8px;padding-top:6px}.pvp-own-order ol{margin:3px 0 4px;padding-left:1.45em}.pvp-own-order p,.pvp-own-order small{font-size:.85rem}.pvp-own-order [data-unsaved]{color:#ffdb98}
 #controls h3{font-size:1rem;margin:8px 0 3px}#controls p{font-size:.92rem;margin:3px 0}
 @media(min-width:900px){#authoritative-arena{height:clamp(440px,66vh,760px)}}
 main{padding-bottom:70px}#confirm{position:fixed;z-index:5;right:12px;bottom:max(12px,env(safe-area-inset-bottom));min-width:104px}
 </style>`)
 return onceReplace(shell,scriptEnd,scriptEnd+relay)
}

export function projectHumanArenaFrame(snapshot,selection){
 const scene=chooseHumanPvpMap({battleId:snapshot.battleId,season:selection?.season??HUMAN_PVP_FRIENDLY_SEASON,mapVersion:selection?.mapVersion}).id
 const known={
  damage:['actor','target','move','absorbed','loss','ko'],heal:['actor','target','move','amount'],shield:['actor','target','move','amount'],
  cancelled:['actor','move'],target_down:['actor','target','move'],
 }
 const sides=['player','enemy']
 const aliases=new Map(sides.flatMap((side,i)=>snapshot.state.pets.filter(p=>p.side===side).map((p,j)=>[p.id,(i?'right-':'left-')+(j+1)])))
 const events=snapshot.last?.events.flatMap(e=>{
  const fields=Object.hasOwn(known,e.kind)?known[e.kind]:null
  if(!fields||!aliases.has(e.actor)||(fields.includes('target')&&!aliases.has(e.target)))return []
  return [{kind:e.kind,...Object.fromEntries(fields.map(k=>[k,k==='actor'||k==='target'?aliases.get(e[k]):e[k]]))}]
 })
 return {type:'human-pvp-public-frame',scene,viewer:snapshot.side,seq:snapshot.seq,turn:snapshot.turn,outcome:snapshot.outcome,
  energy:snapshot.state.energy[snapshot.side],
  pets:snapshot.state.pets.map(({id,side,hp,max,shield})=>({id:aliases.get(id),side,hp,max,shield})),
  last:snapshot.last?{seq:snapshot.last.seq,turn:snapshot.last.turn,events}:null}
}

export function createHumanPvpArenaViews({singleMap=false}={}){
 const shell=renderHumanPvpArenaShell(), cache=new Map()
 let fallback
 const all=()=>fallback??=renderHumanPvpBoard()
 return {get board(){return all()},shell,project:projectHumanArenaFrame,
  ...(singleMap?{boardFor(binding){
   if(!binding?.battleId)return all()
   let scene
   try{scene=chooseHumanPvpMap({...binding,season:binding.season??HUMAN_PVP_FRIENDLY_SEASON}).id}
   catch{return all()}
   if(!cache.has(scene))cache.set(scene,renderHumanPvpBoard(scene))
   return cache.get(scene)
  }}:{})}
}

export async function startHumanPvpArena(options={}){
 return startHumanPvp({...options,arena:createHumanPvpArenaViews({singleMap:options.singleMap===true})})
}
