import {resolve} from 'node:path';
import {createServer} from 'vite';import {createRequire} from 'node:module';import assert from 'node:assert/strict';const req=process.env.MOJING_PLAYWRIGHT_ROOT ? createRequire(requirePath(process.env.MOJING_PLAYWRIGHT_ROOT)) : createRequire(import.meta.url);
function requirePath(root){return resolve(root,'package.json')}
const {chromium}=req('playwright-core');
const vite=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true},clearScreen:false});
try{await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
const browser=await chromium.launch({channel:'msedge'});
try{for(const width of [1366,390]){const page=await browser.newPage({viewport:{width,height:820},reducedMotion:'reduce'});page.setDefaultTimeout(12000);page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});await page.route(u=>u.pathname.startsWith('/api/'),r=>r.fulfill({status:503,body:'QA synthetic API unavailable'}));await page.goto(origin+'/pet-garden/lobby');await page.waitForURL(u=>u.pathname.endsWith('/login'));assert.equal(await page.getByRole('button',{name:'试玩云阶广场（本机）'}).count(),0);await page.goto(origin+'/pet-garden/lobby?preview=1');await page.getByRole('button',{name:'试玩云阶广场（本机）'}).click();const plaza=page.frameLocator('iframe[title="云阶广场（离线）"]');await plaza.locator('#avatar[data-sprite-ready="true"]').waitFor();
await plaza.locator('.world-bg').waitFor();assert.equal(await plaza.locator('html').evaluate(()=>self.origin),'null');assert.equal(await plaza.locator('.world-asset').count(),5);await plaza.locator('#links button').nth(2).click();assert.equal(await plaza.locator('#route').innerText(),'模拟入口：/student/shop');assert.equal(await plaza.locator('#route').getAttribute('href'),null);
assert.equal(await plaza.locator('html').evaluate(h=>h.scrollWidth>h.clientWidth),false);await page.getByRole('button',{name:'返回原大厅'}).click();assert.equal(await page.locator('iframe[title="云阶广场（离线）"]').count(),0);await page.getByRole('button',{name:'试玩云阶广场（本机）'}).waitFor();
const direct=await page.goto(origin+'/pet-garden/__qa/cloud-plaza/index.html');
assert.match(direct.headers()['content-security-policy'],/sandbox allow-scripts/);
assert.equal(await page.evaluate(()=>self.origin),'null');
await page.locator('#avatar[data-sprite-ready="true"]').waitFor();
await page.waitForFunction(()=>document.querySelectorAll('.world-asset').length===5&&document.querySelector('.world-bg')?.naturalWidth===3072);
await page.locator('#links button').nth(2).click();assert.equal(await page.locator('#route').getAttribute('href'),null);
await page.close();console.log('PASS real DEV /lobby, '+width);}}finally{await browser.close()}}finally{await vite.close()}
