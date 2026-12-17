// Cold snapshot only: caller must first stop the isolated beta process and keep it stopped.
import DB from 'better-sqlite3'
import {randomBytes,constants,publicEncrypt,privateDecrypt,createCipheriv,createDecipheriv} from 'node:crypto'
import {readdirSync,lstatSync,mkdirSync,readFileSync,writeFileSync,statSync} from 'node:fs'
import {basename,isAbsolute,join} from 'node:path'
const id='mojing-beta-cold-v1', aad=Buffer.from(id), done='.restore-complete'
const limit=32*1024*1024, accounts='mojing-beta.sqlite', invites='invites.sqlite'
const room=/^room-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.sqlite$/
const rsa=key=>({key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256',oaepLabel:aad})
function checkDir(path){
 if(!isAbsolute(path)||basename(path)!=='mojing-beta-data')throw Error('Use a dedicated mojing-beta-data directory')
}
function valid(name){return name===accounts||name===invites||room.test(name)}
function checkNames(names){
 if(names.length>350||new Set(names).size!==names.length||!names.includes(accounts)||!names.every(valid)||(!names.includes(invites)&&names.some(n=>room.test(n))))throw Error('Unexpected beta store set')
}
function checkSchema(db,name){
 const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all()
 const inviteAllowed=['friendly_admissions','friendly_invites','friendly_map_versions','friendly_rosters','friendly_sender_rosters']
 const correct=name===accounts
  ?['beta_account','beta_account,beta_collectible,beta_grant_receipt','beta_account,beta_reentry_receipt','beta_account,beta_collectible,beta_grant_receipt,beta_reentry_receipt'].includes(tables.join(','))&&db.pragma('application_id',{simple:true})===0x4d4a4231
  :name===invites
   ?inviteAllowed.slice(0,3).every(t=>tables.includes(t))&&tables.every(t=>inviteAllowed.includes(t))
   :tables.join(',')==='room,round_commits'
 if(!correct||db.pragma('quick_check',{simple:true})!=='ok')throw Error('Unexpected beta schema')
}
export function archiveBetaCold({source,archive,publicKey,stopped=false}){
 if(stopped!==true)throw Error('Stop the beta process first')
 checkDir(source)
 const dir=lstatSync(source)
 if(!dir.isDirectory()||dir.isSymbolicLink())throw Error('Unexpected beta directory')
 const stored=readdirSync(source,{withFileTypes:true})
 if(stored.some(e=>e.name===done))verifyBetaRestore(source)
 const entries=stored.filter(e=>e.name!==done)
 if(entries.some(e=>!e.isFile()||e.isSymbolicLink()))throw Error('Unexpected beta source entry')
 checkNames(entries.map(e=>e.name))
 let size=0
 const files=entries.sort((a,b)=>a.name.localeCompare(b.name)).map(({name})=>{
  const path=join(source,name)
  size+=statSync(path).size
  if(size>limit)throw Error('Beta backup too large')
  const db=new DB(path,{readonly:true,fileMustExist:true})
  try{checkSchema(db,name);return {name,bytes:db.serialize().toString('base64')}}
  finally{db.close()}
 })
 const key=randomBytes(32),iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv)
 try{
  c.setAAD(aad)
  const data=Buffer.concat([c.update(JSON.stringify({files}),'utf8'),c.final()])
  writeFileSync(archive,JSON.stringify({id,key:publicEncrypt(rsa(publicKey),key).toString('base64'),iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),data:data.toString('base64')}),{flag:'wx',mode:0o600})
 }finally{key.fill(0)}
}
export function restoreBetaCold({archive,target,privateKey}){
 checkDir(target)
 if(statSync(archive).size>2*limit)throw Error('Beta archive too large')
 const p=JSON.parse(readFileSync(archive,'utf8'))
 if(p.id!==id||Object.keys(p).sort().join(',')!=='data,id,iv,key,tag')throw Error('Unexpected beta archive format')
 const iv=Buffer.from(p.iv,'base64'),tag=Buffer.from(p.tag,'base64')
 if(iv.length!==12||tag.length!==16)throw Error('Unexpected beta archive format')
 const key=privateDecrypt(rsa(privateKey),Buffer.from(p.key,'base64'))
 let raw
 try{
  const d=createDecipheriv('aes-256-gcm',key,iv)
  d.setAAD(aad);d.setAuthTag(tag)
  raw=Buffer.concat([d.update(Buffer.from(p.data,'base64')),d.final()])
  const {files}=JSON.parse(raw)
  if(!Array.isArray(files))throw Error('Expected beta files')
  checkNames(files.map(f=>f.name))
  const ready=files.map(({name,bytes})=>{
   const db=new DB(Buffer.from(bytes,'base64'))
   try{
    checkSchema(db,name)
    if(name===accounts)db.exec('UPDATE beta_account SET expires_at=0')
    return [name,db.serialize()]
   }finally{db.close()}
  })
  mkdirSync(target,{mode:0o700})
  for(const [name,bytes] of ready)writeFileSync(join(target,name),bytes,{flag:'wx',mode:0o600})
  // Restore consumers must require this marker to avoid opening an interrupted publication.
  writeFileSync(join(target,done),id,{flag:'wx',mode:0o600})
 }finally{key.fill(0);raw?.fill(0)}
}

export function verifyBetaRestore(directory){
 checkDir(directory)
 const folder=lstatSync(directory)
 if(!folder.isDirectory()||folder.isSymbolicLink())throw Error('Unexpected beta directory')
 const entries=readdirSync(directory,{withFileTypes:true})
 if(entries.some(e=>!e.isFile()||e.isSymbolicLink()))throw Error('Unexpected beta restore entry')
 const names=entries.map(e=>e.name).filter(n=>n!==done)
 checkNames(names)
 if(!entries.some(e=>e.name===done)||readFileSync(join(directory,done),'utf8')!==id)throw Error('Beta restore incomplete')
 for(const name of names){
  const db=new DB(join(directory,name),{readonly:true,fileMustExist:true})
  try{checkSchema(db,name)}finally{db.close()}
 }
 return names.length
}