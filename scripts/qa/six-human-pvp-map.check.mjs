import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { chooseHumanPvpMap, humanPvpMapCatalog, HUMAN_PVP_MAP_V1, HUMAN_PVP_FRIENDLY_SEASON } from './six-human-pvp-map.mjs'

assert.equal(process.platform,'win32')
const key=(i,season='QA-map-season')=>({battleId:'0be1d202-7fae-46c0-b829-'+i.toString(16).padStart(12,'0'),season,mapVersion:HUMAN_PVP_MAP_V1})
const fixtureFile='pvp-map-admission-fixture.json'
const args=process.argv.slice(2)
if(args[0]==='--resume'){
 const records=JSON.parse(readFileSync(fixtureFile,'utf8'))
 console.log(JSON.stringify(records.map(chooseHumanPvpMap)))
}else{
 const catalog=humanPvpMapCatalog()
 assert.deepEqual(catalog.map(x=>x.id),['kunlun-court','zhange-stonefield','guanshan-terrace'])
 for(const map of catalog){
  assert(Object.isFrozen(map))
  assert.deepEqual(Object.keys(map),['id','label','asset'])
  const webp=readFileSync(new URL('./pve-art/'+map.asset,import.meta.url))
  assert.equal(webp.subarray(8,12).toString('ascii'),'WEBP')
 }
 assert(Object.isFrozen(catalog))
 const season=key(42)
 const original=chooseHumanPvpMap(season)
 // No account, roster, client map or viewer side participates in the assignment.
 for(const view of ['player','enemy']){
  const metadata={...season,viewer:view,arenaId:'client-untrusted-display',seed:13,
   get account(){throw Error('Cannot read account')},get roster(){throw Error('Cannot read roster')}}
  assert.equal(chooseHumanPvpMap(metadata),original)
 }
 assert.deepEqual(Object.keys(original),['id','label','asset'])
 assert.equal(chooseHumanPvpMap({battleId:season.battleId,season:season.season}),original,'existing v1 room with no catalog key')
 assert.throws(()=>chooseHumanPvpMap({battleId:'nonserver-room',season:season.season}),/admission required/)
 assert.throws(()=>chooseHumanPvpMap({battleId:season.battleId}),/admission required/)
 assert.throws(()=>chooseHumanPvpMap({...season,mapVersion:'unknown-v2'}),/Unsupported/)
 assert(new Set(Array.from({length:12},(_,i)=>chooseHumanPvpMap(key(42,'QA-season-'+i)).id)).size>1)
 assert(catalog.includes(chooseHumanPvpMap({battleId:randomUUID(),season:HUMAN_PVP_FRIENDLY_SEASON})))

 const sample=Array.from({length:240},(_,i)=>key(i+1))
 const bins=new Map(catalog.map(x=>[x.id,0]))
 for(const entry of sample){const id=chooseHumanPvpMap(entry).id;bins.set(id,bins.get(id)+1)}
 assert.equal(bins.size,3)
 assert([...bins.values()].every(n=>n>=50&&n<=110),'all three maps participate in fixed new-room sample')
 assert.deepEqual(chooseHumanPvpMap(key(42)),original,'new admissions do not change old matches')
 const workspace=mkdtempSync(join(tmpdir(),'mojing-pvp-maps-'))
 const sameRoomRecords=[key(42),key(42,HUMAN_PVP_FRIENDLY_SEASON),key(43),key(44)]
 const path=join(workspace,fixtureFile)
 try{
  writeFileSync(path,JSON.stringify(sameRoomRecords),{flag:'wx'})
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--resume'],{cwd:workspace,encoding:'utf8',windowsHide:true,timeout:10000})
  assert.equal(child.status,0,child.stderr)
  assert.deepEqual(JSON.parse(child.stdout),sameRoomRecords.map(chooseHumanPvpMap))
 }finally{unlinkSync(path);rmdirSync(workspace)}
 console.log(JSON.stringify({windows:true,validatedBothPerspectives:true,independentProcess:true,sampleRooms:sample.length,counts:Object.fromEntries(bins),combatChanges:false,httpChanges:false}))
}
