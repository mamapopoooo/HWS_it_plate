import { closeSync,lstatSync,mkdirSync,openSync,realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { createStorySlice } from './pve-story-slice.mjs'

// Private Windows QA boundary, not an HTTP controller or a production-data adapter.
const appId=0x4d4f5041, version=2, marker='mojing-pve-first-clear-synthetic-v1'
const markerSchema='CREATE TABLE qa_pve_marker(marker TEXT PRIMARY KEY) STRICT'
const receiptSchema='CREATE TABLE qa_pve_receipts(account TEXT NOT NULL, stage TEXT NOT NULL, battle TEXT UNIQUE NOT NULL, p1 TEXT NOT NULL, p2 TEXT NOT NULL, p3 TEXT NOT NULL, coins INTEGER NOT NULL CHECK(coins>=0), xp INTEGER NOT NULL CHECK(xp>=0), PRIMARY KEY(account,stage)) STRICT'
const purchaseSchema='CREATE TABLE qa_pve_purchases(account TEXT NOT NULL, sku TEXT NOT NULL, receipt TEXT UNIQUE NOT NULL, price INTEGER NOT NULL CHECK(price>0), PRIMARY KEY(account,sku)) STRICT'
export const qaPveCollectible=Object.freeze({sku:'qa-kunlun-bookmark',title:'昆仑行记书签（测试）',price:60})
const roles=['offense','support','guard']
// The story engine is the trusted catalog. Its start() still evaluates prerequisites against this account's receipts.
const stages=new Set(createStorySlice().view().map.map(stage=>stage.id))
const qaId=x=>typeof x==='string'&&/^qa-[a-z0-9-]{1,60}$/.test(x)
const validSlot=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
const reject=code=>{throw Error('PVE_QA_'+code)}

function openFixture(slot){
 const folder=join(realpathSync(tmpdir()),'mojing-pve-first-clear-synthetic-v1')
 mkdirSync(folder,{recursive:true})
 if(realpathSync(folder)!==folder||lstatSync(folder).isSymbolicLink())return reject('STORE_UNAVAILABLE')
 const file=join(folder,slot+'.sqlite')
 let fresh=false
 try{const fd=openSync(file,'wx');closeSync(fd);fresh=true}catch(e){if(e.code!=='EEXIST')return reject('STORE_UNAVAILABLE')}
 const fileState=lstatSync(file)
 if(!fileState.isFile()||fileState.isSymbolicLink()||fileState.nlink!==1)return reject('STORE_UNAVAILABLE')
 const inspect=db=>{
  const schema=db.prepare("SELECT sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY name").all()
  const schemaVersion=db.prepare('PRAGMA user_version').get().user_version
  const expected=schemaVersion===1?[markerSchema,receiptSchema]:schemaVersion===version?[markerSchema,purchaseSchema,receiptSchema]:[]
  if(db.prepare('PRAGMA application_id').get().application_id!==appId||!expected.length||
     schema.length!==expected.length||schema.some((entry,i)=>entry.sql!==expected[i]))return reject('STORE_UNAVAILABLE')
  const marks=db.prepare('SELECT marker FROM qa_pve_marker').all()
  if(marks.length!==1||marks[0].marker!==marker)return reject('STORE_UNAVAILABLE')
  return schemaVersion
 }
 let db
 try{
  if(!fresh){
   const reader=new DatabaseSync(file,{readOnly:true})
   try{reader.exec('PRAGMA busy_timeout=5000; BEGIN');inspect(reader)}finally{reader.close()}
  }
  db=new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
  if(fresh){
   db.exec('PRAGMA application_id='+appId+'; PRAGMA user_version='+version+'; '+markerSchema+'; '+receiptSchema+'; '+purchaseSchema)
   db.prepare('INSERT INTO qa_pve_marker VALUES(?)').run(marker)
  }else if(inspect(db)===1){
   db.exec(purchaseSchema+'; PRAGMA user_version='+version)
  }
  if(inspect(db)!==version)return reject('STORE_UNAVAILABLE')
  db.exec('COMMIT')
  return db
 }catch{db?.close();return reject('STORE_UNAVAILABLE')}
}

export function openPveCandidate({enabled=false,slot,readMember,readPet}={}){
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||process.env.MOJING_PVE_FIRST_CLEAR_QA!=='1'||
    enabled!==true||!validSlot(slot)||typeof readMember!=='function'||typeof readPet!=='function')return reject('DISABLED')
 const db=openFixture(slot)
 const rooms=new Map()
 const list=db.prepare('SELECT stage,battle,p1,p2,p3,coins,xp FROM qa_pve_receipts WHERE account=? ORDER BY stage')
 const add=db.prepare('INSERT INTO qa_pve_receipts VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(account,stage) DO NOTHING')
 const rows=account=>list.all(account)
 const clears=account=>rows(account).map(r=>({stage:r.stage,coin:r.coins,xp:r.xp}))
 const purchased=db.prepare('SELECT sku,receipt,price FROM qa_pve_purchases WHERE account=? AND sku=?')
 const debit=db.prepare('INSERT INTO qa_pve_purchases VALUES(?,?,?,?)')
 const net=db.prepare('SELECT (SELECT COALESCE(SUM(coins),0) FROM qa_pve_receipts WHERE account=?)-(SELECT COALESCE(SUM(price),0) FROM qa_pve_purchases WHERE account=?) AS balance')
 const balance=account=>net.get(account,account).balance
 const purchaseReceipt=row=>({id:row.receipt,sku:row.sku,title:qaPveCollectible.title,price:row.price})
 function transact(begin,work){
  db.exec(begin)
  try{const out=work();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}
 }
 function grant(principal){
  if(!qaId(principal))return null
  const m=readMember(principal)
  if(m?.subject!==principal||m.role!=='student'||m.allowed!==true||!qaId(m.account)||!qaId(m.cohort)||
     !Number.isSafeInteger(m.generation)||m.generation<1)return null
  return {principal,account:m.account,cohort:m.cohort,generation:m.generation}
 }
 const active=principal=>grant(principal)??reject('ACCESS_DENIED')
 const owns=(account,id,role)=>{
  if(!qaId(id))return false
  const pet=readPet(id)
  return pet?.id===id&&pet.account===account&&pet.role===role&&pet.allowed===true
 }
 const eligible=bound=>{
  const current=grant(bound.principal)
  return current?.account===bound.account&&current.cohort===bound.cohort&&current.generation===bound.generation&&
   bound.party.every((id,i)=>owns(bound.account,id,roles[i]))
 }
 const receipt=(stage,battle,coins,xp,party)=>({id:'qa-pve:'+battle,stage,coins,xpPerPet:xp,participants:[...party]})
 function admit(principal,stage,party){
  const m=active(principal)
  if(!stages.has(stage)||!Array.isArray(party)||party.length!==3||new Set(party).size!==3||
     !party.every((id,i)=>owns(m.account,id,roles[i])))return reject('ADMISSION_DENIED')
  const prior=rooms.get(m.account)
  if(prior&&!prior.closed&&eligible(prior)&&!prior.game.view().room.result)return reject('ROOM_ACTIVE')
  const bound={...m,stage,party:[...party],battle:null,receipt:null,game:null,closed:false}
  // Only createStorySlice's internal win branch can call claim. No method accepts a result, participants or currency.
  bound.game=createStorySlice({
   read:()=>clears(bound.account),
   claim:award=>{
    if(!eligible(bound)||rooms.get(bound.account)!==bound||award.stage!==bound.stage){bound.closed=true;return false}
    const added=add.run(bound.account,bound.stage,bound.battle,...bound.party,award.coin,award.xp).changes===1
    if(added)bound.receipt=receipt(bound.stage,bound.battle,award.coin,award.xp,bound.party)
    return added
   },
  })
  const view=bound.game.start(stage)
  bound.battle=view.room.id
  rooms.set(m.account,bound)
  return {...view,coin:balance(m.account)}
 }
 function turn(principal,request){
  const m=active(principal), bound=rooms.get(m.account)
  if(!bound||bound.closed||bound.principal!==principal||!eligible(bound)||request?.id!==bound.battle)return reject('ROOM_UNAVAILABLE')
  if(!request||Object.keys(request).length!==3||!['id','round','choices'].every(k=>Object.hasOwn(request,k)))return reject('TURN_DENIED')
  bound.receipt=null
  const view=bound.game.turn(request)
  if(bound.closed)return reject('ROOM_UNAVAILABLE')
  return {...view,coin:balance(m.account),receipt:bound.receipt}
 }
 function catalog(principal){
  const m=active(principal)
  // Project the exact progression view used by start(), scoped to existing first-clear receipts.
  return createStorySlice({read:()=>clears(m.account)}).view().map.map(({id,label,unlocked,cleared})=>({id,label,unlocked,cleared}))
 }
 function resume(principal){
  const m=active(principal), bound=rooms.get(m.account)
  if(!bound||bound.closed||bound.principal!==principal||!eligible(bound))return null
  return {...bound.game.view(),coin:balance(m.account)}
 }
 function purchase(principal,sku){
  const actor=active(principal)
  if(sku!==qaPveCollectible.sku)return reject('UNKNOWN_COLLECTIBLE')
  // Both the credit and debit sides are read from this database under one write lock.
  return transact('BEGIN IMMEDIATE',()=>{
   const current=grant(principal)
   if(current?.account!==actor.account||current.cohort!==actor.cohort||current.generation!==actor.generation)return reject('ACCESS_DENIED')
   const owned=purchased.get(actor.account,sku)
   const available=balance(actor.account)
   if(owned)return {status:'owned',charged:0,spiritCoins:available,receipt:purchaseReceipt(owned)}
   if(available<qaPveCollectible.price)return {status:'insufficient',charged:0,spiritCoins:available,receipt:null}
   const row={sku,receipt:'qa-pve-collectible:'+randomUUID(),price:qaPveCollectible.price}
   debit.run(actor.account,sku,row.receipt,row.price)
   return {status:'purchased',charged:row.price,spiritCoins:balance(actor.account),receipt:purchaseReceipt(row)}
  })
 }
 function summary(principal){
  const m=active(principal)
  return transact('BEGIN',()=>{
   const receipts=rows(m.account).map(r=>receipt(r.stage,r.battle,r.coins,r.xp,[r.p1,r.p2,r.p3]))
   const petXp={}
   for(const r of receipts)for(const pet of r.participants)petXp[pet]=(petXp[pet]??0)+r.xpPerPet
   const item=purchased.get(m.account,qaPveCollectible.sku)
   return {spiritCoins:balance(m.account),petXp,receipts,collectibles:item?[purchaseReceipt(item)]:[]}
  })
 }
 return {admit,catalog,resume,turn,purchase,summary,close:()=>db.close()}
}
