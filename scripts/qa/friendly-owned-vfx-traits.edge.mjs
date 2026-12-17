
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {createHumanAdmissionLookup} from './six-human-account-lookup.mjs'
import {createOwnedFriendlyV8Views} from './six-friendly-owned-v8.mjs'
import {startFriendlyPvp} from './six-friendly-invites.mjs'
assert.equal(process.platform,'win32')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:'})
const {db,initDb}=await import('../../server/db.js')
assert(db.prepare('PRAGMA database_list').all().every(x=>!x.file));initDb()
for(const n of ['V2','V3','Roster'])(await import('../../server/game/migrate-'+n.toLowerCase()+'.js'))['migrate'+n]()
;(await import('../../server/game/import-seeds.js')).importSeeds()
;(await import('../../server/utils/userSchema.js')).ensureUserColumns()
const luwuQA=process.env.MOJING_LUWU_QA==='1';
const bifangQA=process.env.MOJING_BIFANG_QA==='1';
const zhengQA=process.env.MOJING_ZHENG_QA==='1';
const yinyuQA=process.env.MOJING_YINYU_QA==='1';
const yingzhaoQA=process.env.MOJING_YINGZHAO_QA==='1';
const yangyuQA=process.env.MOJING_YANGYU_QA==='1';
const specialty=yangyuQA?'pet_yangyu':yinyuQA?'pet_yinyu':yingzhaoQA?'pet_yingzhao':'pet_zheng';
const people=['qa-owned-vfx-a','qa-owned-vfx-b']
const old=['pet_luwu','pet_baihu','pet_chiru','pet_yangyu',zhengQA||yingzhaoQA||yinyuQA||yangyuQA?specialty:bifangQA?'pet_bifang':'pet_qinglong','pet_zhuque','pet_xuanwu','pet_yinyu']
const added=['qa_owned_violet_wave_v1','qa_owned_gold_ward_v1']
const testNames=['\u7d2b\u7535\u6f6e\u7075 \u00b7 \u6d4b\u8bd5','\u91d1\u76fe\u5b88\u7075 \u00b7 \u6d4b\u8bd5']
const pickByAccount=people.map((_,i)=>[...old.slice(i*4,i*4+4),added[i]])
const v8=readFileSync(new URL('../../docs/previews/mojing-six-tactics-v8.html',import.meta.url),'utf8')
const sprites=JSON.parse(v8.match(/^const sprites=(.+);$/m)[1])
const original=[...old,...added].map((id,i)=>{const ids=['p3','p1','e1','p2','e2','e2','p3','e3','p2','e3'];return [id,ids[i]]})
const image=new Map(original.map(([id,k])=>{const [,kind,text]=sprites[k].url.match(/^data:image\/(png|webp);base64,(.+)$/);return [id,{kind,bytes:Buffer.from(text,'base64')}] }))
image.set('pet_chiru',{kind:'webp',bytes:readFileSync(new URL('../../scripts/qa/pve-art/pet-chiru-form1.webp',import.meta.url))}); if(!db.prepare("SELECT 1 FROM pets_template WHERE id='pet_chiru'").get())db.prepare("INSERT INTO pets_template(id,name,element,role,description,skills_json,image_prefix,sort_order,is_active) VALUES ('pet_chiru','Chiru','qa','qa','isolated','[]','',1000,1)").run();
if(luwuQA)image.set('pet_luwu',{kind:'webp',bytes:readFileSync(new URL('../../public/pets/luwu/form1.webp',import.meta.url))})
image.set('pet_baihu',{kind:'png',bytes:readFileSync(new URL('../../public/pets/baihu/form1.png',import.meta.url))})
if(bifangQA)image.set('pet_bifang',{kind:'webp',bytes:readFileSync(new URL('./pve-art/pet-bifang-form1.webp',import.meta.url))})
else if(zhengQA||yingzhaoQA||yinyuQA||yangyuQA){image.set(specialty,{kind:yinyuQA||yangyuQA?'png':'webp',bytes:readFileSync(new URL('../../public/pets/'+(yangyuQA?'yangyu/form1.png':yinyuQA?'yinyu/form1.png':yingzhaoQA?'yingzhao/form1.webp':'zheng/form1.webp'),import.meta.url))});if(!db.prepare('SELECT 1 FROM pets_template WHERE id=?').get(specialty))db.prepare("INSERT INTO pets_template(id,name,element,role,description,skills_json,image_prefix,sort_order,is_active) VALUES (?,?,'qa','qa','isolated','[]','',1000,1)").run(specialty,specialty)}
else image.set('pet_qinglong',{kind:'png',bytes:readFileSync(new URL('../../public/pets/qinglong/form1.png',import.meta.url))})
image.set('pet_zhuque',{kind:'png',bytes:readFileSync(new URL('../../public/pets/zhuque/form1.png',import.meta.url))})
image.set('pet_xuanwu',{kind:'png',bytes:readFileSync(new URL('../../public/pets/xuanwu/form1.png',import.meta.url))})
for(const [i,id] of added.entries()){
 db.prepare("INSERT INTO pets_template(id,name,element,role,description,skills_json,image_prefix,sort_order,is_active) VALUES (?,?,'qa','qa','isolated synthetic only','[]','',1000,1)").run(id,testNames[i])
}
const classes=db.prepare("INSERT INTO classes(id,name) VALUES('qa-owned-vfx-class','Synthetic VFX')")
classes.run()
for(const [i,id] of people.entries()){
 db.prepare("INSERT INTO users(id,username,password_hash,role,grade,class_id_ref,game_points) VALUES(?,?, '','student',7,'qa-owned-vfx-class',9)").run(id,id)
 db.prepare("INSERT INTO students(id,student_no,name,class_id,grade) VALUES(?,?,?,'qa-owned-vfx-class',7)").run(id,id,id)
 pickByAccount[i].forEach((t,j)=>db.prepare('INSERT INTO player_pets(id,user_id,template_id,level) VALUES(?,?,?,1)').run(id+'-'+j,id,t))
}
const catalog=new Map([...image.keys()].map(t=>[t,{name:db.prepare('SELECT name FROM pets_template WHERE id=?').pluck().get(t),art:t}]))
const before=()=>['users','pets_template','player_pets','pvp_rankings','game_points_records'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all())
const stable=before(),changes=db.prepare('SELECT total_changes()').pluck().get()
const policy={ruleVersion:'local-qa-owned-vfx-v1',profiles:new Map([
 ...old.map((t,i)=>[t,{approved:true,version:'local-hit-fixture',hp:t==='pet_xuanwu'?45:41+i,speed:t==='pet_chiru'?30:t==='pet_xuanwu'?52:50+i,skills:luwuQA&&t==='pet_luwu'?['hit','ward']:t==='pet_chiru'?['hit','heal']:t==='pet_xuanwu'?['hit','ward']:['hit']}]),
 ...added.map((t,i)=>[t,{approved:true,version:'local-fx-fixture',hp:45,speed:52,skills:['hit',i?'ward':'wave']}]),
])}
const lookup=createHumanAdmissionLookup(db,{mode:'friendly',policy})
const team=(i,list)=>list.map(n=>people[i]+'-'+n)
const picked=[team(0,[luwuQA?0:4,1,2]),team(1,[2,1,0])]
assert.equal(lookup(people[0],[picked[1][0],...picked[0].slice(1)]),null)
assert.equal(lookup(people[1],[picked[0][0],...picked[1].slice(1)]),null)
for(let i=0;i<2;i++){
 if(!luwuQA||i)assert(lookup(people[i],team(i,[0,1,3])).pets.every(p=>p.skills.join()==='hit'))
 const admitted=lookup(people[i],picked[i]);assert.equal(admitted.pets[0].template,i?'pet_xuanwu':luwuQA?'pet_luwu':added[i]);assert.deepEqual(admitted.pets[0].skills,['hit',i||luwuQA?'ward':'wave'])
 assert.equal(admitted.pets[1].skills.join(),'hit');assert.equal(admitted.pets[2].skills.join(),i?'hit':'hit,heal')
}
// Same authoritative roster lookup for both participants; no client selects a skill catalogue.
const prepareRoster=(a,b)=>{
 const admitted=[a,b].map(x=>lookup(x,picked[people.indexOf(x)]));if(admitted.some(x=>!x))return null
 return {energy:{player:45,enemy:45},ownedV8Species:admitted.flatMap(x=>x.pets.map(p=>p.template)),
  pets:admitted.flatMap((x,i)=>x.pets.map((p,j)=>{const side=i?'enemy':'player';return {id:side+j,side,hp:p.hp,max:p.hp,speed:p.speed,shield:0,skills:p.skills}}))}
}
const cookies=people.map(()=>randomUUID())
const directory=mkdtempSync(join(tmpdir(),'owned-fx-v1-'))
const arena=createOwnedFriendlyV8Views({catalog,readPortrait:t=>image.get(t)})
const boot=()=>startFriendlyPvp({enabled:true,directory,turnMs:60000,lookupAccount:raw=>people[cookies.indexOf(raw.replace(/^owned_fx=/,''))]??null,
 lookupTarget:(a,c)=>a===people[0]&&c==='QA-OWNED-FX-RIGHT'?people[1]:null,prepareRoster,arena})
