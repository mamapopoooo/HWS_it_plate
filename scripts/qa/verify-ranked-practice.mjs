
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import { join } from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {once} from "node:events";
assert.equal(process.platform,"win32","This Edge rehearsal is Windows-only");
const root=process.argv[2]??fileURLToPath(new URL("../../",import.meta.url)), readCommit=process.argv[3]??"HEAD";
assert.match(readCommit,/^(?:HEAD|[a-fA-F0-9]{7,40})$/,"Expected HEAD or a commit hash");
if(!root) throw new Error("Usage: node mojing-ranked-e2e.mjs <RC checkout> [expected commit]");
process.chdir(root);
process.env.GIT_OPTIONAL_LOCKS="0";
const check=spawnSync("git",["-C",root,"diff","--quiet",readCommit,"--","server","src/pages/RankedPractice.vue","src/router/index.ts","src/api","docs/seeds","docs/previews/mojing-six-tactics-v8.html","package-lock.json"],{encoding:"utf8"});
assert.equal(check.status,0,"Relevant checkout differences from "+readCommit+"; choose the actual target commit first. "+check.stderr);
const require=createRequire(pathToFileURL(join(root,"package.json")));
const mod=p=>import(pathToFileURL(join(root,p)).href);
const html=spawnSync("git",["-C",root,"show",readCommit+":docs/previews/mojing-six-tactics-v8.html"],{encoding:"utf8",maxBuffer:8e6});
assert.equal(html.status,0,html.stderr);assert(html.stdout.includes("const injectedPractice = null;"));
process.env.PET_GARDEN_DB=":memory:";process.env.NODE_ENV="development";process.env.PET_GARDEN_RANKED_PRACTICE="1";
const {db,initDb}=await mod("server/db.js");
const sqlite=db.prepare("PRAGMA database_list").all();assert(sqlite.every(x=>!x.file),"not an in-memory DB");
initDb();(await mod("server/game/migrate-v2.js")).migrateV2();(await mod("server/game/migrate-v3.js")).migrateV3();(await mod("server/game/migrate-roster.js")).migrateRoster();
(await mod("server/game/import-seeds.js")).importSeeds();(await mod("server/utils/userSchema.js")).ensureUserColumns();
const {generateToken}=await mod("server/utils/token.js");
const role='student', grade=7, cl='qa-practice-class';
db.prepare("INSERT INTO classes (id,name) VALUES (?,?)").run(cl,"QA Seed Class");
const create=(id,no,name,rank)=>{
 db.prepare("INSERT INTO users (id,username,password_hash,role,real_name,grade,class_id_ref,is_guest,game_points) VALUES (?,?,?,?,?,?,?,0,0)").run(id,no,"",role,name,grade,cl);
 db.prepare("INSERT INTO students (id,student_no,name,grade,class_id) VALUES (?,?,?,?,?)").run(id+"-roster",no,name,grade,cl);
 if(rank){const s=db.prepare("SELECT id FROM seasons WHERE is_active=1").get();db.prepare("INSERT INTO pvp_rankings (user_id,season_id,points,tier) VALUES (?,?,?,?)").run(id,s.id,...rank);}
};
create("qa-rank-silver","990099901","QA Synthetic Silver",[1120,"silver"]);create("qa-rank-far","990099902","QA Synthetic Unmatched",[1200,"silver"]);create("qa-rank-new","990099903","QA Synthetic Unranked",null);
const app=require("express")();
const runId=randomUUID(), instanceHeader="x-mojing-qa-run";
app.get("/api/v2/battle/practice/match",(_req,res,next)=>{res.set(instanceHeader,runId);next();});
app.use("/api/v2",(await mod("server/routes/game-v2.js")).default);
const prodFlag=await (async()=>{process.env.NODE_ENV="production";try{return (await import(pathToFileURL(join(root,"server/routes/game-v2.js")).href+"?qa-production-check")).default;}finally{process.env.NODE_ENV="development";}})();
const noFlag=await (async()=>{process.env.PET_GARDEN_RANKED_PRACTICE="0";try{return (await import(pathToFileURL(join(root,"server/routes/game-v2.js")).href+"?qa-flag-off-check")).default;}finally{process.env.PET_GARDEN_RANKED_PRACTICE="1";}})();
const routeName="/battle/practice/match";
assert(!prodFlag.stack.some(x=>x.route?.path===routeName));assert(!noFlag.stack.some(x=>x.route?.path===routeName));console.log("PASS same route file has no route in production or with flag off");
const http=app.listen(0,"127.0.0.1");await once(http,"listening");
let vite,browser;
try{
const api="http://127.0.0.1:"+http.address().port+"/api/v2"+routeName;
const get=async id=>{const x=await fetch(api,{headers:id?{authorization:"Bearer "+generateToken(id)}:{}});return [x.status,await x.json()];};
const before=db.prepare("SELECT total_changes() AS n").get().n;
const [s,result]=await get("qa-rank-silver");assert.equal(s,200);assert.deepEqual(result,{mode:"practice",playerScore:1120,opponent:{kind:"ranked-ai",id:"practice-silver",tier:"SILVER",score:1100,teams:["pet_qinglong","pet_zhuque","pet_yinyu"],rankedSettlement:false,rewardEnabled:false}});
assert.equal((await get())[0],401);assert.equal((await get("qa-rank-far"))[1].code,"NO_SAME_TIER_AI");assert.equal((await get("qa-rank-new"))[1].code,"RANK_NOT_INITIALIZED");
console.log("PASS actual DEV Express + SQLite schema/real seed + signed fixture: configured same-tier, no-match, no-rank, no-login");
const {createServer}=await mod("node_modules/vite/dist/node/index.js");
const {default:vue}=await mod("node_modules/@vitejs/plugin-vue/dist/index.mjs");
vite=await createServer({root,configFile:false,base:"/pet-garden/",cacheDir:mkdtempSync(join(tmpdir(),"ranked-qa-vite-")),plugins:[{name:"pinned-rank-preview",enforce:"pre",load(id){if(id.includes("mojing-six-tactics-v8.html?raw"))return "export default "+JSON.stringify(html.stdout);}},vue()],resolve:{alias:{"@":join(root,"src")}},server:{middlewareMode:true,hmr:false,watch:{ignored:["**/*"]}}});
app.use(vite.middlewares);
const origin="http://127.0.0.1:"+http.address().port;
const qaRequire=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(pathToFileURL(join(process.env.MOJING_PLAYWRIGHT_ROOT,"package.json"))):require;
let pw;try{pw=qaRequire("playwright-core");}catch(err){throw Error("Install playwright-core in the RC project or set MOJING_PLAYWRIGHT_ROOT to an existing tooling directory containing it.",{cause:err});}
const {chromium}=pw;
browser=await chromium.launch({headless:true,...(process.env.MOJING_EDGE_EXE?{executablePath:process.env.MOJING_EDGE_EXE}:{channel:"msedge"})});
for(const [width,height] of [[1280,800],[390,844],[320,520]]){
const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce",serviceWorkers:"block"});
await context.addInitScript(({token})=>{if(window===window.top){localStorage.setItem("token",token);localStorage.setItem("user",JSON.stringify({id:"qa-rank-silver",role:"student",grade:7}));}},{token:generateToken("qa-rank-silver")});
const page=await context.newPage(),requests=[],failures=[];
const blocked=[];await page.route("**/*",route=>{const url=route.request().url();if(url.startsWith(origin+"/")||/^(about:|data:|blob:)/.test(url))return route.continue();blocked.push(url);return route.abort();});
page.on("request",r=>{if(r.url().includes("/api/"))requests.push([r.method(),new URL(r.url()).pathname]);});page.on("pageerror",e=>failures.push(e.message));
await page.goto(origin+"/pet-garden/duel",{waitUntil:"domcontentloaded"});
await page.getByRole("link",{name:"六宠同段 AI 演练（仅开发）"}).click();await page.waitForURL("**/duel/practice");requests.length=0;
// Qoder CN review: main-frame binding excludes frame or worker initiated requests.
const watchMatch=()=>page.waitForResponse(response=>response.url()===origin+"/api/v2"+routeName&&response.request().method()==="GET"&&response.request().frame()===page.mainFrame());
const [browserMatch]=await Promise.all([watchMatch(),page.getByRole("button",{name:"匹配同段 AI",exact:true}).click()]);
assert.equal(browserMatch.status(),200);assert.equal(browserMatch.headers()[instanceHeader],runId);
assert.deepEqual(await browserMatch.json(),result);
const frame=page.frameLocator("iframe");await frame.locator("#round").waitFor({state:"visible"});
const stage=await page.locator("iframe").boundingBox();
assert(stage && stage.y+stage.height<=height+1 && stage.x+stage.width<=width+1,"Battle frame must fit within the viewport");
assert(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),"Matching shell must not require scrolling during rounds");
const lock=await frame.locator("#rest").boundingBox();
assert(lock && lock.y+lock.height<=height+1,"Round control must stay visible on short screens");
assert.match(await frame.locator("#round").innerText(),/白银 1120 vs 1100/);
assert.equal(await frame.locator(".pet").count(),6);
assert.equal(await frame.locator(".pet img:visible").count(),6);assert.equal(await frame.locator("[data-rank]:visible").count(),0);
assert.equal(await frame.locator(".side:not(.enemy) .pet").count(),3);assert.equal(await frame.locator(".side.enemy .pet").count(),3);
assert.equal(new Set(await frame.locator(".pet").evaluateAll(xs=>xs.map(x=>x.getAttribute("data-id")))).size,6);
const compare=page.getByLabel('起始生命');
assert.equal(await compare.inputValue(),'original');
const health=()=>frame.locator('#ranked-own-order').evaluate(()=>[...roster('p'),...roster('e')].map(p=>[p.hp,p.max]));
const original=await health();
assert.deepEqual(original,[[78,78],[62,62],[86,86],[78,78],[62,62],[86,86]]);
await compare.selectOption('37');
await frame.locator('#ranked-own-order').waitFor();
assert.deepEqual(await health(),Array.from({length:6},()=>[37,37]));
await compare.selectOption('original');
await frame.locator('#ranked-own-order').waitFor();
assert.deepEqual(await health(),original);
const child=page.frames().find(x=>x!==page.mainFrame());
const own=frame.locator('#ranked-own-order'), oldTimeline=frame.locator('#timeline'), ownRows=own.locator('li');
assert.ok(await own.getByText('预计出手 · 只显示我方。同速及对手行动可能改变结果。',{exact:true}).isVisible());
assert.ok(await oldTimeline.isHidden());assert.equal(await oldTimeline.getAttribute('aria-hidden'),'true');
assert.equal(await oldTimeline.evaluate(node=>{node.tabIndex=0;node.focus();return document.activeElement===node}),false);
assert.doesNotMatch(await frame.locator('body').ariaSnapshot(),/list "行动顺序"/);
assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts');
const choose=async(id,move)=>{await frame.locator('[data-tab="'+id+'"]').click();await frame.locator('[data-tile="'+move+'"]').click();};
await choose('p1','hit');await choose('p2','heal');await choose('p3','ward');
await own.getByText('慢疗：目标先倒会落空。',{exact:true}).waitFor();
const actual=await ownRows.evaluateAll(xs=>xs.map(x=>[x.dataset.actor,x.dataset.move,Number(x.dataset.initiative)]));
const expected=await child.evaluate(()=>[['p1','hit'],['p2','heal'],['p3','ward']].map(([p,m])=>[p,m,pick(p).speed+resolveSixRound.moveRule(m).offset]).sort((a,b)=>b[2]-a[2]));
assert.deepEqual(actual,expected);assert.equal(await own.locator('[data-team="e"]').count(),0);
await choose('p2','hit');
assert.ok(await own.getByText('慢疗：目标先倒会落空。',{exact:true}).isHidden());
await frame.locator('#rest').click();await child.waitForFunction(()=>!running);
assert.equal(await ownRows.count(),0);
for(let i=0;i<12;i++){
 const branches=await frame.locator("button[data-tab]:enabled").count();if(!branches)break;
 for(const id of ["p1","p2","p3"]){const tab=frame.locator('[data-tab="'+id+'"]');if(await tab.isEnabled()){await tab.click();await frame.locator('[data-tile="hit"]').click();}}
 const rest=frame.locator("#rest");if(!await rest.isEnabled())break;
 await rest.click();await page.waitForFunction(()=>{const iframe=document.querySelector("iframe");return !!iframe},{timeout:2000});
 await child.waitForFunction(()=>!running);
 if(await child.evaluate(()=>!!result))break;
}
assert(await child.evaluate(()=>!!result));assert.deepEqual(requests.filter(([,p])=>p.includes("/battle")), [["GET","/api/v2/battle/practice/match"]]);assert.deepEqual(failures,[]);assert.deepEqual(blocked,[]);
assert.equal(db.prepare("SELECT total_changes() AS n").get().n,before);
await page.evaluate(token=>{localStorage.setItem("token",token);},generateToken("qa-rank-far"));
const [browserNoMatch]=await Promise.all([watchMatch(),page.getByRole("button",{name:"重新匹配",exact:true}).click()]);
assert.equal(browserNoMatch.status(),404);assert.equal(browserNoMatch.headers()[instanceHeader],runId);
await page.getByText("没有同段近分对手。不会跨段匹配。",{exact:true}).waitFor();
assert.equal(await page.locator("iframe").count(),0);
assert.equal(db.prepare("SELECT total_changes() AS n").get().n,before);
assert.deepEqual(failures,[]);assert.deepEqual(blocked,[]);
console.log("PASS Edge "+width+"x"+height+": pinned six-pet V8, six unique visible 3v3, own-only order switch and heal risk, current instance 200/404, full battle one GET, zero database writes");
await context.close();
}
} finally {
if(browser)await browser.close();if(vite)await vite.close();await new Promise(resolve=>http.close(resolve));db.close();
}
