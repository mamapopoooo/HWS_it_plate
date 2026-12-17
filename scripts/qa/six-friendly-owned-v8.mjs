import {createHash} from 'node:crypto'
import { projectHumanArenaFrame, renderHumanPvpArenaShell, renderHumanPvpBoard } from './six-human-pvp-arena.mjs'

import {chooseHumanPvpMap,HUMAN_PVP_FRIENDLY_SEASON} from './six-human-pvp-map.mjs'

const slots=['p1','p2','p3','e1','e2','e3']
const key=/^[a-z0-9_-]{1,64}$/i
const label=/^[\p{L}\p{N} ·-]{1,24}$/u
const header={
 png:Buffer.from([137,80,78,71,13,10,26,10]),
 webp:Buffer.from('RIFF'),
}
function replaceOne(html,pattern,next){
 if([...html.matchAll(pattern)].length!==1)throw Error('Unexpected V8 template')
 return html.replace(pattern,()=>next)
}

// QA opt-in only. The host must bind displaySpecies from its own frozen, selected roster.
// This accepts an approved catalogue, never a client-supplied name, image URL or nickname.
export function createOwnedFriendlyV8Views({catalog,readPortrait}={}){
 if(!(catalog instanceof Map)||typeof readPortrait!=='function')throw Error('Owned V8 display catalogue required')
 // Store only public, unbound scene templates, never a composed page.
 const mapTemplates=new Map()
 let defaultBoard,shell
 function resolve(binding){
  const ids=binding?.displaySpecies
  if(!Array.isArray(ids)||ids.length!==6||ids.some(id=>typeof id!=='string'||!key.test(id)))return null
  const actors=actorsFor(binding)
  const rows=binding?.displayActors===undefined?ids.map(id=>catalog.get(id)):binding.frozenDisplay
  if(!actors||!Array.isArray(rows)||rows.length!==6)return null
  if(binding?.displayActors!==undefined&&rows.some((r,i)=>r?.actor!==actors[i]||typeof r.variant!=='string'||!/^[a-f0-9]{64}$/.test(r.variant)))return null
  if(rows.some(row=>!row||typeof row.name!=='string'||!label.test(row.name)||typeof row.art!=='string'||!key.test(row.art)))return null
  return rows
 }
 function actorsFor(binding){
  const standard=['player-1','player-2','player-3','enemy-1','enemy-2','enemy-3']
  if(binding?.displayActors===undefined)return slots.map((_,i)=>(i<3?'player':'enemy')+(i%3))
  return Array.isArray(binding.displayActors)&&binding.displayActors.join()===standard.join()?standard:null
 }
 function artFor(row,serialize=true){
  const img=readPortrait(row.variant??row.art), bytes=img?.bytes, sig=Object.hasOwn(header,img?.kind)?header[img.kind]:null
  if(!sig||!Buffer.isBuffer(bytes)||bytes.length<16||bytes.length>2_000_000||
    (row.variant&&createHash('sha256').update(bytes).digest('hex')!==row.variant)||!bytes.subarray(0,sig.length).equals(sig)||(img.kind==='webp'&&String(bytes.subarray(8,12))!=='WEBP'))
   return null
  if(!serialize)return true
  return {url:'data:image/'+img.kind+';base64,'+bytes.toString('base64'),mirror:false,sole:87,hover:2}
 }
 return {
  shellFor(binding){
   const rows=resolve(binding),actors=actorsFor(binding)
   if(!rows||!actors||rows.some(row=>!artFor(row)))return null
   shell??=renderHumanPvpArenaShell()
   const names=Object.fromEntries(rows.map(({name},i)=>[actors[i],name]))
   return replaceOne(shell,/^function label\(p\)\{[^\n]+\}$/gm,
    'const ownedPetLabels='+JSON.stringify(names)+';\nfunction label(p){return ownedPetLabels[p.id]??""}')
  },
  boardFor(binding){
   const rows=resolve(binding)
   if(!rows||!actorsFor(binding))return null
   const sprites=Object.fromEntries(rows.map((row,i)=>[slots[i],artFor(row)]))
   if(Object.values(sprites).some(art=>!art))return null
   let board
   if(binding.battleId===undefined)board=defaultBoard??=renderHumanPvpBoard()
   else{
    let scene
    try{scene=chooseHumanPvpMap({battleId:binding.battleId,mapVersion:binding.mapVersion,season:binding.season??HUMAN_PVP_FRIENDLY_SEASON}).id}
    catch{return null}
    if(!mapTemplates.has(scene))mapTemplates.set(scene,renderHumanPvpBoard(scene))
    board=mapTemplates.get(scene)
   }
   const baihuSlots=slots.filter((_,i)=>binding.displaySpecies[i]==='pet_baihu')
   board=replaceOne(board,/^\/\/ Runs only in the isolated V8 replay document\.[^\n]*$/gm,
    'window.mojingBaihuSlots='+JSON.stringify(baihuSlots)+';window.mojingZhuqueSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_zhuque'))+';window.mojingXuanwuSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_xuanwu'))+';window.mojingChiruSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_chiru'))+';window.mojingQinglongSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_qinglong'))+';window.mojingLuwuSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_luwu'))+';window.mojingYangyuSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_yangyu'))+';window.mojingYinyuSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_yinyu'))+';window.mojingYingzhaoSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_yingzhao'))+';window.mojingZhengSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_zheng'))+';window.mojingBifangSlots='+JSON.stringify(slots.filter((_,i)=>binding.displaySpecies[i]==='pet_bifang'))+';')
   const initial=rows.map(({name},i)=>[slots[i],name,80,80,40,'#E5DFC9','cat'])
   return replaceOne(replaceOne(board,/const initial=\[[\s\S]*?\];/g,'const initial='+JSON.stringify(initial)+';'),
    /^const sprites=.+;$/gm,'const sprites='+JSON.stringify(sprites)+';')
  },
  project(snapshot,binding){
   if(binding?.displayActors===undefined)return projectHumanArenaFrame(snapshot,binding)
   const actors=actorsFor(binding)
   const rows=resolve(binding)
   if(!actors||!rows||rows.some(row=>!artFor(row,false))||binding.battleId!==snapshot.battleId||snapshot.state.pets.length!==6)return null
   const pets=actors.map((id,i)=>snapshot.state.pets.find(p=>p.id===id&&p.side===(i<3?'player':'enemy')))
   if(pets.some(p=>!p))return null
   return projectHumanArenaFrame({...snapshot,state:{...snapshot.state,pets}},binding)
  }
 }
}
