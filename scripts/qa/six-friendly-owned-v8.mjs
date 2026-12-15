import { projectHumanArenaFrame, renderHumanPvpArenaShell, renderHumanPvpBoard } from './six-human-pvp-arena.mjs'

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
 let board,shell
 function resolve(binding){
  const ids=binding?.displaySpecies
  if(!Array.isArray(ids)||ids.length!==6||ids.some(id=>typeof id!=='string'||!key.test(id)))return null
  const rows=ids.map(id=>catalog.get(id))
  if(rows.some(row=>!row||typeof row.name!=='string'||!label.test(row.name)||typeof row.art!=='string'||!key.test(row.art)))return null
  return rows
 }
 function artFor(row){
  const img=readPortrait(row.art), bytes=img?.bytes, sig=Object.hasOwn(header,img?.kind)?header[img.kind]:null
  if(!sig||!Buffer.isBuffer(bytes)||bytes.length<16||bytes.length>2_000_000||
    !bytes.subarray(0,sig.length).equals(sig)||(img.kind==='webp'&&String(bytes.subarray(8,12))!=='WEBP'))
   return null
  return {url:'data:image/'+img.kind+';base64,'+bytes.toString('base64'),mirror:false,sole:87,hover:2}
 }
 return {
  shellFor(binding){
   const rows=resolve(binding)
   if(!rows||rows.some(row=>!artFor(row)))return null
   shell??=renderHumanPvpArenaShell()
   const names=Object.fromEntries(rows.map(({name},i)=>[(i<3?'player':'enemy')+(i%3),name]))
   return replaceOne(shell,/^function label\(p\)\{[^\n]+\}$/gm,
    'const ownedPetLabels='+JSON.stringify(names)+';\nfunction label(p){return ownedPetLabels[p.id]??""}')
  },
  boardFor(binding){
   const rows=resolve(binding)
   if(!rows)return null
   const sprites=Object.fromEntries(rows.map((row,i)=>[slots[i],artFor(row)]))
   if(Object.values(sprites).some(art=>!art))return null
   board??=renderHumanPvpBoard()
   const initial=rows.map(({name},i)=>[slots[i],name,80,80,40,'#E5DFC9','cat'])
   return replaceOne(replaceOne(board,/const initial=\[[\s\S]*?\];/g,'const initial='+JSON.stringify(initial)+';'),
    /^const sprites=.+;$/gm,'const sprites='+JSON.stringify(sprites)+';')
  },
  project:projectHumanArenaFrame,
 }
}
