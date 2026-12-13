import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const install=process.env.MOJING_PLAYWRIGHT_ROOT;
const require=createRequire(install?pathToFileURL(join(install,'package.json')):new URL('../../../package.json',import.meta.url));
const {chromium}=require('playwright-core');
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 for(const [width,height,mobile] of [[1280,800,false],[390,844,true]]){
  const ctxt=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  const page=await ctxt.newPage(),errors=[],network=[];
  page.on('pageerror',x=>errors.push(x.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
  await page.goto(new URL('./teacher-study-preview.html',import.meta.url).href);
  assert.equal(await page.locator('#monthly tbody tr').count(),11);
  const last=await page.locator('#monthly tbody tr').last().locator('td').allTextContents();assert.deepEqual(last,["10","Demo-11","10","80.0%","1"]);
  assert.match(await page.locator('#cutoff').innerText(),/第 10 名并列.*11 人.*15 积分/);
  for(const id of ['enable-teacher','grant'])assert(await page.locator('#'+id).isDisabled());
  const monthly=await page.locator('#monthly tbody tr').allTextContents();
  assert(monthly.every(x=>/Demo-\d{2}/.test(x)));assert.match(await page.locator('#sources').innerText(),/课堂授予.*[\s\S]学习满分.*[\s\S]学习月榜/);
  assert(await page.evaluate(()=>innerWidth===window.visualViewport.width&&document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#month').focus();assert(await page.locator('#month').evaluate(x=>document.activeElement===x));
  await page.locator('#month').selectOption('2027-01');assert.match(await page.locator('#cutoff').innerText(),/尚未冻结/);assert.equal(await page.locator('#monthly tbody tr').count(),0);
  await page.locator('#month').selectOption('2026-12');assert.equal(await page.locator('#monthly tbody tr').count(),11);
  assert.equal(await page.locator('#weekly tbody tr').count(),13);
  assert.equal((await page.locator('#weekly tbody tr').first().locator('td').allTextContents())[2],"1");
  await page.locator('#week').fill('2026-12-16');assert.equal((await page.locator('#weekly tbody tr').first().locator('td').allTextContents())[2],"0");
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  await ctxt.close();
  console.log('PASS '+width+'x'+height+' offline teacher preview: frozen standings/tie budget, separate sources, week filter, all actions disabled, no errors/network');
 }
}finally{await browser.close();}
