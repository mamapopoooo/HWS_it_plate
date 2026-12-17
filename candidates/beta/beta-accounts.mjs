// Unmounted candidate. Use only a dedicated beta storage location, never the formal DB.
import Database from 'better-sqlite3'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {isAbsolute,basename} from 'node:path'
const marker=0x4d4a4231
const digest=token=>createHash('sha256').update('mojing-beta/v1:').update(token).digest('hex')
export function openBetaAccounts({file,enabled=false,now=Date.now,reentry}={}){
  if(enabled!==true)return null
  if(typeof file!=='string'||!isAbsolute(file)||basename(file)!=='mojing-beta.sqlite')throw new Error('Dedicated beta DB required')
  const db=new Database(file)
  try{
    const application=db.pragma('application_id',{simple:true})
    const names=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x=>x.name)
    if(application!==marker&&(application!==0||names.length))throw new Error('Not a beta database')
    db.transaction(()=>{
      db.exec('CREATE TABLE IF NOT EXISTS beta_account(id TEXT PRIMARY KEY,nickname TEXT NOT NULL,nickname_key TEXT NOT NULL UNIQUE,session_hash TEXT NOT NULL UNIQUE,expires_at INTEGER NOT NULL)')
      db.pragma('application_id = '+marker)
    })()
    const insert=db.prepare('INSERT INTO beta_account VALUES (?,?,?,?,?)')
    const lookup=db.prepare('SELECT id,nickname,expires_at FROM beta_account WHERE session_hash=?')
    const revoke=db.prepare('UPDATE beta_account SET session_hash=? WHERE session_hash=? AND expires_at>?')
    const reentryEnabled=reentry?.enabled===true
    let redeem
    if(reentryEnabled){
      const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v)
      const scope={...reentry.scope}
      const {generation,verify}=reentry
      const identifier=v=>typeof v==='string'&&v.length>0&&v.length<=128&&v.trim()===v
      if(![scope.campusId,scope.termId,scope.classId].every(identifier)||!opaque(generation)||typeof verify!=='function')throw Error('Trusted re-entry boundary required')
      const matches=s=>s?.campusId===scope.campusId&&s.termId===scope.termId&&s.classId===scope.classId
      db.exec('CREATE TABLE IF NOT EXISTS beta_reentry_receipt(grant_hash TEXT PRIMARY KEY,beta_id TEXT NOT NULL REFERENCES beta_account(id),used_at INTEGER NOT NULL) STRICT')
      const readOwner=db.prepare('SELECT id,nickname FROM beta_account WHERE id=?')
      const consume=db.prepare('INSERT OR IGNORE INTO beta_reentry_receipt VALUES (?,?,?)')
      const rotate=db.prepare('UPDATE beta_account SET session_hash=?,expires_at=? WHERE id=?')
      // verify must synchronously recheck current staff approval, student proof and pre-bound ownership.
      // Do not expose this method to untrusted credential delivery or map request fields to proof.
      const atomic=db.transaction(context=>{
        const closed={code:'BETA_REENTRY_UNAVAILABLE'}
        const t=now()
        const proof=verify(context)
        const {student,approval,enrollment}=proof??{}
        if(!Number.isSafeInteger(t)||proof?.generation!==generation||student?.active!==true||approval?.active!==true||
           approval.generation!==generation||!matches(student)||!matches(approval)||!matches(enrollment)||
           ![student.subjectId,approval.teacherId,approval.grantId,enrollment.betaId].every(opaque)||
           student.subjectId!==enrollment.subjectId||student.subjectId!==approval.studentSubjectId||
           enrollment.betaId!==approval.betaId||!Number.isSafeInteger(approval.expiresAt)||approval.expiresAt<=t||
           approval.expiresAt-t>300000)return closed
        const account=readOwner.get(enrollment.betaId)
        const grantHash=createHash('sha256').update(JSON.stringify(['mojing-beta-reentry/v1',generation,approval.grantId])).digest('hex')
        if(!account||consume.run(grantHash,account.id,t).changes!==1)return closed
        const token='mb1_'+randomBytes(32).toString('base64url'),expiresAt=t+8*60*60*1000
        if(rotate.run(digest(token),expiresAt,account.id).changes!==1)throw Error('Re-entry rotation failed')
        return {account,token,expiresAt}
      })
      redeem=context=>atomic.immediate(context)
    }
    return {
      close:()=>db.close(),
      ...(reentryEnabled?{redeemReentry:redeem}:{}),
      join(input){
        const nickname=typeof input==='string'?input.normalize('NFKC').trim():''
        if(!/^[\p{L}\p{N}_-]{2,18}$/u.test(nickname))return {code:'INVALID_NICKNAME'}
        const token='mb1_'+randomBytes(32).toString('base64url'),id=randomUUID()
        const expiresAt=now()+8*60*60*1000
        try{insert.run(id,nickname,nickname.toLowerCase(),digest(token),expiresAt)}
        catch(error){if(error.code==='SQLITE_CONSTRAINT_UNIQUE'&&error.message.includes('beta_account.nickname_key'))return {code:'NICKNAME_UNAVAILABLE'};throw error}
        return {account:{id,nickname},token,expiresAt}
      },
      signOut(token){
        if(typeof token!=='string'||!/^mb1_[A-Za-z0-9_-]{43}$/.test(token))return false
        return revoke.run(digest(randomBytes(32).toString('base64url')),digest(token),now()).changes===1
      },
      read(token){
        if(typeof token!=='string'||!/^mb1_[A-Za-z0-9_-]{43}$/.test(token))return null
        const row=lookup.get(digest(token))
        return row&&row.expires_at>now()?{id:row.id,nickname:row.nickname}:null
      }
    }
  }catch(error){db.close();throw error}
}
