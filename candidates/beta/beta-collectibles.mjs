// Unmounted. Coordinator supplies a verified beta ID, catalogue and its own grant key.
import DB from 'better-sqlite3'
import {isAbsolute,basename} from 'node:path'
const code=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v)
export function openBetaCollectibles({file,catalog,enabled=false}={}){
 if(enabled!==true)return null
 if(typeof file!=='string'||!isAbsolute(file)||basename(file)!=='mojing-beta.sqlite')throw Error('Dedicated beta DB required')
 if(!(catalog?.pet instanceof Set)||!(catalog?.skin instanceof Set))throw Error('Beta catalogue required')
 const db=new DB(file,{fileMustExist:true})
 try{
  if(db.pragma('application_id',{simple:true})!==0x4d4a4231||!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='beta_account' AND type='table'").get())throw Error('Not the beta account schema')
  db.pragma('foreign_keys = ON')
  db.transaction(()=>db.exec(`CREATE TABLE IF NOT EXISTS beta_collectible (owner TEXT NOT NULL REFERENCES beta_account(id), kind TEXT NOT NULL CHECK (kind IN ('pet','skin')), item TEXT NOT NULL, PRIMARY KEY(owner,kind,item));
  CREATE TABLE IF NOT EXISTS beta_grant_receipt (owner TEXT NOT NULL REFERENCES beta_account(id), grant_key TEXT NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY(owner,grant_key), FOREIGN KEY(owner,kind,item) REFERENCES beta_collectible(owner,kind,item));`))()
  const exists=db.prepare('SELECT 1 FROM beta_account WHERE id=?')
  const contents=db.prepare('SELECT kind,item FROM beta_collectible WHERE owner=? ORDER BY kind,item')
  const receipt=db.prepare('SELECT kind,item FROM beta_grant_receipt WHERE owner=? AND grant_key=?')
  const assign=db.prepare('INSERT OR IGNORE INTO beta_collectible VALUES (?,?,?)')
  const record=db.prepare('INSERT INTO beta_grant_receipt VALUES (?,?,?,?)')
  const grant=db.transaction(({owner,grantKey,kind,item})=>{
   if(!code(owner)||!exists.get(owner)||!code(grantKey)||!code(item)||(kind!=='pet'&&kind!=='skin')||!catalog[kind].has(item))throw Error('Invalid beta grant')
   const prior=receipt.get(owner,grantKey)
   if(prior){if(prior.kind!==kind||prior.item!==item)throw Error('Conflicting beta grant');return {status:'already-granted'}}
   const added=assign.run(owner,kind,item).changes===1
   record.run(owner,grantKey,kind,item)
   return {status:added?'granted':'already-owned'}
  })
  return {read:owner=>code(owner)&&exists.get(owner)?contents.all(owner):null,grant:value=>grant.immediate(value),close:()=>db.close()}
 }catch(error){db.close();throw error}
}
