// HUMAN_PVP_QA_ONLY: invitation and room administration are local.
import http from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { HUMAN_PVP_MAP_V3 } from './six-human-pvp-map.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { openHumanPvpRoom } from './six-human-pvp.mjs'

const lobbyPage=readFileSync(new URL('./six-friendly-lobby.html',import.meta.url))
const pvpPage=readFileSync(new URL('./six-human-pvp.html',import.meta.url))
const keys=(value,exact)=>value && typeof value==='object' && !Array.isArray(value)&&Object.keys(value).sort().join()===exact
const response=(status,value)=>({status,value})
const unavailable=()=>response(404,{code:'INVITE_UNAVAILABLE'})
const frozenMode={mode:'friendly',ranked:false,rewardEnabled:false}

export function createFriendlyInvites(db,{enabled=false,lookupTarget,clock=Date.now,ttlMs=120000,canStart=()=>true,prepareRoster}={}){
 if(!enabled||process.env.NODE_ENV!=='development'||typeof lookupTarget!=='function')throw Error('friendly invitations QA disabled')
 if(!Number.isSafeInteger(ttlMs)||ttlMs<100||ttlMs>600000)throw Error('invalid invite expiry')
 db.exec(`CREATE TABLE IF NOT EXISTS friendly_invites(
  id TEXT PRIMARY KEY,sender TEXT NOT NULL,recipient TEXT NOT NULL,pair_key TEXT NOT NULL,created INTEGER NOT NULL,
  expires INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','rejected','accepted')),CHECK(sender<>recipient));
  CREATE INDEX IF NOT EXISTS friendly_pair ON friendly_invites(pair_key,status,expires);
  CREATE TABLE IF NOT EXISTS friendly_admissions(
   battle TEXT PRIMARY KEY,invite TEXT NOT NULL UNIQUE REFERENCES friendly_invites(id),
   player TEXT NOT NULL,opponent TEXT NOT NULL,accepted INTEGER NOT NULL,CHECK(player<>opponent));`)
 db.exec('CREATE TABLE IF NOT EXISTS friendly_map_versions (battle TEXT PRIMARY KEY REFERENCES friendly_admissions(battle), version TEXT NOT NULL)')
 const saveMap=db.prepare('INSERT INTO friendly_map_versions VALUES(?,?)')
 const loadMap=db.prepare('SELECT version FROM friendly_map_versions WHERE battle=?').pluck()
 const saveRoster=prepareRoster?(() => {
  db.exec('CREATE TABLE IF NOT EXISTS friendly_rosters (battle TEXT PRIMARY KEY REFERENCES friendly_admissions(battle), state TEXT NOT NULL)')
  return db.prepare('INSERT INTO friendly_rosters VALUES (?,?)')
 })():null
 const row=db.prepare('SELECT * FROM friendly_invites WHERE id=?')
 const admission=db.prepare('SELECT * FROM friendly_admissions WHERE invite=?')
 function publicView(invite,actor,now){
  const saved=invite.status==='accepted'?admission.get(invite.id):null
  return {inviteId:invite.id,direction:invite.sender===actor?'sent':'received',
    status:invite.status==='pending'&&now>=invite.expires?'expired':invite.status,
    expiresAt:invite.expires,...(saved?{battleId:saved.battle,...frozenMode}:{})}
 }
 const send=db.transaction((actor,body)=>{
  if(!actor||!keys(body,'recipientCode')||typeof body.recipientCode!=='string'||!/^[A-Z0-9-]{12,24}$/.test(body.recipientCode))return unavailable()
  const recipient=lookupTarget(actor,body.recipientCode)
  if(typeof recipient!=='string'||!recipient||recipient===actor)return unavailable()
  const now=clock(), pair=JSON.stringify([actor,recipient].sort())
  const earlier=db.prepare("SELECT * FROM friendly_invites WHERE pair_key=? AND status='pending' AND expires>?").get(pair,now)
  if(earlier)return earlier.sender===actor?response(200,publicView(earlier,actor,now)):response(409,{code:'INVITE_ALREADY_RECEIVED'})
  const recent=db.prepare('SELECT COUNT(*) AS n FROM friendly_invites WHERE sender=? AND created>?').get(actor,now-600000).n
  if(recent>=3)return response(429,{code:'INVITE_LIMIT'})
  const id=randomUUID()
  db.prepare("INSERT INTO friendly_invites VALUES (?,?,?,?,?,?,'pending')").run(id,actor,recipient,pair,now,now+ttlMs)
  return response(201,publicView(row.get(id),actor,now))
 })
 const decide=db.transaction((actor,body,accepted)=>{
  if(!actor||!keys(body,'inviteId')||typeof body.inviteId!=='string')return unavailable()
  const invite=row.get(body.inviteId)
  // Senders and other accounts cannot answer on the recipient's behalf.
  if(!invite||invite.recipient!==actor)return unavailable()
  const now=clock()
  if(invite.status==='accepted')return accepted?response(200,publicView(invite,actor,now)):response(409,{code:'INVITE_ALREADY_ACCEPTED'})
  if(invite.status==='rejected')return !accepted?response(200,publicView(invite,actor,now)):response(409,{code:'INVITE_REJECTED'})
  if(now>=invite.expires)return response(410,{code:'INVITE_EXPIRED'})
  if(accepted){
   if(!canStart(invite.sender,invite.recipient))return response(409,{code:'FRIENDLY_ROOM_ACTIVE'})
   const state=prepareRoster?.(invite.sender,invite.recipient)
   if(prepareRoster&&!state)return response(409,{code:'FRIENDLY_ROSTER_REQUIRED'})
   const battle=randomUUID()
   db.prepare('INSERT INTO friendly_admissions VALUES (?,?,?,?,?)').run(battle,invite.id,invite.sender,invite.recipient,now)
   saveMap.run(battle,HUMAN_PVP_MAP_V3)
   if(saveRoster)saveRoster.run(battle,JSON.stringify(state))
  }
  db.prepare('UPDATE friendly_invites SET status=? WHERE id=?').run(accepted?'accepted':'rejected',invite.id)
  return response(200,publicView(row.get(invite.id),actor,now))
 })
 return {
  send:(actor,msg)=>send.immediate(actor,msg),
  accept:(actor,msg)=>decide.immediate(actor,msg,true),
  reject:(actor,msg)=>decide.immediate(actor,msg,false),
  inbox:actor=>db.prepare('SELECT * FROM friendly_invites WHERE sender=? OR recipient=? ORDER BY created DESC,id LIMIT 20')
   .all(actor,actor).map(invite=>publicView(invite,actor,clock())),
  latestAdmission:actor=>db.prepare('SELECT * FROM friendly_admissions WHERE player=? OR opponent=? ORDER BY rowid DESC LIMIT 1').get(actor,actor),
  mapVersion:battle=>loadMap.get(battle),
  loadAdmission:battle=>db.prepare('SELECT * FROM friendly_admissions WHERE battle=?').get(battle),
  listAdmissions:()=>db.prepare('SELECT * FROM friendly_admissions ORDER BY rowid').all(),
 }
}