let host,browser
const ask=async(i,path,body)=>{
 const r=await fetch(host.origin+path,{signal:AbortSignal.timeout(5000),headers:{Cookie:'owned_fx='+cookies[i],...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 return {status:r.status,value:await r.json()}
}
const ok=async(i,p,b)=>{const x=await ask(i,p,b);assert(x.status>=200&&x.status<300,JSON.stringify([p,x]));return x.value}
const snap=i=>ok(i,'/pvp/snapshot')
const can=async(page,i,id,allowed,absent)=>{
 const f=page.frameLocator('iframe');await f.locator('#arena[data-committed-seq="0"]').waitFor()
 const button=f.locator('[data-public-id="'+(i?'right':'left')+'-'+id+'"] .standee')
 await button.click();const picker=f.locator('#arena-picker');await picker.waitFor();
 await picker.locator('[data-skill="'+allowed+'"]').waitFor()
 for(const skill of absent)assert.equal(await picker.locator('[data-skill="'+skill+'"]').count(),0)
 await picker.getByRole('button',{name:'\u53d6\u6d88',exact:true}).click()
 await picker.waitFor({state:'hidden'})
}
try{
 host=await boot();assert.equal(new URL(host.origin).hostname,'127.0.0.1')
 const {inviteId}=await ok(0,'/friendly/invite',{recipientCode:'QA-OWNED-FX-RIGHT'})
 const room=await ok(1,'/friendly/accept',{inviteId})
 const sides=await Promise.all([snap(0),snap(1)])
 assert.equal(sides[0].battleId,room.battleId);assert.equal(sides[1].battleId,room.battleId)
 const bad=await ask(0,'/pvp/draft',{battleId:room.battleId,turn:1,revision:sides[0].own.revision,actions:[{actor:'player1',move:'wave',target:null}]})
 assert(bad.status>=400&&bad.status<500);assert.deepEqual((await snap(0)).own.actions,[])
 const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
 const {chromium}=require('playwright-core')
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
 const pages=[]
 for(const [i,width] of [1920,390].entries()){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:i?'reduce':'no-preference'});
  await context.addCookies([{name:'owned_fx',value:cookies[i],url:host.origin,httpOnly:true}]);
  const page=await context.newPage();pages.push(page);await page.goto(host.origin+'/pvp');
  await can(page,i,1,i||luwuQA?'ward':'wave',[i||luwuQA?'wave':'ward'])
  await can(page,i,2,'hit',['wave','ward'])
  const img=await page.frameLocator('iframe').locator('#arena .standee img').evaluateAll(async items=>{await Promise.all(items.map(x=>x.decode()));return items.length});
  assert.equal(img,6)
  await page.frameLocator('iframe').locator('#arena').evaluate(el=>{
   window.qaBifangAdds=0;window.qaZhengHorns=[]
   const observer=new MutationObserver(records=>{
    for(const r of records)for(const node of r.addedNodes){if(node instanceof HTMLElement&&(node.dataset.zhengHorn||node.dataset.yingzhaoSeal||node.dataset.yinyuSeal||node.dataset.yangyuSeal))window.qaZhengHorns.push([node.dataset.zhengHorn||node.dataset.yingzhaoSeal||node.dataset.yinyuSeal||node.dataset.yangyuSeal,node.closest('[data-public-id]')?.dataset.publicId,r.target.isConnected]);if(node instanceof HTMLElement&&node.dataset.bifangEmber==='stamp'){window.qaBifangAdds++;window.qaBifangActor=node.closest('[data-public-id]')?.dataset.publicId}}
   })
   observer.observe(el,{childList:true,subtree:true})
  })
 }
 // Legal same-room drafts and confirms drive the real server resolver.
 const drafts=[
  [(luwuQA?{actor:'player0',move:'ward',target:'player0'}:{actor:'player0',move:'wave',target:null}),{actor:'player1',move:'hit',target:'enemy1'},{actor:'player2',move:'heal',target:'player1'}],
  [{actor:'enemy0',move:'ward',target:'enemy0'},{actor:'enemy1',move:'hit',target:'player1'},{actor:'enemy2',move:'hit',target:'player2'}],
 ];
 for(const [i,actions] of drafts.entries())await ok(i,'/pvp/draft',{battleId:room.battleId,turn:1,revision:(await snap(i)).own.revision,actions});
 for(const [i,page] of pages.entries()){
  await page.waitForFunction(()=>!busy&&view.own.actions.length===3)
  const ack=page.waitForResponse(r=>new URL(r.url()).pathname==='/pvp/confirm')
  await page.locator('#confirm').click();assert.equal((await ack).status(),200)
  if(i===0){assert.equal((await snap(1)).last,null);assert.deepEqual(await page.frameLocator('iframe').locator('#arena').evaluate(()=>window.qaZhengHorns),[]);assert.equal(await page.frameLocator('iframe').locator('#arena').getAttribute('data-bifang-motion-count'),null)}
 }
 const a=await snap(0),b=await snap(1);assert.deepEqual(a.last,b.last);assert.equal(a.seq,1);
 assert.equal(a.mode,'friendly');assert.equal(a.ranked,false);assert.equal(a.rewardEnabled,false);
 assert(a.last.events.some(e=>e.kind==='heal'&&e.actor==='player2'&&e.target==='player1'&&e.amount>0));
 for(const [i,page] of pages.entries()){
  const el=page.frameLocator('iframe').locator('#pvp-round-receipt')
  const rec=await el.locator('summary').textContent();
  assert(rec.includes('回执'));assert.equal(await el.getAttribute('open'),null)
  await el.locator('summary').click()
  assert((await el.locator('li').allTextContents()).some(x=>x.includes('全额吸收')&&x.includes('12')))
  assert((await el.locator('li').allTextContents()).some(x=>x.includes('护盾')&&x.includes('28')))
  assert((await el.locator('li').allTextContents()).some(x=>x.startsWith('治疗')))
  assert(await el.evaluate(n=>n.getBoundingClientRect().right<=innerWidth))
  await el.locator('summary').click()
 }
 const wave=a.last.events.filter(e=>e.kind==='damage'&&e.move==='wave');
 if(luwuQA){assert.equal(wave.length,0);assert(a.last.events.some(e=>e.actor==='player0'&&e.target==='player0'&&e.kind==='shield'&&e.amount===28));}else{
 assert.equal(wave.length,3);assert.deepEqual(wave.map(e=>e.target).sort(),['enemy0','enemy1','enemy2']);
 assert(wave.some(e=>e.target==='enemy0'&&e.loss===0&&e.absorbed===12));}
 assert(a.last.events.some(e=>e.actor==='enemy0'&&e.target==='enemy0'&&e.kind==='shield'&&e.amount===28));
 for(const page of pages)await page.frameLocator('iframe').locator('#arena[data-committed-seq="1"]').waitFor();
 assert.equal(await pages[0].frameLocator('iframe').locator('#arena').getAttribute('data-baihu-motion-count'),'1')
 assert.equal(await pages[1].frameLocator('iframe').locator('#arena').getAttribute('data-baihu-motion-count'),null)
 assert.equal(await pages[0].frameLocator('iframe').locator('#arena').getAttribute('data-zhuque-motion-count'),'1')
 assert.equal(await pages[1].frameLocator('iframe').locator('#arena').getAttribute('data-zhuque-motion-count'),null)
 assert.equal(await pages[0].frameLocator('iframe').locator('#arena').getAttribute('data-xuanwu-motion-count'),'1')
 assert.equal(await pages[1].frameLocator('iframe').locator('#arena').getAttribute('data-xuanwu-motion-count'),null)
 assert.equal(await pages[0].frameLocator('iframe').locator('#arena').getAttribute('data-chiru-motion-count'),'1');assert.equal(await pages[1].frameLocator('iframe').locator('#arena').getAttribute('data-chiru-motion-count'),null)

 assert(a.last.events.some(e=>e.kind==='damage'&&e.actor==='enemy2'&&e.loss>0))
 assert.equal(await pages[0].frameLocator('iframe').locator('#arena').getAttribute('data-qinglong-motion-count'),bifangQA||zhengQA||yingzhaoQA||yinyuQA||yangyuQA?null:'1')
 assert.equal(await pages[1].frameLocator('iframe').locator('#arena').getAttribute('data-qinglong-motion-count'),null)
 assert.equal(await pages[0].frameLocator('iframe').locator('#arena').getAttribute('data-luwu-motion-count'),luwuQA?'1':null)
 assert.equal(await pages[1].frameLocator('iframe').locator('#arena').getAttribute('data-luwu-motion-count'),null)
 for(const [i,page] of pages.entries()){
  const frame=page.frameLocator('iframe')
  const arena=frame.locator('#arena')
  const expected=bifangQA&&i===0?1:0
  assert.equal(await arena.getAttribute('data-bifang-motion-count'),expected?'1':null)
  assert.equal(await arena.evaluate(()=>window.qaBifangAdds),expected)
  if(expected)assert.equal(await arena.evaluate(()=>window.qaBifangActor),'right-3')
  await frame.locator('[data-bifang-ember]').waitFor({state:'detached'});
  const horns=await arena.evaluate(()=>window.qaZhengHorns);
  if(zhengQA||yingzhaoQA||yinyuQA||yangyuQA){assert.equal(horns.length,1);assert.deepEqual(horns[0].slice(0,2),[i?'static':'ink','left-3']);await frame.locator('[data-zheng-horn],[data-yingzhao-seal],[data-yingzhao-wind],[data-yinyu-seal],[data-yinyu-wind],[data-yangyu-seal],[data-yangyu-wind]').waitFor({state:'detached'})}else assert.deepEqual(horns,[])
 }
  await browser.close();browser=null;await host.close();host=await boot();
 const resumed=await snap(0);assert.equal(resumed.battleId,a.battleId);assert.deepEqual(resumed.last,a.last);
 assert.deepEqual(resumed.state.pets.map(p=>[p.id,p.skills]),a.state.pets.map(p=>[p.id,p.skills]));
 assert.deepEqual(before(),stable);assert.equal(db.prepare('SELECT total_changes()').pluck().get(),changes);
 console.log(yangyuQA?'PASS Yangyu: server hit, ordinary/reduced gold sun, exact target, cleanup and no DB writes':yinyuQA?'PASS Yinyu authority, reduced and standard seal, correct target, cleanup, no DB writes':yingzhaoQA?'PASS Yingzhao: two Edge confirms, authoritative hit, ink vs static seal, target and cleanup, no DB writes':zhengQA?'PASS Zheng: two real Windows Edge confirms and one authoritative hit, ink/static impact only after confirm, right actor to left-3, cleanup and no DB writes':bifangQA?'PASS Bifang historical art: authority-bound single-foot stamp, one ignited ember and idle cleanup / reduced motion no stamp; shared receipt unchanged':luwuQA?'PASS Luwu real portrait: authoritative own ward, nine-tail fan 1920 / static 390, other five motions and receipts preserved':'PASS Windows selected owned QA templates only: 1920/390 Edge both own palettes, six true art, owned and plain traits, both UI confirmations, ward 28 and wave x3 incl. absorb 12, reopen retains skills, zero rewards/roster DB writes')
}finally{
 await browser?.close();await host?.close();db.close();
 for(const f of readdirSync(directory)){assert.match(f,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/);unlinkSync(join(directory,f))}
 rmdirSync(directory)
}
