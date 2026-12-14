import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createStudyPilotFixture} from './study-pilot-credential.mjs'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import express from 'express'
import {createVersionedStudyFixture} from './versioned-study-fixture.mjs'
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:',
 PET_GARDEN_TOKEN_SECRET:randomBytes(32).toString('hex'),MOJING_STUDY_SESSION_QA:'1',MOJING_STUDY_TEACHER_QA:'1'})
const {db,initDb}=await import('../../../server/db.js')
const {migrateV2}=await import('../../../server/game/migrate-v2.js')
const {migrateV3}=await import('../../../server/game/migrate-v3.js')
const {migrateRoster}=await import('../../../server/game/migrate-roster.js')


const {previewPath}=await import('./study-signed-preview.mjs')
const {default:auth}=await import('../../../server/routes/auth.js')
const {hashPassword}=await import('../../../server/utils/password.js')
const {mountStudyTeacherOpening,signedTeacherClassStatusPath}=await import('./study-teacher-opening.mjs')
initDb();migrateV2();migrateV3();migrateRoster()
let now=1800000000;
const pilot=createStudyPilotFixture(()=>now);
const addUser=db.prepare('INSERT INTO users(id,username,password_hash,role,class_id_ref,grade) VALUES(?,?,?,?,?,7)')
for(const [name,role] of [['demo-teacher','teacher'],['demo-peer','teacher'],['demo-admin','admin']])
 addUser.run(name,name,hashPassword('qa-fixture-only'),role,'qa-A')