export async function startFriendlyPvp({enabled=false,lookupAccount,lookupTarget,directory,ttlMs,turnMs=30000,clock,arena=null,prepareRoster}={}){
 if(!enabled||process.env.NODE_ENV!=='development'||typeof lookupAccount!=='function'||typeof directory!=='string')throw Error('friendly PvP QA disabled')
 const db=new Sqlite(join(directory,'invites.sqlite'))
 const rooms=new Map()
 function roomFor(a){
  if(!rooms.has(a.battle)){
   if(!/^[a-f0-9-]{36}$/.test(a.battle))throw Error('invalid trusted admission ID')
   const saved=prepareRoster?db.prepare('SELECT state FROM friendly_rosters WHERE battle=?').pluck().get(a.battle):null
   if(prepareRoster&&!saved)throw Error('Missing trusted friendly roster')
   rooms.set(a.battle,openHumanPvpRoom({
    ...(saved?{state:JSON.parse(saved)}:{}),
    enabled:true,accounts:[a.player,a.opponent],roomId:a.battle,filename:join(directory,'room-'+a.battle+'.sqlite'),turnMs,
   }))
  }
  return rooms.get(a.battle)
 }
 const invites=createFriendlyInvites(db,{enabled,lookupTarget,ttlMs,clock,prepareRoster,canStart:(...people)=>
  people.every(actor=>{const current=invites.latestAdmission(actor);return !current||roomFor(current).snapshot(actor).value.outcome!==null})
 })
 for(const saved of invites.listAdmissions())roomFor(saved)
 const inviteCommands={'/friendly/invite':'send','/friendly/accept':'accept','/friendly/reject':'reject'}
 const pvpCommands={'/pvp/snapshot':'snapshot','/pvp/draft':'draft','/pvp/confirm':'confirm'}
 const server=http.createServer(async(req,res)=>{
  const send=(status,value)=>{
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'})
   res.end(JSON.stringify(value))
  }
  const html=(body,isBoard=false)=>{
   const scope=isBoard?"img-src data:; connect-src 'none'; frame-ancestors 'self'":
    "connect-src 'self'; frame-ancestors 'none'"+(arena?"; frame-src 'self'":'')
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; "+scope})
   res.end(body)
  }
  if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return send(403,{code:'ORIGIN_REJECTED'})
  const actor=lookupAccount(req.headers.cookie??'')
  if(!actor)return send(401,{code:'LOGIN_REQUIRED'})
  try{
   if(req.method==='GET'&&req.url==='/friendly')return html(prepareRoster?lobbyPage.toString()
    .replace('const messages={',"const messages={FRIENDLY_ROSTER_REQUIRED:'双方需先回游戏大厅领齐三只灵宠，才能开始。',"):lobbyPage)
   if(req.method==='GET'&&req.url==='/friendly/inbox')return send(200,{invites:invites.inbox(actor),latestBattleId:invites.latestAdmission(actor)?.battle??null})
   if(req.method==='GET'&&req.url==='/pvp'){
    if(!invites.latestAdmission(actor))return send(404,{code:'FRIENDLY_ROOM_MISSING'})
    // Reuse the original human-pvp interface; change only the QA context label and add the return link.
    return html((arena?.shell??pvpPage.toString()).replace('本机双人 QA · 固定合成阵容 · 不计 Rank 或奖励',
     '本机友谊赛 · 固定合成阵容 · 不上分、无奖励').replace('<main>','<main><p><a style="color:#ffe2a6" href="/friendly">返回友谊邀请</a></p>'))
   }
   if(arena&&req.method==='GET'&&req.url==='/pvp/arena'){
    const bound=invites.latestAdmission(actor)
    if(!bound)return send(404,{code:'FRIENDLY_ROOM_MISSING'})
    return html(arena.boardFor?.({battleId:bound.battle,mapVersion:invites.mapVersion(bound.battle)})??arena.board,true)
   }
   if(req.method==='GET'&&(req.url==='/pvp/snapshot'||(arena&&req.url==='/pvp/arena-state'))){
    const accepted=invites.latestAdmission(actor)
    if(!accepted)return send(404,{code:'FRIENDLY_ROOM_MISSING'})
    const out=roomFor(accepted).snapshot(actor)
    if(req.url==='/pvp/arena-state')return send(out.status,out.status===200?arena.project(out.value,{mapVersion:invites.mapVersion(accepted.battle)}):out.value)
    return send(out.status,{...out.value,...frozenMode})
   }
   const command=inviteCommands[req.url]??pvpCommands[req.url]
   if(req.method!=='POST'||!command||command==='snapshot')return send(404,{code:'ROUTE_NOT_FOUND'})
   if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{code:'JSON_REQUIRED'})
   let body
   try{
    let raw=''
    for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,{code:'BODY_TOO_LARGE'})}
    body=JSON.parse(raw)
   }catch{return send(400,{code:'INVALID_JSON'})}
   if(inviteCommands[req.url]){
    const out=invites[command](actor,body)
    if(command==='accept'&&out.status===200&&out.value.battleId)roomFor(invites.loadAdmission(out.value.battleId))
    return send(out.status,out.value)
   }
   const accepted=invites.latestAdmission(actor)
   if(!accepted)return send(404,{code:'FRIENDLY_ROOM_MISSING'})
   const out=roomFor(accepted)[command](actor,body)
   return send(out.status,out.value)
  }catch{return send(503,{code:'FRIENDLY_TEMPORARILY_UNAVAILABLE'})}
 })
 server.listen(0,'127.0.0.1');await once(server,'listening')
 return {origin:'http://127.0.0.1:'+server.address().port,close:async()=>{
  server.close();await once(server,'close')
  for(const room of rooms.values())room.close()
  db.close()
 }}
}
