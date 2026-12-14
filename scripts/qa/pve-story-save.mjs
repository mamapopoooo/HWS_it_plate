import { closeSync, lstatSync, mkdirSync, openSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const appId=0x4d4f5056, version=1
const fixture='mojing-standalone-story-qa-v1'
const schema="CREATE TABLE qa_story_progress(fixture TEXT PRIMARY KEY, cleared INTEGER NOT NULL CHECK(cleared>=0)) STRICT"
const invalid=()=>new Error('INVALID_STORY_SAVE')
export const validStorySlot=slot=>typeof slot==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(slot)
export function openStorySave(slot,maxStages){
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||!validStorySlot(slot))throw invalid()
 const folder=join(realpathSync(tmpdir()),'mojing-pve-story-qa-v1')
 mkdirSync(folder,{recursive:true})
 if(realpathSync(folder)!==folder||lstatSync(folder).isSymbolicLink())throw invalid()
 const path=join(folder,slot+'.sqlite')
 let fresh=false
 try{const fd=openSync(path,'wx');closeSync(fd);fresh=true}catch(e){if(e.code!=='EEXIST')throw invalid()}
 const metadata=lstatSync(path)
 if(!metadata.isFile()||metadata.isSymbolicLink()||metadata.nlink!==1)throw invalid()
 function reviewedRead(db){
  if(db.prepare('PRAGMA application_id').get().application_id!==appId||
     db.prepare('PRAGMA user_version').get().user_version!==version||
     db.prepare('SELECT name,sql FROM sqlite_schema WHERE name NOT GLOB ?').all('sqlite_*').length!==1||
     db.prepare('SELECT sql FROM sqlite_schema WHERE name=?').get('qa_story_progress')?.sql!==schema)throw invalid()
  const count=db.prepare('SELECT fixture,cleared FROM qa_story_progress')
  return ()=>{
   const rows=count.all()
   if(rows.length!==1||rows[0].fixture!==fixture||!Number.isSafeInteger(rows[0].cleared)||rows[0].cleared<0||rows[0].cleared>maxStages)throw invalid()
   return rows[0].cleared
  }
 }
 let db
 try{
  if(!fresh){
   const inspect=new DatabaseSync(path,{readOnly:true})
   try{reviewedRead(inspect)()}finally{inspect.close()}
  }
  db=new DatabaseSync(path)
  if(fresh)db.exec('BEGIN; PRAGMA application_id='+appId+'; PRAGMA user_version='+version+'; '+schema+"; INSERT INTO qa_story_progress VALUES('"+fixture+"',0); COMMIT;")
  db.exec('PRAGMA busy_timeout=5000')
  const read=reviewedRead(db)
  read()
  const update=db.prepare('UPDATE qa_story_progress SET cleared=? WHERE fixture=? AND cleared=?')
  return {read, advance(n){
   // Single statement; two Windows processes racing for the same clear cannot both award it.
   if(!Number.isSafeInteger(n)||n<1||n>maxStages)throw invalid()
   return update.run(n,fixture,n-1).changes===1
  }, close:()=>db.close()}
 }catch{db?.close();throw invalid()}
}
