import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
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
const {hashPassword}=await import('../../../server/utils/password.js')
const {default:authRoutes}=await import('../../../server/routes/auth.js')
const {previewPath}=await import('./study-signed-preview.mjs')
const {mountStudyTeacherOpening}=await import('./study-teacher-opening.mjs')
initDb();migrateV2();migrateV3();migrateRoster()
const pass='QA-only-'+randomBytes(22).toString('hex')
const addUser=db.prepare('INSERT INTO users(id,username,password_hash,role,class_id_ref,grade) VALUES(?,?,?,?,?,7)')
for(const [name,role] of [['demo-teacher','teacher'],['demo-peer','teacher'],['demo-admin','admin']])
 addUser.run(name,name,hashPassword(pass),role,'qa-A')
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
async function read(){
 list.replaceChildren();text.textContent='正在读取…';
 try {
  const token=localStorage.getItem('qa-teacher-token');
  const r=await fetch('${endpoint}',{cache:'no-store',headers:token?{Authorization:'Bearer '+token}:{}});
  if(!r.ok)throw Error();const result=await r.json();
  if(result.ok!==true||!Array.isArray(result.classes)||!result.classes.length)throw Error();
  for(const cls of result.classes){
   const li=document.createElement('li');
   li.textContent=cls.label+' · '+cls.grade+' · '+(cls.state==='open'?'已开放 '+cls.unit+' '+cls.version:'未开放');
   list.append(li);
  }
  text.textContent='仅显示本次授权班级';
 } catch { list.replaceChildren();text.textContent='本班练习暂不可用：没有当前授权或会话失效。'; }
}
document.querySelector('button').addEventListener('click',read);read();
</script></html>`
const settings={...process.env}
async function withApp(delta,enabled,fn){
 const app=express();app.use('/api/auth',express.json(),authRoutes)
 const mount=mountStudyTeacherOpening(app,{env:{...settings,...delta},quiz,readOnly:true})
 assert.equal(Boolean(mount),enabled)
 if(mount)app.get(pagePath,(_req,res)=>{res.set('Cache-Control','no-store');res.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");res.type('html').send(html)})
 const srv=app.listen(0,'127.0.0.1')
 try{await once(srv,'listening');return await fn('http://127.0.0.1:'+srv.address().port)}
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
try{await withApp({},true,async origin=>{
 const addGrant=db.prepare('INSERT INTO qa_study_teacher_grants VALUES (?,?,?,NULL)')
 addGrant.run('demo-teacher','qa-A','G7');addGrant.run('demo-teacher','qa-C','G7')
 db.prepare('INSERT INTO qa_study_openings VALUES (?,?,?,?,?,?)').run('qa-A',grade,unit,version,draft.digest,1)
 db.prepare('INSERT INTO qa_study_openings VALUES (?,?,?,?,?,?)').run('qa-B',grade,unit,version,draft.digest,2)
 const login=async username=>{
  const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:pass})})
  assert.equal(r.status,200);return r.json()
 }
 const teacher=await login('demo-teacher'),peer=await login('demo-peer'),admin=await login('demo-admin')
 assert.equal(teacher.user.role,'teacher');assert.equal(admin.user.role,'admin')
 const su=await fetch(origin+'/api/auth/student/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({studentNo:'990858777',realName:'绝不能出现的名单测试标记'})})
 assert.equal(su.status,200);const student=await su.json()
 const headers=x=>x?{Authorization:'Bearer '+x}:{}
 const read=(x,suffix='')=>fetch(origin+endpoint+suffix,{headers:headers(x?.token)})
 const before=db.prepare('SELECT total_changes()').pluck();const baseline=before.get()
 for(const auth of [peer,admin,student]){
  const blocked=await read(auth);assert.equal(blocked.status,403)
  assert.deepEqual(await blocked.json(),{ok:false,code:'CLASS_STATUS_UNAVAILABLE'})
 }
 assert.equal((await read(null)).status,401)
 assert.equal((await read(teacher,'?classId=qa-B')).status,400)
 assert.equal((await fetch(origin+previewPath+'/teacher-opening',{method:'POST',headers:headers(teacher.token)})).status,404)
 assert.equal((await fetch(origin+endpoint,{method:'POST',headers:headers(teacher.token)})).status,404)
 const good=await read(teacher)
 assert.equal(good.headers.get('cache-control'),'private, no-store')
 const data=await good.json()
 assert.deepEqual(data,{ok:true,classes:[{label:'虚构本班乙',grade:'G7',state:'closed'},
  {label:'虚构本班甲',grade:'G7',state:'open',unit,version}]})
 assert.doesNotMatch(JSON.stringify(data),/权限外班|名单测试标记|990858777|classId|digest/)
 assert.equal(before.get(),baseline)
 for(const width of [1280,390]){
  const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'}),p=await c.newPage()
  const edges=[],outside=[],err=[]
  await p.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.origin);return route.abort()}
    edges.push([route.request().method(),u.pathname]);return route.continue()})
  p.on('pageerror',e=>err.push(e.message))
  await p.goto(origin+pagePath)
  const none=p.getByText('本班练习暂不可用',{exact:false})
  await none.waitFor()
  await p.evaluate(t=>localStorage.setItem('qa-teacher-token',t),teacher.token)
  await p.reload()
  await p.getByText('仅显示本次授权班级').waitFor()
  assert.equal(await p.locator('#classes li').count(),2)
  assert.doesNotMatch(await p.locator('body').innerText(),/权限外班|名单测试标记|990858777/)
  const revoke=db.prepare("UPDATE qa_study_teacher_grants SET revoked_at=? WHERE teacher_id='demo-teacher'")
  revoke.run(Date.now());const after=before.get()
  await p.getByRole('button',{name:'重新读取'}).click();await none.waitFor()
  assert.equal(await p.locator('#classes li').count(),0);assert.equal(before.get(),after)
  revoke.run(null)
  assert.deepEqual(edges.map(([method])=>method),edges.map(()=> 'GET'))
  assert(edges.every(([,p])=>p===pagePath||p===endpoint||p==='/favicon.ico'))
  assert.deepEqual(outside,[]);assert.deepEqual(err,[])
  await c.close()
  console.log('PASS teacher read-only same-origin Edge '+width+' no students/out-of-grant data; signed revoke clears UI')
 }
})}finally{await browser.close();quiz.close();db.close()}
