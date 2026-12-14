import { closeSync, lstatSync, mkdirSync, openSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const appId=0x4d4f5056, version=2
const fixture='mojing-standalone-story-qa-v1'
const v1Schema="CREATE TABLE qa_story_progress(fixture TEXT PRIMARY KEY, cleared INTEGER NOT NULL CHECK(cleared>=0)) STRICT"
const identitySchema='CREATE TABLE qa_story_identity(fixture TEXT PRIMARY KEY) STRICT'
const receiptSchema='CREATE TABLE qa_story_receipts(stage TEXT PRIMARY KEY, coin INTEGER NOT NULL CHECK(coin>=0), xp INTEGER NOT NULL CHECK(xp>=0)) STRICT'
// Frozen at the original v1 release. Never look these rewards up in a new chapter map.
const v1Receipts=[['story-1',10,15],['story-boss',20,30],['tower-1',5,15]]
const invalid=()=>new Error('INVALID_STORY_SAVE')
const receiptValid=({stage,coin,xp})=>typeof stage==='string'&&/^[a-z0-9-]{1,64}$/.test(stage)&&
 [coin,xp].every(amount=>Number.isSafeInteger(amount)&&amount>=0&&amount<=100000)
function inspectStorySave(db){
 if(db.prepare('PRAGMA application_id').get().application_id!==appId)throw invalid()
 const current=db.prepare('PRAGMA user_version').get().user_version
 const schemas=db.prepare('SELECT sql FROM sqlite_schema WHERE name NOT GLOB ? ORDER BY name').all('sqlite_*').map(x=>x.sql)
 if(current===1&&schemas.length===1&&schemas[0]===v1Schema){
  const rows=db.prepare('SELECT fixture,cleared FROM qa_story_progress').all()
  if(rows.length!==1||rows[0].fixture!==fixture||!Number.isSafeInteger(rows[0].cleared)||
     rows[0].cleared<0||rows[0].cleared>v1Receipts.length)throw invalid()
  return {version:1,cleared:rows[0].cleared}
 }
 if(current!==version||schemas.length!==2||schemas[0]!==identitySchema||schemas[1]!==receiptSchema)throw invalid()
 const rows=db.prepare('SELECT fixture FROM qa_story_identity').all()
 if(rows.length!==1||rows[0].fixture!==fixture)throw invalid()
 const receipts=db.prepare('SELECT stage,coin,xp FROM qa_story_receipts ORDER BY stage').all()
 if(!receipts.every(receiptValid))throw invalid()
 return {version, receipts}
}
function createTables(db){
 db.exec(identitySchema+'; '+receiptSchema)
 db.prepare('INSERT INTO qa_story_identity VALUES(?)').run(fixture)
}
export const validStorySlot=slot=>typeof slot==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(slot)
export function openStorySave(slot){
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||!validStorySlot(slot))throw invalid()
 const folder=join(realpathSync(tmpdir()),'mojing-pve-story-qa-v1')
 mkdirSync(folder,{recursive:true})
 if(realpathSync(folder)!==folder||lstatSync(folder).isSymbolicLink())throw invalid()
 const path=join(folder,slot+'.sqlite')
 let fresh=false
 try{const fd=openSync(path,'wx');closeSync(fd);fresh=true}catch(e){if(e.code!=='EEXIST')throw invalid()}
 const metadata=lstatSync(path)
 if(!metadata.isFile()||metadata.isSymbolicLink()||metadata.nlink!==1)throw invalid()
 let db
 try{
  if(!fresh){
   const inspect=new DatabaseSync(path,{readOnly:true})
   try{inspect.exec('PRAGMA busy_timeout=5000; BEGIN');inspectStorySave(inspect)}finally{inspect.close()}
  }
  db=new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
  if(fresh){
   db.exec('PRAGMA application_id='+appId+'; PRAGMA user_version='+version)
   createTables(db)
  }else{
   const observed=inspectStorySave(db)
   if(observed.version===1){
    createTables(db)
    const insert=db.prepare('INSERT INTO qa_story_receipts VALUES(?,?,?)')
    for(const receipt of v1Receipts.slice(0,observed.cleared))insert.run(...receipt)
    db.exec('DROP TABLE qa_story_progress; PRAGMA user_version='+version)
   }
  }
  inspectStorySave(db)
  db.exec('COMMIT')
  const scan=db.prepare('SELECT stage,coin,xp FROM qa_story_receipts ORDER BY stage')
  const add=db.prepare('INSERT INTO qa_story_receipts VALUES(?,?,?) ON CONFLICT(stage) DO NOTHING')
  return {read:()=>scan.all(), claim(receipt){
   if(!receiptValid(receipt))throw invalid()
   return add.run(receipt.stage,receipt.coin,receipt.xp).changes===1
  }, close:()=>db.close()}
 }catch{db?.close();throw invalid()}
}
