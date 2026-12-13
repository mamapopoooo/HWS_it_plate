// HUMAN_PVP_QA_ONLY. Selection only, no unlocks, rewards, roster or route.
import Database from 'better-sqlite3'
import {existsSync,lstatSync,realpathSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'

const allowed=new Set(['heal','ward'])
const token=x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/.test(x)
const event=/^qa-six-pve-terminal-v1:[a-f0-9]{64}$/
const fail=code=>({ok:false,code})
export function openSupportLoadoutQa({enabled=false,directory,readOwnedSupport,readFirstClear}={}){
 if(!enabled||process.platform!=='win32'||process.env.NODE_ENV!=='development'||typeof readOwnedSupport!=='function'||
    typeof readFirstClear!=='function'||typeof directory!=='string')throw Error('Synthetic support loadout QA disabled')
 const root=realpathSync(directory)
 if(root.toLowerCase()!==resolve(directory).toLowerCase()||
    dirname(root).toLowerCase()!==realpathSync(tmpdir()).toLowerCase()||
    !/^mojing-synthetic-support-loadout-/.test(basename(root))||lstatSync(directory).isSymbolicLink())
  throw Error('Dedicated synthetic support directory required')
 const path=join(root,'loadout.sqlite')
 if(existsSync(path)){
  const stat=lstatSync(path)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||realpathSync(path).toLowerCase()!==path.toLowerCase())
   throw Error('Dedicated synthetic selection file required')
 }
 const db=new Database(path)
 db.exec(`CREATE TABLE IF NOT EXISTS qa_support_selections (
   account TEXT NOT NULL, pet TEXT NOT NULL, move TEXT NOT NULL CHECK(move IN ('heal','ward')),
   evidence TEXT NOT NULL, PRIMARY KEY(account,pet)) STRICT;`)
 const saved=db.prepare('SELECT move,evidence FROM qa_support_selections WHERE account=? AND pet=?')
 const write=db.prepare(`INSERT INTO qa_support_selections VALUES(?,?,?,?)
  ON CONFLICT(account,pet) DO UPDATE SET move=excluded.move,evidence=excluded.evidence`)
 const authority=(account,pet)=>{
  if(!token(account)||!token(pet))return null
  const own=readOwnedSupport(account,pet)
  if(own?.account!==account||own.id!==pet||own.role!=='support')return null
  const proof=readFirstClear(account,pet)
  const clear=proof?.account===account&&typeof proof.eventId==='string'&&event.test(proof.eventId)&&
    proof.trial==='first-guard'&&Array.isArray(proof.participants)&&new Set(proof.participants).size===3&&
    proof.participants.length===3&&proof.participants.includes(pet)
  return {evidence:clear?proof.eventId:null}
 }
 const view=(account,pet,auth)=>{
  const row=saved.get(account,pet)
  return {ok:true,move:auth.evidence&&row?.evidence===auth.evidence?row.move:'heal',unlocked:!!auth.evidence}
 }
 const apply=db.transaction((account,pet,move)=>{
  const auth=authority(account,pet)
  if(!auth)return fail('SUPPORT_NOT_OWNED')
  if(!auth.evidence)return fail('FIRST_CLEAR_REQUIRED')
  const row=saved.get(account,pet)
  if(row?.move!==move||row.evidence!==auth.evidence)write.run(account,pet,move,auth.evidence)
  return view(account,pet,auth)
 })
 return {
  read(account,pet){const auth=authority(account,pet);return auth?view(account,pet,auth):fail('SUPPORT_NOT_OWNED')},
  equip(account,msg){
   if(!msg||typeof msg!=='object'||Array.isArray(msg)||Object.keys(msg).sort().join()!=='move,petId'||
      !token(msg.petId)||!allowed.has(msg.move))return fail('INVALID_INPUT')
   return apply.immediate(account,msg.petId,msg.move)
  },
  close(){db.close()}
 }
}
