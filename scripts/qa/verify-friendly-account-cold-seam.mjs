import A from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,realpathSync,lstatSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto'
A.equal(process.platform,'win32')
A.equal(process.argv[2],'--run-qa')
const [,self,,givenRoot,phase,directory]=process.argv
if(phase){A(['open','resume'].includes(phase));A.equal(process.env.NODE_ENV,'development')}
else {A([undefined,'','test','development'].includes(process.env.NODE_ENV));process.env.NODE_ENV='development'}
const root=resolve(givenRoot||fileURLToPath(new URL('../../',import.meta.url)))
if(!phase){
 const scratch=mkdtempSync(join(tmpdir(),'mojing-friendly-identity-'))
 const env=Object.fromEntries(['SystemRoot','WINDIR','SystemDrive','TEMP','TMP'].flatMap(k=>process.env[k]===undefined?[]:[[k,process.env[k]]]));Object.assign(env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',MOJING_FRIENDLY_FIXTURE_KEY:randomBytes(32).toString('hex')})
 try{for(const child of ['open','resume']) {const p=spawnSync(process.execPath,[self,'--run-qa',root,child,scratch],{env,stdio:'inherit',timeout:90000,windowsHide:true});if(p.error)throw p.error;A.equal(p.status,0)}
 console.log('PASS Windows identity-to-friendly cold resume')
 }finally{const actual=realpathSync(scratch);A.equal(dirname(actual),realpathSync(tmpdir()));A.match(actual,/mojing-friendly-identity-[^\\/]+$/);rmSync(actual,{recursive:true});console.log('PASS own scratch cleaned')}
} else {
 A.match(directory,/[/\\]mojing-friendly-identity-[^/\\]+$/)
 const full=resolve(directory), temp=realpathSync(tmpdir());A.equal(dirname(full).toLowerCase(),temp.toLowerCase());A.equal(realpathSync(full).toLowerCase(),full.toLowerCase());const st=lstatSync(full);A(st.isDirectory()&&!st.isSymbolicLink());
 A.equal(process.env.PET_GARDEN_DB,':memory:')
 const key=process.env.MOJING_FRIENDLY_FIXTURE_KEY;A.match(key,/^[a-f0-9]{64}$/)
 // Deliberately separate QA signer; not the application's production signer.
 const sign=x=>createHmac('sha256',key).update(x).digest('hex')
 const generateToken=userId=>{const data=Buffer.from(JSON.stringify({aud:'friendly-loopback-qa',userId,exp:Date.now()+300000})).toString('base64url');return data+'.'+sign(data)}
 const verifyToken=token=>{try{const [data,tag,...tail]=token.split('.');if(tail.length||!data||!/^[a-f0-9]{64}$/.test(tag))return null;if(!timingSafeEqual(Buffer.from(tag,'hex'),Buffer.from(sign(data),'hex')))return null;const x=JSON.parse(Buffer.from(data,'base64url'));return x.aud==='friendly-loopback-qa'&&Number.isSafeInteger(x.exp)&&x.exp>Date.now()&&typeof x.userId==='string'?x:null}catch{return null}}
 const mod=file=>import(pathToFileURL(join(root,file)).href)
 const {db,initDb}=await mod('server/db.js');A(db.prepare('PRAGMA database_list').all().every(x=>!x.file));initDb()
 for(const n of ['V2','V3','Roster'])(await mod('server/game/migrate-'+n.toLowerCase()+'.js'))['migrate'+n]()
 ;(await mod('server/game/import-seeds.js')).importSeeds()
 ;(await mod('server/utils/userSchema.js')).ensureUserColumns()
 const ids=['seam-left','seam-right'],pets=db.prepare('SELECT id FROM pets_template WHERE is_active=1 ORDER BY id LIMIT 3').all().map(x=>x.id);A.equal(pets.length,3)
 db.prepare("INSERT INTO classes(id,name) VALUES('seam-class','Synthetic seam')").run()
 for(const id of ids){
  db.prepare("INSERT INTO users(id,username,password_hash,role,grade,class_id_ref,game_points) VALUES(?,?, '','student',7,'seam-class',10)").run(id,id)
  db.prepare("INSERT INTO students(id,student_no,name,class_id,grade) VALUES(?,?,?,'seam-class',7)").run(id,id,id)
  pets.forEach((t,i)=>db.prepare('INSERT INTO player_pets(id,user_id,template_id,level) VALUES(?,?,?,1)').run(id+'-'+i,id,t))
 }
 const tables=['users','player_pets','pvp_rankings','game_points_records']
 const before=()=>JSON.stringify(tables.map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()))
 const baseline=before(), total=db.prepare('SELECT total_changes() n').get().n
 const {createHumanAdmissionLookup}=await mod('scripts/qa/six-human-account-lookup.mjs')
 const lookup=createHumanAdmissionLookup(db,{mode:'friendly',policy:{ruleVersion:'synthetic-signed-v1',profiles:new Map(pets.map((id,i)=>[id,{approved:true,version:'fixture',hp:22,speed:50-i,skills:['hit']}]))}})
 const team=db.prepare('SELECT id FROM player_pets WHERE user_id=? ORDER BY id')
 const actorFromCookie=raw=>{const match=/^friend_fixture=([^;]+)$/.exec(raw);const u=match&&verifyToken(match[1]);return u&&ids.includes(u.userId)&&lookup(u.userId,team.all(u.userId).map(x=>x.id))?u.userId:null}
 const prepareRoster=(...actors)=>{const groups=actors.map(id=>lookup(id,team.all(id).map(x=>x.id)));if(groups.some(x=>!x))return null;return {pets:groups.flatMap((g,i)=>g.pets.map(({hp,speed,skills},j)=>{const side=i?'enemy':'player';return{id:side+j,side,hp,max:hp,shield:0,speed,skills}})),energy:{player:45,enemy:45}}}
 const {startFriendlyPvp}=await mod('scripts/qa/six-friendly-invites.mjs')
 const app=await startFriendlyPvp({enabled:true,directory,turnMs:60000,lookupAccount:actorFromCookie,lookupTarget:(a,c)=>a===ids[0]&&c==='SEAM-TEST-RIGHT'?ids[1]:null,prepareRoster})
 A.equal(new URL(app.origin).hostname,'127.0.0.1')
 const call=async(i,path,body)=>{const r=await fetch(app.origin+path,{signal:AbortSignal.timeout(5000),method:body?'POST':'GET',headers:{Cookie:'friend_fixture='+generateToken(ids[i]),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const v=await r.json();A(r.ok,JSON.stringify([path,r.status,v.code]));return v}
 const snap=i=>call(i,'/pvp/snapshot')
 const play=async i=>{const s=await snap(i);const targets=s.state.pets.filter(p=>p.side!==s.side&&p.hp>0);const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({actor:p.id,move:'hit',target:targets[0].id}));const draft=await call(i,'/pvp/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions});const payload={battleId:s.battleId,turn:s.turn,revision:draft.revision,requestId:'seam-'+i+'-'+s.turn};return {payload,receipt:await call(i,'/pvp/confirm',payload)}}
 try{
  const f=join(directory,'evidence.json')
  if(phase==='open'){
   const x=await call(0,'/friendly/invite',{recipientCode:'SEAM-TEST-RIGHT'});const accepted=await call(1,'/friendly/accept',{inviteId:x.inviteId});A.equal(accepted.mode,'friendly');A.equal((await snap(0)).battleId,accepted.battleId);A.equal((await snap(1)).battleId,accepted.battleId)
   const p=await play(0);A.equal((await snap(0)).own.locked,true);writeFileSync(f,JSON.stringify({...p,inviteId:x.inviteId,pid:process.pid}));console.log('PASS signed users + owned pets, shared invitation, authoritative first lock')
  } else {
   const saved=JSON.parse(readFileSync(f,'utf8'));A.notEqual(process.pid,saved.pid);A.equal((await snap(0)).own.locked,true);A.equal((await call(1,'/friendly/accept',{inviteId:saved.inviteId})).battleId,saved.payload.battleId)
   A.deepEqual(await call(0,'/pvp/confirm',saved.payload),saved.receipt)
   await play(1)
   for(let i=0;i<15&&!(await snap(0)).outcome;i++){await play(0);await play(1)}
   const [left,right]=await Promise.all([snap(0),snap(1)]);A(left.outcome);A.deepEqual(left.outcome,right.outcome);A.equal(left.ranked,false);A.equal(left.rewardEnabled,false)
   A.deepEqual(await call(0,'/pvp/confirm',saved.payload),saved.receipt);console.log('PASS fresh process, same lock receipt before and after terminal; no Rank or reward')
  }
  A.equal(before(),baseline);A.equal(db.prepare('SELECT total_changes() n').get().n,total)
 }finally{await app.close();db.close()}
}
