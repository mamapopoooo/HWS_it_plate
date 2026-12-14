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
 const scratch=mkdtempSync(join(realpathSync(tmpdir()),'six-human-ranked-review-'));const ownScratch=lstatSync(scratch)
 const env=Object.fromEntries(['SystemRoot','WINDIR','SystemDrive','TEMP','TMP'].flatMap(k=>process.env[k]===undefined?[]:[[k,process.env[k]]]));Object.assign(env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',MOJING_RANK_QA_FIXTURE_KEY:randomBytes(32).toString('hex')})
 try{for(const child of ['open','resume']) {const p=spawnSync(process.execPath,[self,'--run-qa',root,child,scratch],{env,stdio:'inherit',timeout:90000,windowsHide:true});if(p.error)throw p.error;A.equal(p.status,0)}
 console.log('PASS Windows signed human ranked cold resume')
 }finally{const actual=realpathSync(scratch), now=lstatSync(scratch);A.equal(actual,scratch);A(now.isDirectory()&&!now.isSymbolicLink());A.equal(now.dev,ownScratch.dev);A.equal(now.ino,ownScratch.ino);A.equal(dirname(actual),realpathSync(tmpdir()));A.match(actual,/six-human-ranked-review-[^\\/]+$/);rmSync(actual,{recursive:true});console.log('PASS ranked QA own scratch cleaned')}
} else {
 A.match(directory,/[/\\]six-human-ranked-review-[^/\\]+$/)
 const full=resolve(directory), temp=realpathSync(tmpdir());A.equal(dirname(full).toLowerCase(),temp.toLowerCase());A.equal(realpathSync(full).toLowerCase(),full.toLowerCase());const st=lstatSync(full);A(st.isDirectory()&&!st.isSymbolicLink());
 A.equal(process.env.PET_GARDEN_DB,':memory:')
 const key=process.env.MOJING_RANK_QA_FIXTURE_KEY;A.match(key,/^[a-f0-9]{64}$/)
 // Deliberately separate QA signer; not the application's production signer.
 const sign=x=>createHmac('sha256',key).update(x).digest('hex')
 const generateToken=userId=>{const data=Buffer.from(JSON.stringify({aud:'ranked-loopback-qa',userId,exp:Date.now()+300000})).toString('base64url');return data+'.'+sign(data)}
 const verifyToken=token=>{try{const [data,tag,...tail]=token.split('.');if(tail.length||!data||!/^[a-f0-9]{64}$/.test(tag))return null;if(!timingSafeEqual(Buffer.from(tag,'hex'),Buffer.from(sign(data),'hex')))return null;const x=JSON.parse(Buffer.from(data,'base64url'));return x.aud==='ranked-loopback-qa'&&Number.isSafeInteger(x.exp)&&x.exp>Date.now()&&typeof x.userId==='string'?x:null}catch{return null}}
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
 const season=db.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get();for(const id of ids)db.prepare("INSERT INTO pvp_rankings(user_id,season_id,points,tier) VALUES(?,?,900,'bronze')").run(id,season);
 const tables=['users','player_pets','pvp_rankings','game_points_records']
 const before=()=>JSON.stringify(tables.map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()))
 const baseline=before(), total=db.prepare('SELECT total_changes() n').get().n
 const {createHumanAdmissionLookup}=await mod('scripts/qa/six-human-account-lookup.mjs')
 const lookup=createHumanAdmissionLookup(db,{mode:'ranked',policy:{ruleVersion:'synthetic-signed-v1',profiles:new Map(pets.map((id,i)=>[id,{approved:true,version:'fixture',hp:22,speed:50-i,skills:['hit']}]))}})
 const team=db.prepare('SELECT id FROM player_pets WHERE user_id=? ORDER BY id')
 const actorFromCookie=raw=>{const match=/^rank_qa_fixture=([^;]+)$/.exec(raw);const u=match&&verifyToken(match[1]);return u&&ids.includes(u.userId)&&lookup(u.userId,team.all(u.userId).map(x=>x.id))?u.userId:null}
 const ownTeam=id=>team.all(id).map(x=>x.id)
 const {startPvpQaLobby}=await mod('scripts/qa/six-pvp-qa-lobby.mjs')
 const boot=()=>startPvpQaLobby({enabled:true,directory,turnMs:30000,accounts:ids,lookupAccount:actorFromCookie,lookup,ownTeam,lookupTarget:()=>null,qaRankSeason:season})
 let app=await boot()
 A.equal(new URL(app.origin).hostname,'127.0.0.1')
 const call=async(i,path,body)=>{const r=await fetch(app.origin+path,{signal:AbortSignal.timeout(5000),method:body?'POST':'GET',headers:{Cookie:'rank_qa_fixture='+generateToken(ids[i]),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const v=await r.json();A(r.ok,JSON.stringify([path,r.status,v.code]));return v}
 const snap=i=>call(i,'/pvp/snapshot')
 const play=async (i,lock=true)=>{const s=await snap(i);const targets=s.state.pets.filter(p=>p.side!==s.side&&p.hp>0);const actions=s.state.pets.filter(p=>p.side===s.side&&p.hp>0).map(p=>({actor:p.id,move:'hit',target:targets[0].id}));const draft=await call(i,'/pvp/draft',{battleId:s.battleId,turn:s.turn,revision:s.own.revision,actions});const payload={battleId:s.battleId,turn:s.turn,revision:draft.revision,requestId:'seam-'+i+'-'+s.turn};return {payload,receipt:lock?await call(i,'/pvp/confirm',payload):null}}
 const Database=(await import(pathToFileURL(join(root,'node_modules/better-sqlite3/lib/index.js')).href)).default
 const read=(file,sql,...args)=>{const x=new Database(join(directory,file),{readonly:true,fileMustExist:true});try{return x.prepare(sql).all(...args)}finally{x.close()}}
 const admission=id=>read('queue.sqlite','SELECT room FROM six_human_admission WHERE battle=?',id)[0].room
 const ledger=id=>read('scored-review.sqlite','SELECT * FROM qa_rank_receipts WHERE battle=? ORDER BY account',id)
 try{
  const f=join(directory,'evidence.json')
  for(const k of [0,1])await call(k,'/lobby/enter',{mode:'ranked'})
  if(phase==='open'){
   for(const k of [0,1])await call(k,'/pvp/queue',{teamPetIds:ownTeam(ids[k])})
   const a=await snap(0),b=await snap(1)
   A.equal(a.battleId,b.battleId);A.equal(a.turnMs,30000)
   const locked=await play(0);await play(1,false)
   A.equal((await snap(0)).own.locked,true);const draft=await snap(1);A.equal(draft.own.locked,false);A.equal(draft.own.actions.length,3)
   A.equal(ledger(a.battleId).length,0);A(Date.now()<a.deadline)
   writeFileSync(f,JSON.stringify({battleId:a.battleId,deadline:a.deadline,admission:admission(a.battleId),locked,pid:process.pid}))
   console.log('PASS same-tier signed admission; one lock, one saved draft')
  }else{
   const saved=JSON.parse(readFileSync(f,'utf8'));A.notEqual(saved.pid,process.pid)
   const remaining=saved.deadline-Date.now()
   if(remaining>0)await new Promise(ok=>setTimeout(ok,remaining+120))
   const a=await snap(0),b=await snap(1)
   A.equal(a.battleId,saved.battleId);A.equal(a.seq,1);A.equal(b.seq,1);A.equal(a.last.reason,'timeout');A.deepEqual(a.last.skipped,[])
   A.equal(admission(saved.battleId),saved.admission);A.equal(ledger(saved.battleId).length,0)
   A.deepEqual(await call(0,'/pvp/confirm',saved.locked.payload),saved.locked.receipt)
   for(let n=0;n<13&&!(await snap(0)).outcome;n++){await play(0);await play(1)}
   const terminal=await Promise.all([snap(0),snap(1)]);A(terminal[0].outcome);A.deepEqual(terminal[0].outcome,terminal[1].outcome)
   for(const x of terminal)A.equal(x.rankReceipt.before,900)
   const rows=ledger(saved.battleId);A.equal(rows.length,2);A.deepEqual(rows.map(x=>x.account),ids)
   await app.close();app=await boot();for(const k of [0,1])await call(k,'/lobby/enter',{mode:'ranked'})
   for(const k of [0,1])A.deepEqual((await snap(k)).rankReceipt,terminal[k].rankReceipt)
   A.deepEqual(ledger(saved.battleId),rows);console.log('PASS cold 30s deadline replay, original admission, terminal receipts unique')
  }
  A.equal(before(),baseline);A.equal(db.prepare('SELECT total_changes() n').get().n,total)
 }finally{await app.close();db.close()}
}
