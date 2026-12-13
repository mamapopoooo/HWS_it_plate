import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import Database from 'better-sqlite3'
import {openMatchedHumanPvp} from './six-human-match-host.mjs'
import {openSupportLoadoutQa} from './six-human-support-persistence.mjs'

assert.equal(process.platform,'win32')
const [,script,phase,root,battle,deadline]=process.argv
const engine=fileURLToPath(new URL('./verify-pve-terminal-growth.mjs',import.meta.url))
if(!phase){
 const dir=mkdtempSync(join(tmpdir(),'mojing-synthetic-support-loadout-'))
 const run=(...args)=>{
  const p=spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:20000,windowsHide:true,
   env:{SYSTEMROOT:process.env.SYSTEMROOT,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'development'}})
  if(p.status!==0)throw Error(p.stderr||p.error?.message||'Windows worker failed')
  return JSON.parse(p.stdout)
 }
 try{
  const first=run('source',dir)
  const next=run('restore',dir,first.battleId,String(first.deadline))
  assert.notEqual(first.pid,next.pid);assert.equal(next.ok,true)
  console.log('PASS two Windows processes: verified-first-clear support slot persists; old admission and room stay on heal; next admission and room use ward; no rewards')
 }finally{
  for(const f of readdirSync(dir))unlinkSync(join(dir,f));rmdirSync(dir)
 }
}else{
 assert(['source','restore'].includes(phase))
 const actual=JSON.parse(execFileSync(process.execPath,[engine,'--loadout-proof-json'],{encoding:'utf8'}))
 const a=actual.support.account, b='qa-support-locked', support=actual.support.id, locked=b+'-support'
 let authorized=true
 const own=(account,pet)=>account===a&&pet===support?actual.support:
  account===b&&pet===locked?{account:b,id:locked,role:'support'}:null
 const evidence=(account,pet)=>authorized&&account===a&&pet===support?actual.receipt:null
 const stores=openSupportLoadoutQa({enabled:true,directory:root,readOwnedSupport:own,readFirstClear:evidence})
 const queueDb=new Database(join(root,'queue.sqlite'))
 const team=actor=>[actor+'-attack',actor===a?support:locked,actor+'-guard']
 const lookup=(account,ids)=>{
  if(![a,b].includes(account)||JSON.stringify(ids)!==JSON.stringify(team(account)))return null
  const slot=stores.read(account,ids[1]);if(!slot.ok)return null
  return {season:'qa-season',band:'DIAMOND',rank:2200,ruleVersion:'qa-rule',
   pets:ids.map((id,i)=>({id,template:'qa-pet-'+i,profileVersion:'qa-v1',hp:1000,speed:50-i,
    skills:i===1?['hit',slot.move]:['hit']}))}
 }
 const host=openMatchedHumanPvp({enabled:true,db:queueDb,lookup,directory:root})
 const insight=()=>host.snapshot(a).value
 const roomSkills=s=>s.state.pets.find(x=>x.id===s.side+'1').skills
 const admission=id=>JSON.parse(queueDb.prepare('SELECT room FROM six_human_admission WHERE battle=?').pluck().get(id))
 const admissionSkills=(room,who)=>(room.player.account===who?room.player:room.enemy).pets.find(x=>x.id===support).skills
 const newRoom=()=>{
  assert.equal(host.join(a,{teamPetIds:team(a)}).status,'waiting')
  const other=host.join(b,{teamPetIds:team(b)})
  assert.equal(other.status,'matched');return other.battleId
 }
 const set=(who,petId,move)=>stores.equip(who,{petId,move})
 const inspect=new Database(join(root,'loadout.sqlite'),{readonly:true,fileMustExist:true})
 try{
  const count=()=>inspect.prepare('SELECT count(*) FROM qa_support_selections').pluck().get()
  if(phase==='source'){
   assert.equal(count(),0)
   assert.deepEqual(stores.read(a,support),{ok:true,move:'heal',unlocked:true})
   assert.deepEqual(stores.read(b,locked),{ok:true,move:'heal',unlocked:false})
   assert.equal(set(b,support,'ward').code,'SUPPORT_NOT_OWNED')
   for(const move of ['heal','ward'])assert.equal(set(b,locked,move).code,'FIRST_CLEAR_REQUIRED')
   assert.equal(stores.equip(a,{petId:support,move:'ward',receipt:actual.receipt}).code,'INVALID_INPUT')
   assert.equal(count(),0)
   const existing=newRoom(), first=insight()
   assert.equal(first.battleId,existing);assert.deepEqual(roomSkills(first),['hit','heal'])
   assert.deepEqual(set(a,support,'ward'),{ok:true,move:'ward',unlocked:true})
   assert.equal(count(),1);assert.deepEqual(roomSkills(insight()),['hit','heal'])
   assert.deepEqual(admissionSkills(admission(existing),a),['hit','heal'])
   console.log(JSON.stringify({pid:process.pid,battleId:existing,deadline:first.deadline}))
  }else{
   assert.equal(count(),1);assert.deepEqual(stores.read(a,support),{ok:true,move:'ward',unlocked:true})
   assert.equal(insight().battleId,battle);assert.equal(insight().deadline,Number(deadline))
   assert.deepEqual(roomSkills(insight()),['hit','heal'])
   authorized=false
   assert.deepEqual(stores.read(a,support),{ok:true,move:'heal',unlocked:false})
   assert.equal(set(a,support,'heal').code,'FIRST_CLEAR_REQUIRED')
   assert.equal(inspect.prepare('SELECT move FROM qa_support_selections').pluck().get(),'ward')
   authorized=true
   assert.equal(host.leave(a,battle).value.code,'ROOM_STILL_ACTIVE')
   for(let i=1;i<=12;i++){
    for(const owner of [a,b]){
     const info=host.snapshot(owner).value;assert.equal(info.turn,i)
     const target=info.state.pets.find(p=>p.side!==info.side&&p.hp>0).id
     const actions=info.state.pets.filter(p=>p.side===info.side&&p.hp>0).map(p=>({actor:p.id,move:'hit',target}))
     const saved=host.draft(owner,{battleId:battle,turn:i,revision:info.own.revision,actions})
     assert.equal(saved.status,200)
     assert.equal(host.confirm(owner,{battleId:battle,turn:i,revision:saved.value.revision,requestId:'test-'+i}).status,200)
    }
   }
   assert(insight().outcome)
   assert.equal(host.leave(a,battle).status,200);assert.equal(host.leave(b,battle).status,200)
   const next=newRoom();assert.notEqual(next,battle)
   assert.deepEqual(roomSkills(insight()),['hit','ward'])
   assert.deepEqual(admissionSkills(admission(next),a),['hit','ward'])
   assert.deepEqual(admissionSkills(admission(battle),a),['hit','heal'])
   assert.equal(inspect.prepare('SELECT count(*) FROM sqlite_master WHERE type=?').pluck().get('table'),1)
   const mode=process.env.NODE_ENV;process.env.NODE_ENV='production'
   try{assert.throws(()=>openSupportLoadoutQa({enabled:true,directory:root,readOwnedSupport:own,readFirstClear:evidence}),/disabled/)}
   finally{process.env.NODE_ENV=mode}
   console.log(JSON.stringify({pid:process.pid,ok:true}))
  }
 }finally{inspect.close();host.close();queueDb.close();stores.close()}
}
