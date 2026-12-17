// Only for the isolated beta account DB. Restore into a new path, not in place.
import Database from 'better-sqlite3'
import {constants,randomBytes,createCipheriv,createDecipheriv,publicEncrypt,privateDecrypt} from 'node:crypto'
import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {isAbsolute,basename} from 'node:path'
const marker=0x4d4a4231, limit=32*1024*1024
const aad=Buffer.from('mojing-beta-db-backup-v1')
const oaep=key=>({key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256',oaepLabel:aad})
function pathCheck(path){if(!isAbsolute(path)||basename(path)!=='mojing-beta.sqlite')throw new Error('Dedicated beta DB required')}
function verify(db){
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
  if(db.pragma('application_id',{simple:true})!==marker||tables.length!==1||tables[0].name!=='beta_account')throw new Error('Not the beta account schema')
  if(db.pragma('quick_check',{simple:true})!=='ok')throw new Error('Unhealthy backup')
}
export function backupBetaAccounts({source,archive,publicKey}){
  pathCheck(source)
  const db=new Database(source,{readonly:true,fileMustExist:true})
  try{
    verify(db)
    const bytes=db.serialize()
    if(bytes.length>limit)throw new Error('Beta backup too large')
    const key=randomBytes(32),nonce=randomBytes(12)
    try{
      const cipher=createCipheriv('aes-256-gcm',key,nonce)
      cipher.setAAD(aad)
      const cipherText=Buffer.concat([cipher.update(bytes),cipher.final()])
      const pack={v:1,key:publicEncrypt(oaep(publicKey),key),nonce,tag:cipher.getAuthTag(),data:cipherText}
      writeFileSync(archive,JSON.stringify(Object.fromEntries(Object.entries(pack).map(([k,v])=>[k,Buffer.isBuffer(v)?v.toString('base64'):v]))),{flag:'wx',mode:0o600})
    }finally{key.fill(0);bytes.fill(0)}
  }finally{db.close()}
}
export function restoreBetaAccounts({archive,target,privateKey}){
  pathCheck(target)
  if(statSync(archive).size>2*limit)throw new Error('Beta archive too large')
  const pack=JSON.parse(readFileSync(archive,'utf8'))
  if(pack.v!==1||Object.keys(pack).sort().join(',')!=='data,key,nonce,tag,v')throw new Error('Beta archive format')
  const nonce=Buffer.from(pack.nonce,'base64'),tag=Buffer.from(pack.tag,'base64')
  if(nonce.length!==12||tag.length!==16)throw new Error('Beta archive format')
  const key=privateDecrypt(oaep(privateKey),Buffer.from(pack.key,'base64'))
  let bytes
  try{
    const cipher=createDecipheriv('aes-256-gcm',key,nonce)
    cipher.setAAD(aad);cipher.setAuthTag(tag)
    bytes=Buffer.concat([cipher.update(Buffer.from(pack.data,'base64')),cipher.final()])
    const scratch=new Database(bytes)
    let clean
    try{
      verify(scratch)
      scratch.exec('UPDATE beta_account SET expires_at=0')
      clean=scratch.serialize()
      writeFileSync(target,clean,{flag:'wx',mode:0o600})
    }finally{scratch.close();clean?.fill(0)}
  }finally{key.fill(0);bytes?.fill(0)}
}
