import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createOwnedFriendlyV8Views } from './six-friendly-owned-v8.mjs'
import { startFriendlyPvp } from './six-friendly-invites.mjs'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
process.env.NODE_ENV='development'
const slots=['fixture-1','fixture-2','fixture-3','fixture-4','fixture-5','fixture-6']
const catalogue=new Map(slots.map((id,i)=>[id,{name:'Fixture Pet '+(i+1),art:'art-'+(i+1)}]))
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jBP8AAAAASUVORK5CYII=','base64')
const artReads=new Set()
const approvedArt=id=>{artReads.add(id);return {kind:'png',bytes:png}}
const arena=createOwnedFriendlyV8Views({catalog:catalogue,readPortrait:approvedArt})
assert.equal(arena.shellFor({displaySpecies:slots.slice(1)}),null)
const unknown=createOwnedFriendlyV8Views({catalog:catalogue,readPortrait:()=>({kind:'svg+xml',bytes:png})})
assert.equal(unknown.boardFor({displaySpecies:slots}),null)
const htmlLike=new Map(catalogue)
htmlLike.set(slots[0],{name:'<untrusted>',art:'art-1'})
assert.equal(createOwnedFriendlyV8Views({catalog:htmlLike,readPortrait:approvedArt}).shellFor({displaySpecies:slots}),null)

for(const mode of ['owned','missing','legacy']){
 const directory=mkdtempSync(join(tmpdir(),'mojing-owned-v8-route-'))
 const sessions=new Map(['A','B'].map(id=>['synthetic='+randomUUID(),id]))
 const cookie=id=>[...sessions].find(pair=>pair[1]===id)?.[0]
 const conf={
  enabled:true,directory,lookupAccount:cookie=>sessions.get(cookie)??null,
  lookupTarget:(actor,code)=>actor==='A'&&code==='QA-INVITE-PROOF'?'B':null,
  ...(mode==='legacy'?{}:{arena,prepareRoster:()=>({
   pets:['player','enemy'].flatMap(side=>[0,1,2].map(i=>({id:side+i,side,hp:80,max:80,shield:0,speed:40,skills:['hit']}))),
   energy:{player:45,enemy:45},
   ...(mode==='owned'?{ownedV8Species:slots}:{}),
  })}),
 }
 let host
 const get=(id,path,body)=>fetch(host.origin+path,{
  headers:{...(id?{Cookie:cookie(id)}:{}),...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{method:'POST',body:JSON.stringify(body)}:{}),
 })
 async function recheck(){
  for(const id of ['A','B']){
   const shell=await get(id,'/pvp'), board=await get(id,'/pvp/arena')
   assert.equal(shell.status,200);assert.equal(board.status,200)
   assert.match(board.headers.get('content-security-policy'),/img-src data:/)
   const s=await shell.text(),b=await board.text()
   for(const {name} of catalogue.values()){assert.ok(s.includes(name));assert.ok(b.includes(name))}
   assert.equal((b.match(/data:image\/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB/g)??[]).length,6)
   const frame=await (await get(id,'/pvp/arena-state')).json()
   assert.equal(frame.viewer,id==='A'?'player':'enemy')
   assert.equal(frame.pets.length,6)
   assert.doesNotMatch(JSON.stringify(frame),/ownedV8Species|Fixture Pet|synthetic=/)
  }
 }
 try{
  host=await startFriendlyPvp(conf)
  assert.equal((await get(null,'/pvp/arena')).status,401)
  assert.equal((await get('A','/pvp')).status,404)
  const send=await get('A','/friendly/invite',{recipientCode:'QA-INVITE-PROOF'});assert.equal(send.status,201)
  const joinResponse=await get('B','/friendly/accept',{inviteId:(await send.json()).inviteId})
  assert.equal(joinResponse.status,200)
  if(mode==='owned'){
   await recheck();assert.deepEqual([...artReads].sort(),[1,2,3,4,5,6].map(i=>'art-'+i))
   await host.close();host=await startFriendlyPvp(conf)
   await recheck()
  }else if(mode==='missing'){
   assert.equal((await get('A','/pvp')).status,503)
   assert.equal((await get('B','/pvp/arena')).status,503)
  }else{
   const old=await get('A','/pvp')
   assert.equal(old.status,200);assert.doesNotMatch(await old.text(),/ownedPetLabels/)
   assert.equal((await get('A','/pvp/arena')).status,404)
  }
  console.log('PASS '+mode+' actual QA route: authorized/fail-closed/legacy contract preserved')
 }finally{
  await host?.close()
  for(const name of readdirSync(directory)){
   assert.match(name,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/)
   unlinkSync(join(directory,name))
  }
  rmdirSync(directory)
 }
}