db.exec("INSERT INTO classes(id,name,user_id) VALUES('qa-A','虚构本班甲',NULL),('qa-B','不应出现的权限外班', 'demo-teacher'),('qa-C','虚构本班乙',NULL)")
db.exec("INSERT INTO students(id,class_id,name,student_no,grade) VALUES('qa-id','qa-B','绝不能出现的名单测试标记','990858777',7)")
const clock=()=>Date.parse('2026-12-13T10:00:00Z'), grade='G7', unit='demo-multiply', version='v1'
const quiz=createVersionedStudyFixture({clock})
const draft=quiz.stageDraft({synthetic:true,groups:[{grade,unit,unitVersion:version,questions:Array.from({length:5},(_,i)=>({
 questionId:'qa-teacher-read-'+i, version, type:'short', stem:(i+3)+' × 2 = ?', answers:[String((i+3)*2)],
}))}]})
assert.equal(draft.ok,true)
assert(quiz.simulateApproval({grade,unit,version,digest:draft.digest,expectedCurrent:null,checked:true}).ok)
const endpoint=previewPath+'/teacher-class-status',pagePath='/qa/teacher-practice-status'
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>本班练习状态 · 合成只读</title><main><h1>本班练习状态</h1><p>Windows 合成预览，仅供查看</p><p id="status" role="status">正在读取…</p>
<ul id="classes"></ul><button type="button">重新读取</button></main><script>
const text=document.getElementById('status'), list=document.getElementById('classes');
let readGeneration=0;
async function read(){
 const generation=++readGeneration;
 list.replaceChildren();text.textContent='正在读取…';
 try {
  const token=sessionStorage.getItem('qa-teacher-token');
  const r=await fetch('${endpoint}',{cache:'no-store',headers:token?{Authorization:'StudyPilot '+token}:{}});
  if(!r.ok)throw Error();const result=await r.json();
  if(generation!==readGeneration)return;
  if(result.ok!==true||!Array.isArray(result.classes)||!result.classes.length)throw Error();
  for(const cls of result.classes){
   const li=document.createElement('li');
   li.textContent=cls.label+' · '+cls.grade+' · '+(cls.state==='open'?'已开放 '+cls.unit+' '+cls.version:'未开放');
   list.append(li);
  }
  text.textContent='仅显示本次授权班级';
 } catch { if(generation!==readGeneration)return;list.replaceChildren();text.textContent='本班练习暂不可用：没有当前授权或会话失效。'; }
}
document.querySelector('button').addEventListener('click',read);read();
</script></html>`
const settings={...process.env}
async function withApp(delta,enabled,fn){
 const app=express();
 app.use('/api/auth',express.json(),auth);
 const mount=mountStudyTeacherOpening(app,{env:{...settings,...delta},quiz,readOnly:true,pilot})
 assert.equal(Boolean(mount),enabled)
 if(mount)app.get(pagePath,(_req,res)=>{res.set('Cache-Control','no-store');res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");res.type('html').send(html)})
 if(mount&&delta.MOJING_STUDY_SIGNED_TEACHER_QA==='1')app.get('/qa/teacher-my-class',(_req,res)=>{res.set('Cache-Control','private, no-store');res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");res.type('html').send(html.replace(endpoint,signedTeacherClassStatusPath).replace('StudyPilot ','Bearer '));});
 const srv=app.listen(0,'127.0.0.1')
 try{await once(srv,'listening');return await fn('http://127.0.0.1:'+srv.address().port,mount)}
 finally{await new Promise(done=>srv.close(done))}
}
for(const cfg of [{NODE_ENV:'production'},{MOJING_STUDY_SESSION_QA:'0'},{MOJING_STUDY_TEACHER_QA:'0'},{PET_GARDEN_DB:'not-memory'}])
 await withApp(cfg,false,async origin=>{
  assert.equal((await fetch(origin+endpoint)).status,404)
  assert.equal((await fetch(origin+pagePath)).status,404)
 })
const require=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))
const {chromium}=require('playwright-core')
const browser=await chromium.launch({headless:true,channel:'msedge',args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
try{await withApp({},true,async (origin,service)=>{
 assert.equal((await fetch(origin+signedTeacherClassStatusPath)).status,404);
 const grant=db.prepare('INSERT INTO qa_study_teacher_grants VALUES (?,?,?,NULL)');
 grant.run('demo-teacher','qa-A','G7');grant.run('demo-teacher','qa-B','G7');
 db.prepare('INSERT INTO qa_study_openings VALUES (?,?,?,?,?,?)').run('qa-A',grade,unit,version,draft.digest,1);
 db.prepare('INSERT INTO qa_study_openings VALUES (?,?,?,?,?,?)').run('qa-B',grade,unit,version,draft.digest,2);
 let a=service.renew('demo-teacher','qa-A');const b=service.renew('demo-teacher','qa-B');
 const peer=pilot.issue('demo-peer','qa-A',1), admin=pilot.issue('demo-admin','qa-A',1);
 const read=(token)=>fetch(origin+endpoint,{headers:token?{Authorization:'StudyPilot '+token}:{}});
 const writes=db.prepare('SELECT total_changes()').pluck();
 const readState=async(token,status,classes)=>{
  const before=writes.get(), response=await read(token);
  assert.equal(response.status,status);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await response.json(),status===200?{ok:true,classes}:
   {ok:false,code:status===401?'SESSION_REQUIRED':'CLASS_STATUS_UNAVAILABLE'});
  assert.equal(writes.get(),before);
 };
 const aState=[{label:'虚构本班甲',grade,state:'open',unit,version}];
 const bState=[{label:'不应出现的权限外班',grade,state:'open',unit,version}];
 await readState(null,401);await readState(peer,403);await readState(admin,403);await readState(a,200,aState);
 await readState(b,403);
 const transfer=db.prepare("UPDATE users SET class_id_ref=? WHERE id='demo-teacher'");
 transfer.run('qa-B');await readState(a,403);await readState(b,200,bState);transfer.run('qa-A');
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'}),p=await context.newPage();
  const outside=[],errors=[];
  await p.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){outside.push('foreign');return r.abort();}return r.continue()});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin+pagePath);await p.getByText('本班练习暂不可用',{exact:false}).waitFor();
  await p.evaluate(t=>sessionStorage.setItem('qa-teacher-token',t),a);
  await p.reload();await p.getByText('仅显示本次授权班级').waitFor();
  assert.equal(await p.locator('#classes li').count(),1);
  assert.doesNotMatch(await p.locator('body').innerText(),/权限外班|名单测试标记|990858777/);
  service.revoke('demo-teacher','qa-A');const after=writes.get();
  await p.getByRole('button',{name:'重新读取'}).click();await p.getByText('本班练习暂不可用',{exact:false}).waitFor();
  assert.equal(await p.locator('#classes li').count(),0);assert.equal(writes.get(),after);
  const old=a;
  a=service.renew('demo-teacher','qa-A');
  await readState(old,403);await readState(a,200,aState);
  await p.getByRole('button',{name:'重新读取'}).click();await p.getByText('本班练习暂不可用',{exact:false}).waitFor();
  await p.evaluate(t=>sessionStorage.setItem('qa-teacher-token',t),a);
  await p.getByRole('button',{name:'重新读取'}).click();await p.getByText('仅显示本次授权班级').waitFor();
  assert.equal(await p.locator('#classes li').count(),1);;
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);await context.close();
 }
 now+=120;await readState(a,401);
 console.log('PASS limited Windows pilot teacher Edge 1280/390: one live class, transfer, revocation, expiry, read-only, no-store');

});
await withApp({MOJING_STUDY_SIGNED_TEACHER_QA:'1'},true,async origin=>{
 const login=async username=>{
  const response=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username,password:'qa-fixture-only'})});
  assert.equal(response.status,200);return (await response.json()).token;
 };
 const token=await login('demo-teacher'), admin=await login('demo-admin');
 const actualNow=Date.now;
 let expired;
 try{Date.now=()=>actualNow()-31*24*60*60*1000;expired=await login('demo-teacher')}
 finally{Date.now=actualNow}
 const read=token=>fetch(origin+signedTeacherClassStatusPath,{headers:token?{Authorization:'Bearer '+token}:{}});
 assert.equal((await read()).status,401);
 assert.equal((await read(expired)).status,401);
 assert.equal((await read(admin)).status,403);
 assert.equal((await read(await login('demo-peer'))).status,403);
 const set=db.prepare("UPDATE qa_study_teacher_grants SET revoked_at=? WHERE teacher_id='demo-teacher' AND class_id='qa-A'");
 for(const width of [1280,390]){
  set.run(null);
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'}),p=await context.newPage();
  try{
   await p.goto(origin+'/qa/teacher-my-class');
   await p.evaluate(t=>sessionStorage.setItem('qa-teacher-token',t),token);
   await p.reload();
   await p.locator('#classes li').waitFor();
   assert.equal(await p.locator('#classes li').count(),1);
   const got=await read(token);
   assert.equal(got.headers.get('cache-control'),'private, no-store');
   assert.deepEqual(Object.keys((await got.json()).classes[0]).sort(),['grade','label','state','unit','version']);
   set.run(1);
   assert.equal((await read(token)).status,403);
   const denied=p.waitForResponse(r=>r.url().endsWith(signedTeacherClassStatusPath)&&r.status()===403);
   await p.locator('button').click();await denied;
   assert.equal(await p.locator('#classes li').count(),0);
   set.run(null);
   await p.locator('button').click();await p.locator('#classes li').waitFor();
   await p.evaluate(t=>sessionStorage.setItem('qa-teacher-token',t),expired);
   const stale=p.waitForResponse(r=>r.url().endsWith(signedTeacherClassStatusPath)&&r.status()===401);
   await p.locator('button').click();await stale;
   assert.equal(await p.locator('#classes li').count(),0);
  }finally{await context.close()}
 }
 console.log('PASS signed teacher read-only prototype Edge 1280/390: real fixture login, server-owned current class, admin separate, revocation clears visible data; default off');
})
}finally{await browser.close();quiz.close();db.close()}
