import http from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { fixture } from './six-replay-fixture.mjs'
import { openAuthoritativePvpRoom } from '../../candidates/friendly-pvp/authoritative-pvp-room.mjs'

const page = readFileSync(new URL('./six-human-pvp.html',import.meta.url))
export function openHumanPvpRoom(options={}){
 if(!options.enabled||process.env.NODE_ENV!=='development')throw Error('human PvP QA disabled')
 return openAuthoritativePvpRoom({...options, fallbackState:()=>{
  const state=fixture().state
  for(const side of ['player','enemy'])state.pets.filter(p=>p.side===side&&p.hp>0).forEach((p,i)=>{p.skills=['hit',['cleave','heal','ward'][i]]})
  return state
 }})
}

const json=JSON.stringify
const keys=(value,list)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===list

// Standalone loopback browser fixture, not a production route.
export async function startHumanPvp({lookupAccount,matchService,ownTeam,arena=null,...options}={}){
 if(typeof lookupAccount!=='function')throw Error('human PvP QA disabled')
 if(matchService && (!options.enabled || process.env.NODE_ENV!=='development' || typeof ownTeam!=='function'))
  throw Error('human PvP QA disabled')
 if(arena&&(typeof arena.board!=='string'||typeof arena.shell!=='string'||typeof arena.project!=='function'))
  throw Error('Invalid QA arena view')
 const room=matchService??openHumanPvpRoom(options)
 const types={'/pvp/snapshot':'snapshot','/pvp/draft':'draft','/pvp/confirm':'confirm'}
 const server=http.createServer(async(req,res)=>{
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end(json(value))}
  // No cross-origin state-changing request may use the isolated session.
  if(req.headers['sec-fetch-site']==='cross-site'||
     (req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return send(403,{code:'ORIGIN_REJECTED'})
  const account=lookupAccount(req.headers.cookie??'')
  if(!options.accounts.includes(account))return send(401,{code:'LOGIN_REQUIRED'})
  const html=isBoard=>{
   const view=isBoard?(arena.boardFor?.(room.arenaSelection?.(account))??arena.board):arena?.shell??page
   const scope=isBoard?"img-src data:; connect-src 'none'; frame-ancestors 'self'":
    "connect-src 'self'; frame-ancestors 'none'"+(arena?"; frame-src 'self'":'')
   res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; "+scope})
   return res.end(view)
  }
  if(req.method==='GET'&&req.url==='/pvp')return html(false)
  if(arena&&req.method==='GET'&&req.url==='/pvp/arena')return html(true)
  if(arena&&req.method==='GET'&&req.url==='/pvp/arena-state'){
   try{const {status,value}=room.snapshot(account);return send(status,status===200?arena.project(value,room.arenaSelection?.(account)):value)}
   catch{return send(503,{code:'ARENA_UNAVAILABLE'})}
  }
  const queueRoute=matchService&&req.url==='/pvp/queue'
  if(queueRoute&&req.method==='GET'){
   const status=room.status(account)
   return send(status.ok?200:401,status.ok?{...status,serverNow:Date.now(),teamPetIds:ownTeam(account)}:status)
  }
  const cancel=matchService&&req.url==='/pvp/queue/cancel'
  const leave=typeof matchService?.leave==='function'&&req.url==='/pvp/leave'
  const command=types[req.url]
  if(queueRoute||cancel||leave){if(req.method!=='POST')return send(404,{code:'ROUTE_NOT_FOUND'})}
  else if(!command||req.method!==(command==='snapshot'?'GET':'POST'))return send(404,{code:'ROUTE_NOT_FOUND'})
  let msg
  if(command!=='snapshot'){
   if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{code:'JSON_REQUIRED'})
   try{
    let raw=''
    for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,{code:'BODY_TOO_LARGE'})}
    msg=JSON.parse(raw)
   }catch{return send(400,{code:'INVALID_JSON'})}
  }
  try{
   if(leave){
    if(!keys(msg,'battleId')||typeof msg.battleId!=='string'||!/^[a-f0-9-]{36}$/.test(msg.battleId))
     return send(400,{code:'INVALID_LEAVE'})
    const {status,value}=room.leave(account,msg.battleId)
    return send(status,value)
   }
   if(queueRoute||cancel){
    if(cancel && !keys(msg,''))return send(400,{code:'INVALID_CANCEL'})
    const state=cancel?room.cancel(account):room.join(account,msg)
    return send(state.ok?200:state.code==='INVALID_TEAM'?400:409,state)
   }
   const {status,value}=room[command](account,msg)
   return send(status,command==='snapshot'&&status===200&&typeof matchService?.leave==='function'
    ?{...value,canLeave:['player','enemy','draw'].includes(value.outcome)}:value)
  }catch{return send(503,{code:'ROOM_TEMPORARILY_UNAVAILABLE'})}
 })
 server.listen(0,'127.0.0.1');await once(server,'listening')
 return {origin:'http://127.0.0.1:'+server.address().port,
  close:async()=>{server.close();await once(server,'close');room.close()}}
}
