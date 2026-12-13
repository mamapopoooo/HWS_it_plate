
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn,spawnSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const qaRoot=dirname(fileURLToPath(import.meta.url));
const launcher=join(qaRoot,'study-coins-demo.mjs');
const tools=process.env.MOJING_PLAYWRIGHT_ROOT;
const pkg=tools?pathToFileURL(join(tools,'package.json')):new URL('../../../package.json',import.meta.url);
const {chromium}=createRequire(pkg)('playwright-core');
const env={...process.env,NODE_ENV:'development',MOJING_STUDY_DEMO:'1',MOJING_STUDY_VERSION_DEMO:'1'};
for(const off of [{MOJING_STUDY_DEMO:'0'},{NODE_ENV:'production'}]){
 const x=spawnSync(process.execPath,[launcher],{cwd:qaRoot,encoding:'utf8',env:{...env,...off},windowsHide:true,timeout:5000});
 assert.equal(x.status,1);assert.match(x.stderr,/Windows loopback QA only/);assert.doesNotMatch(x.stdout,/http:\/\/127\.0\.0\.1:/);
}
console.log('PASS DEV version gate default off and unavailable in production');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const waitClose=child=>new Promise(resolve=>child.once('exit',resolve));
function launch(settings=env){
 const child=spawn(process.execPath,[launcher],{cwd:qaRoot,env:settings,windowsHide:true,stdio:['ignore','pipe','pipe']});
 let log='',errors='';
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
 child.stderr.on('data',x=>{errors+=x;});
 const url=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No loopback from fixture '+log+' '+errors)),8000);
  child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('exit',code=>{clearTimeout(timer);reject(Error('Fixture exited '+code+' '+errors));});
  child.stdout.on('data',x=>{log+=x;const m=log.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0]);}});
 });
 return {child,url};
}
const onlyMetadata=(obj)=>assert(!/(?:accepted|answerKey|correctOption|explanation|digest|serverOnly)/iu.test(JSON.stringify(obj)));
const isChanged=q=>q.prompt.includes('版本校验口令');
function answerPack(group,changedAnswer){
 return Object.fromEntries(group.questions.map(q=>{
   if(isChanged(q))return [q.id,changedAnswer];
   const expr=q.prompt.match(/(\d+)\s*×\s*(\d+)/u);assert(expr);
   return [q.id,String(Number(expr[1])*Number(expr[2]))];
 }));
}
async function actionResult(page,origin,route,selector){
 const [r]=await Promise.all([page.waitForResponse(x=>x.url()===origin+'/api/'+route&&x.request().method()==='POST'),page.locator(selector).click()]);
 assert(r.ok(),route+' '+r.status());return r.json();
}
try{
 const unavailable=launch({...env,MOJING_STUDY_VERSION_DEMO:'0'})
 try{
   const u=await unavailable.url
   const r=await fetch(new URL('/api/simulate-v2',u),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({checked:true})})
   assert.equal(r.status,404)
   const state=await (await fetch(new URL('/api/state',u))).json()
   assert(!Object.hasOwn(state,'activeVersion'))
 }finally{
   if(unavailable.child.exitCode===null){const closing=waitClose(unavailable.child);unavailable.child.kill();await closing}
 }
 for(const [width,height,mobile] of [[1280,800,false],[390,844,true]]){
  const run=launch();
  let context;
  try{
   const url=await run.url,origin=new URL(url).origin;
   context=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',reducedMotion:'reduce'});
   const page=await context.newPage(),blocked=[],errors=[];page.setDefaultTimeout(10000);
   await context.route('**/*',r=>{const h=r.request().url();if(h.startsWith(origin+'/')||/^(about:|data:)/.test(h))return r.continue();blocked.push(h);return r.abort();});
   page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
   const text=s=>page.locator(s).innerText();
   await page.waitForFunction(()=>document.querySelector('#active-bank-version').textContent==='v1');
   assert(await page.locator('#simulate-v2').isDisabled());
   const first=await actionResult(page,origin,'start','#start');
   onlyMetadata(first);assert.equal(first.questions.length,5);assert(first.questions.every(q=>q.version==='v1'));
   assert.equal(first.questions.filter(isChanged).length,1);assert.equal(await text('#attempt-version'),'v1');
   assert(!/5000|6000/.test(await text('#questions')),'sensitive answer never in question DOM');
   const originalIdList=first.questions.map(q=>q.id),target=first.questions.find(isChanged).id;
   const forbidden=await page.request.post(origin+'/api/simulate-v2',{data:{checked:true,version:'v999'}});assert.equal(forbidden.status(),400);
   assert.equal(await text('#active-bank-version'),'v1');
   await page.locator('#version-approve-checkbox').check();
   const changed=await actionResult(page,origin,'simulate-v2','#simulate-v2');
   assert.equal(changed.stage,'simulated-approved');assert.equal(changed.published,false);assert.equal(changed.grants,false);onlyMetadata(changed);
   assert.equal(await text('#active-bank-version'),'v2');assert.equal(await text('#attempt-version'),'v1');
   assert.deepEqual(await page.locator('.question').evaluateAll(xs=>xs.map(x=>x.dataset.id)),originalIdList);
   const oldAnswers=answerPack(first,'5000');
   for(const [i,q] of first.questions.entries())await page.locator('.question').nth(i).locator('input').fill(oldAnswers[q.id]);
   const graded=await actionResult(page,origin,'submit','#submit');
   assert.equal(graded.correct,5);assert(graded.results.every(q=>q.version==='v1'));
   const credit=await actionResult(page,origin,'claim','#claim');
   assert.equal(credit.state.coins,10);assert.equal(credit.state.classroom,0);
   const replay=await page.request.post(origin+'/api/submit',{data:{id:first.id,answers:oldAnswers}});
   const again=await replay.json();assert.equal(again.replayed,true);assert.deepEqual(again.results,graded.results);
   const conflict=await page.request.post(origin+'/api/submit',{data:{id:first.id,answers:{...oldAnswers,[target]:'6000'}}});
   assert.equal((await conflict.json()).code,'ATTEMPT_CLOSED');
   const replayCredit=await page.request.post(origin+'/api/claim',{data:{attemptId:first.id}});
   assert.equal((await replayCredit.json()).receipt,credit.receipt);
   const todayV2=await actionResult(page,origin,'start','#start');
   onlyMetadata(todayV2);assert(todayV2.questions.every(q=>q.version==='v2'&&!originalIdList.includes(q.id)));
   assert.equal(await text('#attempt-version'),'v2');
   const newAnswers=answerPack(todayV2,'6000');
   for(const [i,q] of todayV2.questions.entries())await page.locator('.question').nth(i).locator('input').fill(newAnswers[q.id]);
   const v2same=await actionResult(page,origin,'submit','#submit');assert.equal(v2same.correct,5);
   const repeated=await actionResult(page,origin,'claim','#claim');
   assert.equal(repeated.replayed,true);assert.equal(repeated.receipt,credit.receipt);assert.equal(repeated.state.coins,10);
   await actionResult(page,origin,'next-day','#next-day');
   const next=await actionResult(page,origin,'start','#start');onlyMetadata(next);
   assert(next.questions.some(q=>q.id===target&&q.version==='v2'),'same stable question must appear on the next day');
   assert(!/5000|6000/.test(await text('#questions')));
   const nextAnswers=answerPack(next,'6000');
   for(const [i,q] of next.questions.entries())await page.locator('.question').nth(i).locator('input').fill(nextAnswers[q.id]);
   const gradedNext=await actionResult(page,origin,'submit','#submit');assert.equal(gradedNext.correct,5);
   assert(gradedNext.results.find(q=>q.id===target)?.correct,'new mapped answer applied');
   const nextReward=await actionResult(page,origin,'claim','#claim');assert.equal(nextReward.state.coins,20);assert.equal(nextReward.state.classroom,0);
   assert(await page.evaluate(()=>innerWidth===window.visualViewport.width&&document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
   console.log('PASS '+width+'x'+height+' DEV fixture: v1 remains, v2 new only and changed answer next day, no answer leak, one reward/day, no network leaks');
  }finally{
   if(context)await context.close();
   if(run.child.exitCode===null&&run.child.signalCode===null){const waiting=waitClose(run.child);run.child.kill();await waiting;}
  }
 }
}finally{await browser.close();}
