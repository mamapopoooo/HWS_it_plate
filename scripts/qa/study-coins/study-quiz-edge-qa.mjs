import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const arg=process.argv[2];
if(!arg)throw Error('Usage: node study-quiz-edge-qa.mjs http://127.0.0.1:<port>');
const target=new URL(arg);
const mode=process.argv[3]??'desktop';
if(!['desktop','narrow'].includes(mode))throw Error('Viewport must be desktop or narrow; use a fresh fixture server for each.');
if(target.protocol!=='http:'||target.hostname!=='127.0.0.1'||!target.port||target.username||target.password)throw Error('Explicit loopback URL required');
const toolsRoot=process.env.MOJING_PLAYWRIGHT_ROOT;
const packageLocation=toolsRoot?pathToFileURL(join(toolsRoot,'package.json')):new URL('../../../package.json',import.meta.url);
const {chromium}=createRequire(packageLocation)('playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.MOJING_EDGE_EXE?{executablePath:process.env.MOJING_EDGE_EXE}:{channel:'msedge'})});
const expectedPrice=20;
const loc=(page,name)=>page.locator(name);
async function fixturePage(viewport,mobile=false){
 const context=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await context.newPage();page.setDefaultTimeout(10000);
 const failures=[],blocked=[],nonOk=[];
 page.on('pageerror',e=>failures.push(e.message));
 page.on('response',r=>{if(r.status()>=500)nonOk.push([r.status(),r.url()]);});
 await context.route('**/*',r=>{
  const url=r.request().url();
  if(url.startsWith(target.origin+'/')||/^(?:about|data|blob):/.test(url))return r.continue();
  blocked.push(url);return r.abort();
 });
 await page.goto(target.href,{waitUntil:'domcontentloaded'});
 await loc(page,'#unit').waitFor({state:'visible'});
 return {context,page,verify:()=>{assert.deepEqual(failures,[],'page errors');assert.deepEqual(blocked,[],'off-site requests');assert.deepEqual(nonOk,[],'500 responses')}};
}
function parseProblem(text){
 const m=text.normalize('NFKC').match(/(-?\d+)\s*([+＋−－\-×x*÷/])\s*(-?\d+)/i);
 if(m){
  const a=Number(m[1]),b=Number(m[3]),op=m[2];
  return String(op==='+'||op==='＋'?a+b:/^[-−－]$/.test(op)?a-b:/^[×x*]$/i.test(op)?a*b:a/b);
 }
 if(/synthetic objective item|fictional question|虚构文本/i.test(text))return 'alpha';
 throw Error('No expected synthetic expression in '+text);
}
async function configureGroup(page,unit){
 const old=(await loc(page,'.question').allTextContents()).join('\u001f');
 await loc(page,'#unit').selectOption(unit);
 await loc(page,'#start').click();
 await page.waitForFunction(previous=>{const qs=Array.from(document.querySelectorAll('.question'));return qs.length===5&&(!previous||qs.map(x=>x.textContent).join('\u001f')!==previous);},old);
 const promptTexts=await loc(page,'.question legend').allTextContents();
 assert.equal(promptTexts.length,5);
 assert(promptTexts.every(p=>p.includes(unit==='current'?'×':'−')),'unit must not show stale questions');
 assert.equal((await loc(page,'#feedback').innerText()).trim(),'','old feedback must clear on new group');
}
async function answerGroup(page,correct,verifyPartial=false){
 const q=loc(page,'.question');
 assert.equal(await q.count(),5);
 for(let i=0;i<5;i++){
  const item=q.nth(i),prompt=(await item.locator('h2,h3,h4,legend,[data-prompt]').allTextContents()).join(' ')||await item.innerText();
  const want=parseProblem(prompt), right=i<correct;
  const options=item.locator('input[type=radio]');
  if(await options.count()){
   const values=await options.evaluateAll(o=>o.map(x=>({value:x.value,labels:Array.from(x.labels||[]).map(l=>l.textContent.trim())})));
   const index=values.findIndex(o=>o.value===want||o.labels.some(t=>t===want||t.normalize('NFKC').match(/-?\d+(?:\.\d+)?$/)?.[0]===want));
   assert(index>=0,'correct synthetic option missing: '+JSON.stringify(values));
   await options.nth(right?index:(index+1)%values.length).check();
  }else{
   const input=item.locator('input:not([type=hidden]):not([type=radio]),textarea').first();
   await input.fill(right?want:/^-?\d+$/.test(want)?String(Number(want)+1):'incorrect');
  }
  if(verifyPartial&&i===3)assert(await loc(page,'#submit').isDisabled(),'four answers still incomplete');
 }
 assert(await loc(page,'#submit').isEnabled(),'five answers should enable submit');
 await loc(page,'#submit').click();
 const feedback=loc(page,'#feedback');await feedback.waitFor({state:'visible'});
 await page.waitForFunction(want=>Number(/答对\s*(\d+)\s*[／/]\s*5/u.exec(document.querySelector('#feedback')?.innerText||'')?.[1])===want,correct);
 assert.equal(await loc(page,'#feedback li.good').count(),correct,'per-item correct results');
 assert.equal(await loc(page,'#feedback li.wrong').count(),5-correct,'per-item corrections');
}
async function classroomZero(page){
 const t=(await loc(page,'#classroom').innerText()).normalize('NFKC').match(/-?\d+/)?.[0];
 assert.equal(t,'0','classroom balance stays zero and separate from 学币');
}
async function coins(page){
 const n=(await loc(page,'#coins').innerText()).normalize('NFKC').match(/-?\d+/);
 assert(n,'missing coin count');return Number(n[0]);
}
async function expectCoins(page,value){await page.waitForFunction(n=>Number(document.querySelector('#coins')?.innerText.normalize('NFKC').match(/-?\d+/)?.[0])===n,value);}
async function doClaim(page,expected,canAlreadyBeDisabled=false){
 const b=loc(page,'#claim');
 if((await b.count())&&(await b.isVisible())&&(await b.isEnabled()))await b.click();
 else assert(canAlreadyBeDisabled,'eligible claim must be enabled');
 await expectCoins(page,expected);await classroomZero(page);
}
async function advanceDay(page){
 const previous=await loc(page,'#day').innerText();
 await loc(page,'#next-day').click();
 await page.waitForFunction(old=>document.querySelector('#day')?.textContent!==old,previous);
 // Do not rely on a status sentence; successful next group is the real check.
 await loc(page,'#start').waitFor({state:'visible'});
}
try{
 if(mode==='desktop'){
 const {context,page,verify}=await fixturePage({width:1280,height:800});
 assert.equal(await coins(page),0,'fresh isolated account');await classroomZero(page);
 await configureGroup(page,'current');
 assert(await loc(page,'#submit').isDisabled(),'empty quiz must not submit');
 await answerGroup(page,2,true);
 await page.getByText('先看订正，再练一组变式。',{exact:true}).waitFor();
 assert.equal(await coins(page),0);
 const failed=loc(page,'#claim');
 assert(!(await failed.count())||!(await failed.isVisible())||!(await failed.isEnabled()),'2/5 must not be claimable');
 await configureGroup(page,'review');await answerGroup(page,3);await doClaim(page,10);
 await page.getByText('已领取 10 学币。',{exact:true}).waitFor();
 await configureGroup(page,'review');await answerGroup(page,3);await doClaim(page,10,true);
 await page.getByText('今日学币已领取，不重复发放。',{exact:true}).waitFor();
 const buy=loc(page,'#buy');
 if(await buy.isEnabled())await buy.click();
 await expectCoins(page,10);
 await advanceDay(page);
 await configureGroup(page,'current');await answerGroup(page,3);await doClaim(page,expectedPrice);
 assert(await buy.isEnabled(),'test accessory purchasable after 20 coins');
 await buy.click();await expectCoins(page,0);await classroomZero(page);
 await page.getByText('购买成功：测试饰品。',{exact:true}).waitFor();
 assert(await buy.isDisabled()||/已拥有|已购|已买/.test(await buy.innerText()),'owned state visible or action closed');
 verify();await context.close();
 console.log('PASS Edge 1280x800: 2/5, 3/5, duplicate day, next day purchase, no off-site calls');
 }else{
 const narrow=await fixturePage({width:390,height:844},true);
 await configureGroup(narrow.page,'current');
 const n=narrow.page;
 assert(await n.evaluate(()=>innerWidth===390&&document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at 390px');
 const field=loc(n,'.question input').first();await field.focus();
 assert(await field.evaluate(e=>e===document.activeElement),'cannot keyboard-focus question');
 if(await field.getAttribute('type')==='radio'){await n.keyboard.press('Space');assert(await field.isChecked(),'keyboard did not select an option');}
 await n.keyboard.press('Tab');
 assert(await n.evaluate(()=>document.activeElement!==document.body),'focus lost after keyboard navigation');
 assert(await n.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow after keyboard interaction');
 const action=await loc(n,'#submit').boundingBox();
 assert(action&&action.width>24&&action.height>=32,'submit target too small');
 await answerGroup(n,2,true);assert.equal(await coins(n),0);
 narrow.verify();await narrow.context.close();
 console.log('PASS Edge 390x844: real mobile viewport, no overflow, answer keyboard focus and usable submit target');
 }
}finally{await browser.close();}
