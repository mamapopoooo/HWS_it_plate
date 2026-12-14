import A from 'node:assert/strict';import F from 'node:fs';import P from 'node:path';import {tmpdir} from 'node:os';import {pathToFileURL as U,fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import {spawnSync} from 'node:child_process';import {randomUUID} from 'node:crypto';
A.equal(process.platform,'win32');A.equal(process.argv[2],'--run-qa');A.notEqual(process.env.NODE_ENV,'production');
const [,self,,givenRoot,phase,dir]=process.argv; const root=P.resolve(givenRoot||fileURLToPath(new URL('../../',import.meta.url)));const key='qa-starter-real-shape-v1';
const tmp=F.realpathSync(tmpdir()), sqlite=createRequire(P.join(root,'package.json'))('better-sqlite3');
const mod=x=>import(U(P.join(root,x)).href);
const lineup=['pet_luwu','pet_zheng','pet_chiru']; // QA-only proposal: admission contract, not an approved production giveaway.
const user='qa-starter-zero';
if(!phase){
 const scratch=F.mkdtempSync(P.join(tmp,'mojing-starter-real-shape-')),initial=F.lstatSync(scratch);
 try{const env=Object.fromEntries(['SystemRoot','WINDIR','SystemDrive','TEMP','TMP'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));Object.assign(env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:'});for(const p of ['claim','replay']){const result=spawnSync(process.execPath,[self,'--run-qa',root,p,scratch],{env,stdio:'inherit',timeout:45000,windowsHide:true});if(result.error)throw result.error;A.equal(result.status,0)}
 }finally{const current=F.lstatSync(scratch);A.equal(P.dirname(scratch),tmp);A.match(P.basename(scratch),/^mojing-starter-real-shape-/);A.equal(F.realpathSync(scratch),scratch);A(!current.isSymbolicLink()&&current.ino===initial.ino&&current.dev===initial.dev);F.rmSync(scratch,{recursive:true});}
}else{
 A(['claim','replay'].includes(phase));A.equal(process.env.NODE_ENV,'development');A.equal(process.env.PET_GARDEN_DB,':memory:');A.equal(P.dirname(P.resolve(dir)),tmp);A.equal(F.realpathSync(dir),P.resolve(dir));A(!F.lstatSync(dir).isSymbolicLink());A.match(P.basename(dir),/^mojing-starter-real-shape-/);
 const file=P.join(dir,'owned.sqlite'),evidence=P.join(dir,'receipt.json');
 if(phase==='claim'){
  A(!F.existsSync(file));const {db,initDb}=await mod('server/db.js');A(db.prepare('PRAGMA database_list').all().every(x=>!x.file));initDb();for(const n of ['V2','V3','Roster'])(await mod('server/game/migrate-'+n.toLowerCase()+'.js'))['migrate'+n]();(await mod('server/game/import-seeds.js')).importSeeds();(await mod('server/utils/userSchema.js')).ensureUserColumns();
  db.prepare("INSERT INTO classes(id,name) VALUES('qa-class','Fictional Classroom')").run();db.prepare("INSERT INTO users(id,username,password_hash,role,grade,class_id_ref,game_points,is_guest) VALUES(?,?, '', 'student',7,'qa-class',0,0)").run(user,user);
  db.prepare("INSERT INTO students(id,student_no,name,class_id,grade,total_points) VALUES(?,?,?,'qa-class',7,0)").run(user+'-roster',user,'Fixture Student');
  db.exec('CREATE TABLE qa_study_wallet (account TEXT PRIMARY KEY, coins INTEGER NOT NULL); CREATE TABLE qa_starter_receipts (account TEXT NOT NULL,pack TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(account,pack))');
  db.prepare('INSERT INTO qa_study_wallet VALUES(?,0)').run(user);
  await db.backup(file);db.close();
 }
 const st=F.lstatSync(file);A(st.isFile()&&!st.isSymbolicLink()&&F.realpathSync(file)===file);
 const db=new sqlite(file,{fileMustExist:true});const changes=()=>db.prepare('SELECT total_changes()').pluck().get();
 const balances=()=>['users','students','pvp_rankings','game_points_records','qa_study_wallet'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all());
 const inventory=()=>db.prepare('SELECT id,user_id,template_id,level,exp,equipped_skills FROM player_pets WHERE user_id=? ORDER BY template_id').all(user);
 const claim=db.transaction(id=>{
  const row=db.prepare("SELECT u.id FROM users u WHERE u.id=? AND u.role='student' AND COALESCE(u.is_guest,0)=0 AND (SELECT count(*) FROM students s WHERE s.student_no=u.username AND s.grade=u.grade AND s.class_id=u.class_id_ref)=1").get(id);
  if(!row)return null;
  const old=db.prepare('SELECT body FROM qa_starter_receipts WHERE account=? AND pack=?').pluck().get(id,key);if(old)return JSON.parse(old);
  if(db.prepare('SELECT 1 FROM player_pets WHERE user_id=? LIMIT 1').get(id))return null;
  if(db.prepare("SELECT COUNT(*) FROM pets_template WHERE tier=1 AND is_active=1 AND id IN (?,?,?)").pluck().get(...lineup)!==3)return null;
  const put=db.prepare("INSERT INTO player_pets(id,user_id,template_id,level,exp,equipped_skills,obtained_at) VALUES(?,?,?,1,0,'[]',?)");
  const pets=lineup.map(templateId=>{const instanceId=randomUUID();put.run(instanceId,id,templateId,Date.now());return {templateId,instanceId}});
  const receipt={pack:key,account:id,pets};db.prepare('INSERT INTO qa_starter_receipts VALUES(?,?,?)').run(id,key,JSON.stringify(receipt));return receipt;
 });
 try{
  const before=balances(),initial=changes();A.equal(before[0][0].game_points,0);A.equal(before[1][0].total_points,0);A.equal(before[4][0].coins,0);
  if(phase==='claim')A.equal(inventory().length,0);
  const receipt=claim.immediate(user);A(receipt);A.equal(new Set(receipt.pets.map(x=>x.instanceId)).size,3);
  const owned=inventory();A.equal(owned.length,3);for(const x of receipt.pets){const row=owned.find(p=>p.id===x.instanceId);A.deepEqual(row,{id:x.instanceId,user_id:user,template_id:x.templateId,level:1,exp:0,equipped_skills:'[]'})}
  A.equal(db.prepare('SELECT count(*) FROM qa_starter_receipts').pluck().get(),1);A.deepEqual(balances(),before);
  if(phase==='claim'){A.equal(changes()-initial,4);const n=changes();A.deepEqual(claim.immediate(user),receipt);A.equal(changes(),n);F.writeFileSync(evidence,JSON.stringify({pid:process.pid,receipt}));console.log('PASS 0 balances -> 3 actual-schema owned pets + one synthetic receipt')}
  else{const saved=JSON.parse(F.readFileSync(evidence,'utf8'));A.notEqual(saved.pid,process.pid);A.deepEqual(saved.receipt,receipt);A.equal(changes(),initial);console.log('PASS cold new PID: same owner/instances/receipt, zero writes and zero expense')}
 }finally{db.close()}
}
