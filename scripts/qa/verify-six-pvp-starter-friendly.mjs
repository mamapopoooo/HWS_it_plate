
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import Sqlite from 'better-sqlite3'
import { openFriendlyApprovedContact } from '../../candidates/friendly-pvp/approved-contact.mjs'
import { openFriendlyApprovedTerm } from '../../server/utils/friendly-approved-term.mjs'
import { createHumanAdmissionLookup } from './six-human-account-lookup.mjs'
import { startPvpQaLobby } from './six-pvp-qa-lobby.mjs'

assert.equal(process.platform,'win32')
process.env.NODE_ENV='production'
await assert.rejects(()=>startPvpQaLobby({enabled:true,starter:{}}),/disabled/)
process.env.NODE_ENV='development'
const require=process.env.MOJING_PLAYWRIGHT_ROOT?createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json')):createRequire(import.meta.url)
const {chromium}=require('playwright-core')
const manual=process.argv.includes('--open-edge')
const labels=['A 号 · 新手（零持有起步）','B 号 · 好友（已备齐三只）']
const root=mkdtempSync(join(tmpdir(),'mojing-starter-friendly-'))
const db=new Sqlite(join(root,'inventory.sqlite'))
const accounts=['qa-starter-new','qa-starter-peer']
const codes=['QA-STARTER-LEFT','QA-STARTER-RIGHT']
const cookies=accounts.map((_,i)=>'qa_starter='+i)
const templates=['qa-guard','qa-striker','qa-healer'] // Fictional; never profile actual seed pets.
db.exec("CREATE TABLE users (id TEXT, role TEXT, is_guest INT, username TEXT, grade INT, class_id_ref TEXT); CREATE TABLE students (student_no TEXT,grade INT,class_id TEXT); CREATE TABLE seasons (id TEXT,is_active INT); CREATE TABLE pvp_rankings(user_id TEXT,season_id TEXT,points INT,tier TEXT); CREATE TABLE pets_template(id TEXT,is_active INT); CREATE TABLE player_pets(id TEXT PRIMARY KEY,user_id TEXT,template_id TEXT,UNIQUE(user_id,template_id)); CREATE TABLE starter_claims(user_id TEXT PRIMARY KEY); CREATE TABLE funds (user_id TEXT PRIMARY KEY,old_points INT,study_coins INT)")
db.exec("INSERT INTO seasons VALUES('qa-season',1)")
for(const t of templates)db.prepare('INSERT INTO pets_template VALUES(?,1)').run(t)
for(const [i,a] of accounts.entries()){
 db.prepare("INSERT INTO users VALUES(?,'student',0,?,7,'qa-class')").run(a,a)
 db.prepare("INSERT INTO students VALUES(?,7,'qa-class')").run(a)
 if(i)db.prepare("INSERT INTO pvp_rankings VALUES(?,'qa-season',?,'BRONZE')").run(a,900)
 db.prepare('INSERT INTO funds VALUES(?,0,0)').run(a)
}
const owned=db.prepare('SELECT id,template_id FROM player_pets WHERE user_id=? ORDER BY id')
const receipt=db.prepare('SELECT user_id FROM starter_claims WHERE user_id=?')
const claim=db.transaction(actor=>{
 if(!accounts.includes(actor))return null
 if(!receipt.get(actor)){
  assert.equal(owned.all(actor).length,0)
  for(const [i,t] of templates.entries())db.prepare('INSERT INTO player_pets VALUES(?,?,?)').run(actor+'-'+i,actor,t)
  db.prepare('INSERT INTO starter_claims VALUES(?)').run(actor)
 }
 return {count:owned.all(actor).length}
})
const starter={read:actor=>({count:owned.all(actor).length}),claim:actor=>claim.immediate(actor)}
starter.claim(accounts[1]) // Peer is an already-prepared fixture account.
const baseline=()=>[db.prepare('SELECT * FROM funds ORDER BY user_id').all(),db.prepare('SELECT * FROM pvp_rankings ORDER BY user_id').all()]
const funds=baseline()
const policy={ruleVersion:'synthetic-starter-v1',profiles:new Map(
 templates.map((t,i)=>[t,{approved:true,version:'qa-only',hp:37,speed:60-i,skills:['hit',['ward','cleave','heal'][i]]}]))}
