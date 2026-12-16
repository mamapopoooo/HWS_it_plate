// HUMAN_PVP_QA_ONLY: invitation and room administration are local.
import http from 'node:http'
import { once } from 'node:events'
import { openFriendlyInvites, friendlyMode as frozenMode } from '../../candidates/friendly-pvp/friendly-invitations.mjs'
import { HUMAN_PVP_MAP_V3 } from './six-human-pvp-map.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { openHumanPvpRoom } from './six-human-pvp.mjs'

const lobbyPage=readFileSync(new URL('./six-friendly-lobby.html',import.meta.url))
const pvpPage=readFileSync(new URL('./six-human-pvp.html',import.meta.url))
export function createFriendlyInvites(db,options={}){
 if(!options.enabled||process.env.NODE_ENV!=='development'||typeof options.lookupTarget!=='function')throw Error('friendly invitations QA disabled')
 return openFriendlyInvites(db,{...options,mapVersion:HUMAN_PVP_MAP_V3})
}

export async function startFriendlyPvp({enabled=false,lookupAccount,lookupTarget,directory,ttlMs,turnMs=30000,clock,arena=null,prepareRoster,allowNewRoom}={}){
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
 const invites=createFriendlyInvites(db,{enabled,lookupTarget,ttlMs,clock,prepareRoster,allowNewRoom,canStart:(...people)=>
  people.every(actor=>{const current=invites.latestAdmission(actor);return !current||roomFor(current).snapshot(actor).value.outcome!==null})
 })
 for(const saved of invites.listAdmissions())roomFor(saved)
 const arenaBinding=bound=>({battleId:bound.battle,mapVersion:invites.mapVersion(bound.battle),
  ...(arena?.shellFor?{displaySpecies:invites.roster(bound.battle)?.ownedV8Species}:{}),
 })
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
    const bound=invites.latestAdmission(actor)
    if(!bound)return send(404,{code:'FRIENDLY_ROOM_MISSING'})
    const shell=arena?.shellFor?arena.shellFor(arenaBinding(bound)):arena?.shell??pvpPage.toString()
    if(!shell)return send(503,{code:'FRIENDLY_DISPLAY_UNAVAILABLE'})
    // Reuse the original human-pvp interface; change only the QA context label and add the return link.
    return html(shell.replace('本机双人 QA · 固定合成阵容 · 不计 Rank 或奖励',
     arena?.shellFor?'本机友谊赛 · 已选阵容 · 不上分、无奖励':'本机友谊赛 · 固定合成阵容 · 不上分、无奖励').replace('<main>','<main><p><a style="color:#ffe2a6" href="/friendly">返回友谊邀请</a></p>'))
   }
   if(arena&&req.method==='GET'&&req.url==='/pvp/arena'){
    const bound=invites.latestAdmission(actor)
    if(!bound)return send(404,{code:'FRIENDLY_ROOM_MISSING'})
    const resolved=arena.boardFor?.(arenaBinding(bound))
    const board=arena.shellFor?resolved:resolved??arena.board
    if(!board)return send(503,{code:'FRIENDLY_DISPLAY_UNAVAILABLE'})
    return html(board,true)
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
