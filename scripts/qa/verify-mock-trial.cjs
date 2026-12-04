const {chromium}=require(process.env.MOJING_PLAYWRIGHT_MODULE || 'playwright');
const {spawn}=require('child_process');const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const repo=path.resolve(__dirname,'../..'),node=process.execPath;
const out=process.env.MOJING_QA_OUT || fs.mkdtempSync(path.join(os.tmpdir(),'mojing-qa-evidence-'));fs.mkdirSync(out,{recursive:true});
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mojing-browser-mock-'));
const api='http://127.0.0.1:3197/api',site='http://127.0.0.1:4197/pet-garden';
const children=[];let browser;const results=[];
function start(args,env,name){const log=fs.openSync(path.join(out,name+'.log'),'w');const p=spawn(node,args,{cwd:repo,env:{...process.env,...env},stdio:['ignore',log,log],windowsHide:true});children.push(p);return p}
async function ready(url){for(let i=0;i<60;i++){try{if((await fetch(url)).ok)return}catch{}await new Promise(r=>setTimeout(r,250))}throw Error('service unavailable '+url)}
async function json(url,token,data,method){const r=await fetch(api+url,{method:method||(data?'POST':'GET'),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});const body=await r.json();assert(r.ok,JSON.stringify(body));return body}
async function assertFree(port){await new Promise((resolve,reject)=>{const s=require('net').createServer();s.once('error',reject);s.listen(port,'127.0.0.1',()=>s.close(resolve))})}
(async()=>{try{
 await assertFree(3197);await assertFree(4197);
 start(['server/index.js'],{PORT:'3197',PET_GARDEN_DB:path.join(temp,'mock.db'),ADMIN_USERNAME:'qa-mock-admin',ADMIN_PASSWORD:'Only-Mock-Teacher-2026'},'api');
 start(['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4197','--strictPort'],{API_PROXY_TARGET:'http://127.0.0.1:3197'},'vite');
 await ready(api+'/config');await ready(site+'/');
 const login=await json('/v2/auth/admin/login',null,{username:'qa-mock-admin',password:'Only-Mock-Teacher-2026'});
 const token=login.token;
 const original=await json('/v3/roster/students',token,{studentNo:'MOCK-001',name:'模拟甲',className:'七年级模拟班'});
 browser=await chromium.launch({channel:'msedge',headless:true});
 const context=await browser.newContext();await context.addInitScript(({token,user})=>{localStorage.setItem('token',token);localStorage.setItem('user',JSON.stringify(user))},{token,user:{...login.user,role:'admin'}});
 const page=await context.newPage();await page.goto(site+'/teacher');await page.locator('.stu').first().waitFor();
 await page.getByRole('button',{name:'+3',exact:true}).click();await page.getByText('待提交',{exact:false}).first().waitFor();
 await page.locator('.td__flush').click();await page.waitForFunction(()=>document.querySelector('.stu__points')?.textContent?.trim()==='3');
 results.push('实际登录/模拟名单双ID/v2事件提交+3成功');await page.screenshot({path:path.join(out,'01-points.png')});
 const queueKey='mojing-teacher-points-'+login.user.id;
 await page.getByRole('button',{name:'+5',exact:true}).click();await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'[]').length===1,queueKey);
 await json('/v3/roster/students/'+original.id,token,{studentNo:'MOCK-002'},'PUT');
 const newcomer=await json('/v3/roster/students',token,{studentNo:'MOCK-001',name:'模拟乙',className:'七年级模拟班'});
 await page.locator('.td__flush').click();await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'[]').length===0,queueKey);
 const roster=await json('/v3/roster/students',token);assert.equal(roster.students.find(s=>s.id===original.id).gamePoints,8);assert.equal(roster.students.find(s=>s.id===newcomer.id).gamePoints,0);
 results.push('改号+同号新生后，旧快照仅入原身份8分，新生0分');
 await page.evaluate(key=>localStorage.setItem(key,JSON.stringify([{eventId:'mock-old-event-0001',studentNo:'MOCK-001',amount:5,reason:'模拟旧事件'}])),queueKey);
 await page.reload();await page.getByRole('button',{name:'核对下一条旧记录'}).click();await page.getByRole('button',{name:'已人工核对，保留原记录并归档'}).waitFor();
 assert((await page.locator('body').innerText()).includes('mock-old-event-0001'));
 await page.getByRole('button',{name:'已人工核对，保留原记录并归档'}).click();await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'[]').length===0,queueKey);
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key+'-reviewed-legacy')).length,queueKey),1);results.push('旧未入账事件逐条核对，显示原快照并归档，未自动补记');
 const student=await json('/v2/auth/student/login',null,{studentNo:'MOCK-002',realName:'模拟甲'});
 const sc=await browser.newContext();await sc.addInitScript(({token,user})=>{localStorage.setItem('token',token);localStorage.setItem('user',JSON.stringify(user))},{token:student.token,user:{...student.user,role:'student'}});
 const sp=await sc.newPage();const requests=[];
 await sp.route('**/api/v3/pets/my',route=>route.fulfill({json:{pets:[{id:'mock-pet-instance',template_id:'pet_qinglong',template_name:'模拟青龙',tier:3,element:'zhen',form:2,level:1,power:10,awakening_level:1,formImages:{1:'/qa-missing/form1.png',2:'/qa-missing/form2.png'}}]}}));
 await sp.route('**/qa-missing/**',route=>{requests.push(new URL(route.request().url()).pathname);return route.abort()});
 await sp.goto(site+'/student/pets');await sp.locator('.pet-image--glyph').waitFor();await sp.waitForTimeout(1000);assert.deepEqual(requests,['/qa-missing/form2.png','/qa-missing/form1.png']);assert.equal(await sp.locator('img.pet-image').count(),0);await sp.setViewportSize({width:390,height:844});await sp.screenshot({path:path.join(out,'02-missing-glyph-390.png')});results.push('真实Edge有宠物模拟数据：form2→form1各一次，双缺失终止为卦象，390px截图');
 // QD19：实际教师页面粘贴导入后直接记分，模拟新生全程不登录。
 await page.goto(site+'/teacher');await page.locator('.stu').first().waitFor();
 await page.getByRole('button',{name:'导入学生',exact:true}).click();
 await page.locator('.import textarea').fill('990000991 模拟导入新生');
 await page.getByRole('button',{name:'确认导入',exact:true}).click();
 await page.getByText('成功导入 1 人',{exact:true}).waitFor();
 const importedCard=page.locator('.stu').filter({hasText:'模拟导入新生'});
 await importedCard.getByRole('button',{name:'+3',exact:true}).click();
 await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'[]').length===1,queueKey);
 await page.locator('.td__flush').click();
 await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'[]').length===0,queueKey);
 const imported=(await json('/v3/roster/students',token)).students.find(s=>s.studentNo==='990000991');
 assert(imported.userId);assert.equal(imported.gamePoints,3);assert.equal(imported.loggedIn,false);
 results.push('QD19实际页面粘贴导入→立即加3成功，双ID有效，模拟新生未登录');
 await page.screenshot({path:path.join(out,'03-import-immediate-points.png')});
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({results,scope:'all_mock_only',production:false},null,2));console.log(JSON.stringify(results));
}finally{if(browser)await browser.close();for(const p of children)p.kill();fs.writeFileSync(path.join(out,'temporary-db-location.txt'),temp+'\n保留模拟库，不接触默认库。')}})().catch(e=>{console.error(e);process.exitCode=1});