const lookup=createHumanAdmissionLookup(db,{policy}), lookupFriendly=createHumanAdmissionLookup(db,{policy,mode:'friendly'})
const ownTeam=actor=>owned.all(actor).map(p=>p.id)
const byCookie=cookie=>accounts[cookies.indexOf(cookie)]??null
const scope={campusId:'qa-campus',termId:'qa-term',clock:()=>1200}
db.exec('CREATE TABLE school_friendly_release_terms(campus_id TEXT,term_id TEXT,starts_at INTEGER,ends_at INTEGER,approved INTEGER);'+
 'CREATE TABLE school_friendly_release_classes(campus_id TEXT,term_id TEXT,class_id TEXT,approved INTEGER);'+
 'CREATE TABLE school_friendly_contact_codes(campus_id TEXT,term_id TEXT,issued_code TEXT,target_id TEXT,enabled INTEGER,expires_at INTEGER);'+
 'CREATE TABLE school_friendly_contact_pairs(campus_id TEXT,term_id TEXT,account_a TEXT,account_b TEXT,consent_a INTEGER,consent_b INTEGER,starts_at INTEGER,expires_at INTEGER,revoked_at INTEGER);')
db.prepare('INSERT INTO school_friendly_release_terms VALUES (?,?,1000,2000,1)').run(scope.campusId,scope.termId)
db.prepare('INSERT INTO school_friendly_release_classes VALUES (?,?,?,1)').run(scope.campusId,scope.termId,'qa-class')
for(const [i,actor] of accounts.entries())db.prepare('INSERT INTO school_friendly_contact_codes VALUES (?,?,?,?,1,1600)').run(scope.campusId,scope.termId,codes[i],actor)
db.prepare('INSERT INTO school_friendly_contact_pairs VALUES (?,?,?,?,1,1,1000,1800,NULL)').run(scope.campusId,scope.termId,...accounts.slice().sort())
const contact=openFriendlyApprovedContact(db,{...scope,readApprovedTerm:openFriendlyApprovedTerm(db,scope)})
const lookupTarget=(actor,code)=>contact.readVisibleContact({...scope,actor,code})
const revoke=db.prepare('UPDATE school_friendly_contact_pairs SET revoked_at=?')
const browser=await chromium.launch({channel:'msedge',headless:!manual,args:['--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
let app
try{
 app=await startPvpQaLobby({enabled:true,accounts,lookupAccount:byCookie,lookup,ownTeam,lookupTarget,
  readOwnContactCode:actor=>codes[accounts.indexOf(actor)],directory:root,starter,lookupFriendly,allowFriendlyRoom:contact.allowNewRoom})
 const errors=[],external=[]
 const pages=await Promise.all(accounts.map(async(_,i)=>{
  const ctx=await browser.newContext({viewport:manual?null:i===0?{width:390,height:844}:{width:1280,height:800},reducedMotion:'reduce',serviceWorkers:'block'})
  await ctx.addCookies([{name:'qa_starter',value:String(i),url:app.origin,httpOnly:true,sameSite:'Strict'}])
  await ctx.route('**/*',route=>{
   const url=new URL(route.request().url())
   if(url.origin===app.origin||url.protocol==='data:')return route.continue()
   external.push(url.origin);return route.abort()
  })
  await ctx.addInitScript(({label,origin})=>{
   if(window!==window.top||location.origin!==origin)return
   document.addEventListener('DOMContentLoaded',()=>{
    document.title=label+' | '+document.title
    const marker=document.createElement('p')
    marker.id='qa-actor-label'
    marker.textContent=label
    document.querySelector('main')?.prepend(marker)
   },{once:true})
  },{label:labels[i],origin:app.origin})
  const page=await ctx.newPage()
  await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{const options=document.getElementById('pvp-action-fallback');if(options)options.open=true}))
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(app.origin+'/lobby')
  return page
 }))
 for(const [i,page] of pages.entries()){
  await page.getByText(labels[i],{exact:true}).waitFor()
  assert.ok((await page.title()).startsWith(labels[i]))
 }
 if(manual){
  console.log('A 号从零持有开始，B 号已备齐三只。接收码只显示在各自大厅。关闭任一窗口或按 Ctrl+C 即退出。')
  await Promise.race([once(process,'SIGINT'),...pages.map(page=>once(page,'close'))])
 }else{
 const [a,b]=pages
 const api=async(i,path,body)=>{
  const r=await fetch(app.origin+path,{method:body===undefined?'GET':'POST',headers:{
   Cookie:cookies[i]??'',...(body===undefined?{}:{'Content-Type':'application/json'})
  },...(body===undefined?{}:{body:JSON.stringify(body)})})
  return {status:r.status,body:await r.json()}
 }
 const first=()=>a.getByText('当前拥有 0 只。先领取，再开始友谊赛。',{exact:true})
 const prepared=p=>p.getByText('已拥有 3 只：守护 · 输出 · 治疗。可参加友谊赛。',{exact:true})
 await first().waitFor();await prepared(b).waitFor()
 for(const p of pages)assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
 assert.equal(lookupFriendly(accounts[0],ownTeam(accounts[0])),null)
 assert.equal((await api(2,'/lobby/starter',{})).status,401)
 assert.equal((await api(0,'/lobby/starter',{actor:accounts[1]})).status,400)
 assert.equal(owned.all(accounts[0]).length,0)
 const enterFriend=p=>p.getByRole('button',{name:'进入友谊邀战',exact:true}).click()
 await Promise.all(pages.map(enterFriend))
 await b.getByLabel('朋友私下分享的接收码').fill(codes[0])
 await b.getByRole('button',{name:'发送友谊邀请',exact:true}).click()
 const accept=()=>a.getByRole('button',{name:'接受邀请',exact:true}).click()
 const before=a.waitForResponse(r=>new URL(r.url()).pathname==='/friendly/accept')
 await accept()
 assert.equal((await before).status(),409)
 await a.getByText('双方需先回游戏大厅领齐三只灵宠，才能开始。',{exact:true}).waitFor()
 assert.equal((await api(0,'/pvp/snapshot')).status,404)
 const noRoom=new Sqlite(join(root,'friendly','invites.sqlite'),{readonly:true,fileMustExist:true})
 try{assert.equal(noRoom.prepare('SELECT COUNT(*) FROM friendly_admissions').pluck().get(),0)}finally{noRoom.close()}
 await a.getByRole('link',{name:'返回游戏大厅',exact:true}).click()
 await first().waitFor()
 await a.getByRole('button',{name:'领取三只试玩灵宠',exact:true}).click()
 await prepared(a).waitFor()
 const firstTeam=ownTeam(accounts[0])
 assert.equal(new Set(firstTeam).size,3)
 assert.equal(lookupFriendly(accounts[0],ownTeam(accounts[1])),null)
 assert.equal(lookup(accounts[0],firstTeam),null)
 assert.deepEqual(lookupFriendly(accounts[0],firstTeam).pets.map(p=>p.skills[1]),['ward','cleave','heal'])
 assert.deepEqual((await api(0,'/lobby/starter',{})).body,{count:3})
 assert.deepEqual(ownTeam(accounts[0]),firstTeam);assert.deepEqual(baseline(),funds)
 assert.equal(db.prepare('SELECT COUNT(*) FROM starter_claims WHERE user_id=?').pluck().get(accounts[0]),1)
 await a.reload();await prepared(a).waitFor()
 assert.equal(await a.getByRole('button',{name:'领取三只试玩灵宠',exact:true}).count(),0)
 await enterFriend(a)
 revoke.run(1200)
 const withdrawn=a.waitForResponse(r=>new URL(r.url()).pathname==='/friendly/accept')
 await accept()
 assert.equal((await withdrawn).status(),404)
 await a.getByText('接收码或邀请不可用。',{exact:true}).waitFor()
 for(const i of [0,1])assert.equal((await api(i,'/pvp/snapshot')).status,404)
 revoke.run(null)
 await accept()
 await Promise.all(pages.map(p=>p.getByRole('link',{name:'进入当前友谊赛'}).click()))
 for(const p of pages)await p.frameLocator('iframe').locator('#arena[data-committed-seq="0"]').waitFor()
 const same=async()=>{
  const [left,right]=await Promise.all(accounts.map((_,i)=>api(i,'/pvp/snapshot')))
  assert.deepEqual([left.status,right.status],[200,200])
  assert.equal(left.body.battleId,right.body.battleId)
  assert.deepEqual([left.body.side,right.body.side].sort(),['enemy','player'])
  return left.body
 }
 const initial=await same()
 assert.deepEqual([initial.mode,initial.ranked,initial.rewardEnabled],['friendly',false,false])
 assert.deepEqual(initial.state.pets.filter(p=>p.side===initial.side).map(p=>p.skills[1]),['ward','cleave','heal'])
 const admitted=new Sqlite(join(root,'friendly','invites.sqlite'),{readonly:true,fileMustExist:true})
 try{
  const stored=JSON.parse(admitted.prepare('SELECT state FROM friendly_rosters WHERE battle=?').pluck().get(initial.battleId))
  assert.deepEqual(stored,initial.state)
 }finally{admitted.close()}
 for(const [i,page] of pages.entries())await page.getByText(labels[i],{exact:true}).waitFor()
 let terminal
 for(let turn=1;turn<=12;turn++){
  for(const p of pages){
   await p.getByText('第 '+turn+' 回合',{exact:true}).waitFor()
   for(const [i,name] of ['甲','乙','丙'].entries()){
    const card=p.getByRole('button',{name:'我方'+name+'灵宠卡',exact:true})
    if(await card.isDisabled())continue
    await card.click()
    const group=p.getByRole('group',{name:'技能按钮',exact:true})
    if(turn===1&&p===a)await group.getByRole('button',{name:['急护','横扫','慢疗'][i],exact:true}).waitFor()
    const rev=await p.evaluate(()=>view.own.revision)
    await group.getByRole('button',{name:'普攻',exact:true}).click()
    await p.getByRole('group',{name:'选择技能目标',exact:true}).getByRole('button').first().click()
    await p.waitForFunction(x=>!busy&&view.own.revision>x,rev)
   }
  }
  await a.getByRole('button',{name:'确认本轮',exact:true}).click()
  await b.getByText('我方草稿已保存，尚未确认 · 对方已确认',{exact:true}).waitFor()
  await b.getByRole('button',{name:'确认本轮',exact:true}).click()
  await Promise.all(pages.map(p=>p.getByText(new RegExp('第 '+turn+' 回合 · 双方确认 · 已结算一次')).waitFor()))
  terminal=await same()
  if(terminal.outcome)break
 }
 assert.ok(terminal?.outcome)
 await Promise.all(pages.map(p=>p.getByText(/对战结束/).waitFor()))
 assert.deepEqual(baseline(),funds);assert.deepEqual(external,[]);assert.deepEqual(errors,[])
 assert.equal(db.prepare('SELECT COUNT(*) FROM player_pets').pluck().get(),6)
 console.log('Windows Edge 390/1280: fictional zero-pet student claimed three real owned QA instances, trusted admission rejected before claim and froze roster after claim; dual-human friendly finished with no points, study coin or Rank effects.')
 }
}finally{
 await browser.close()
 await app?.close()
 db.close()
 for(const sub of ['friendly','ranked']){
  const dir=join(root,sub)
  for(const f of readdirSync(dir)){
   assert.match(f,/^(?:queue|invites|(?:room-)?[a-f0-9-]{36})\.sqlite(?:-(?:journal|wal|shm))?$/)
   unlinkSync(join(dir,f))
  }
  rmdirSync(dir)
 }
 for(const f of readdirSync(root)){
  assert.match(f,/^inventory\.sqlite(?:-(?:journal|wal|shm))?$/);unlinkSync(join(root,f))
 }
 rmdirSync(root)
}
