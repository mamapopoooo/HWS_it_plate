import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const install=process.env.MOJING_PLAYWRIGHT_ROOT;
const require=createRequire(install?pathToFileURL(join(install,'package.json')):new URL('../../../package.json',import.meta.url));
const {chromium}=require('playwright-core');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const title=new URL('./study-bank-preview.html',import.meta.url).href;
try{
 for(const [width,height,mobile] of [[1280,800,false],[390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[],network=[];
  page.on('pageerror',x=>errors.push(x.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
  await page.goto(title);
  const stage=page.locator('#stage'),approval=page.locator('#approval'),confirm=page.locator('#confirm');
  assert(await confirm.isDisabled());assert(await approval.isDisabled());
  await page.locator('#validate').click();
  assert.equal(await page.locator('#status').innerText(),'校验通过，仍为草稿。');
  assert.deepEqual(await page.locator('#summary tbody td').allTextContents(),['G7/demo-multiply','5','5','1']);
  assert.equal(await stage.innerText(),'草稿 · 未发布 · 未发放');assert(await confirm.isDisabled());
  await approval.focus();await page.keyboard.press('Space');assert(await approval.isChecked());assert(await confirm.isEnabled());
  await confirm.click();assert.match(await stage.innerText(),/模拟审核通过.*未发布.*未发放/);
  await page.locator('#min').fill('50');assert(await confirm.isDisabled());assert(!(await approval.isChecked()));
  assert.match(await stage.innerText(),/^草稿/);
  await page.locator('#validate').click();assert.match(await page.locator('#issues').innerText(),/独立可答题不足/);
  await page.locator('#sample-fifty').click();
  await page.locator('#validate').click();assert.deepEqual(await page.locator('#summary tbody td').allTextContents(),['G7/demo-multiply','50','50','10']);
  await page.locator('#sample-invalid').click();await page.locator('#validate').click();
  assert(await confirm.isDisabled());assert(await approval.isDisabled());assert.match(await page.locator('#issues').innerText(),/重复规范题干/);
  assert(await page.evaluate(()=>innerWidth===window.visualViewport.width&&document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log('PASS '+width+'x'+height+': explicit checkbox, draft invalidation, 5/50 capacities, duplicate rejects, no network');
  await ctx.close();
 }
}finally{await browser.close();}
