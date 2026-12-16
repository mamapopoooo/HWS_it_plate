// HUMAN_PVP_QA_ONLY: Windows QA coordinator: one outward session, two trusted local hosts, no production routes.
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { readFileSync,mkdirSync } from 'node:fs'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { openMatchedHumanPvp } from './six-human-match-host.mjs'
import { startHumanPvp } from './six-human-pvp.mjs'
import { startFriendlyPvp } from './six-friendly-invites.mjs'
import { createHumanPvpArenaViews } from './six-human-pvp-arena.mjs'
import { openRankedSettlementReview } from './six-human-ranked-review.mjs'

const lobby=readFileSync(new URL('./six-pvp-qa-lobby.html',import.meta.url))
const rankPaths=new Set(['/pvp','/pvp/arena','/pvp/arena-state','/pvp/snapshot','/pvp/draft','/pvp/confirm','/pvp/queue','/pvp/queue/cancel','/pvp/leave'])
const friendPaths=new Set(['/pvp','/pvp/arena','/pvp/arena-state','/pvp/snapshot','/pvp/draft','/pvp/confirm','/friendly','/friendly/inbox','/friendly/invite','/friendly/accept','/friendly/reject'])
const modes=['ranked','friendly']
const entry=mode=>mode==='ranked'?'/pvp':'/friendly'
const flag=code=>({code})

export function readQaLaunchCommit(cwd=new URL('../../',import.meta.url)){
 try{
  const env={...process.env}
  for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_COMMON_DIR'])delete env[key]
  const version=execFileSync('git',['rev-parse','--show-prefix','--verify','HEAD'],{
   cwd,env,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:1500
  })
  return /^\r?\n([0-9a-f]{40}|[0-9a-f]{64})\r?\n$/.exec(version)?.[1].slice(0,7)??null
 }catch{return null}
}

export async function startPvpQaLobby({enabled=false,accounts,lookupAccount,lookup,ownTeam,lookupTarget,readOwnContactCode,
 directory,turnMs,maxWaitMs,fallback,deadlineMirror,supportLoadout,starter,lookupFriendly,allowFriendlyRoom,qaRankSeason=null,singleMap=false}={}){
 if(!enabled||process.env.NODE_ENV!=='development'||!Array.isArray(accounts)||
    new Set(accounts).size!==accounts.length||typeof lookupAccount!=='function')throw Error('QA lobby disabled')
 const launchCommit=readQaLaunchCommit()
 if(starter&&typeof lookupFriendly!=='function')throw Error('Friendly QA admission required')
 const rankReview=qaRankSeason===null?null:openRankedSettlementReview({enabled:true,directory,activeSeason:qaRankSeason,qaRank:true})
 const rankRoot=rankReview?directory:join(directory,'ranked'), friendRoot=join(directory,'friendly')
 mkdirSync(rankRoot,{recursive:true});mkdirSync(friendRoot,{recursive:true})
 const rankDb=new Sqlite(join(rankRoot,'queue.sqlite'))
 const ranked=openMatchedHumanPvp({enabled:true,db:rankDb,lookup,directory:rankRoot,turnMs,fallback,deadlineMirror,maxWaitMs,rankReview})
 const credentials=Object.fromEntries(modes.map(mode=>[mode,new Map(accounts.map(actor=>[actor,'qa_host='+randomUUID()]))]))
 const inspectCookie=mode=>raw=>[...credentials[mode]].find(([,value])=>value===raw)?.[0]
 const view=createHumanPvpArenaViews({singleMap:singleMap===true})
 const rankServer=await startHumanPvp({enabled:true,accounts,matchService:ranked,ownTeam,lookupAccount:inspectCookie('ranked'),arena:view})
 const prepareRoster=starter?(left,right)=>{
  const parties=[left,right].map(actor=>lookupFriendly(actor,ownTeam(actor)))
  if(parties.some(p=>!p)||new Set(parties.flatMap(p=>p.pets.map(pet=>pet.id))).size!==6)return null
  return {pets:parties.flatMap((p,index)=>p.pets.map(({hp,speed,skills},slot)=>{
   const side=index?'enemy':'player'
   return {id:side+slot,side,hp,max:hp,shield:0,speed,skills}
  })),energy:{player:45,enemy:45}}
 }:undefined
 const friendServer=await startFriendlyPvp({enabled:true,lookupAccount:inspectCookie('friendly'),lookupTarget,directory:friendRoot,arena:view,turnMs,prepareRoster,allowNewRoom:allowFriendlyRoom})
 const origins={ranked:rankServer.origin,friendly:friendServer.origin}
 const invites=new Sqlite(join(friendRoot,'invites.sqlite'),{readonly:true,fileMustExist:true})
 const choices=new Map()
 let tail=Promise.resolve()
 const serialize=task=>{
  const run=tail.then(task)
  tail=run.catch(()=>{})
  return run
 }
 const inner=(mode,actor,path,method='GET',body)=>fetch(origins[mode]+path,
  {method,redirect:'error',headers:{Cookie:credentials[mode].get(actor),...(body===undefined?{}:{'Content-Type':'application/json'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})})
 function rankActivity(actor){
  const result=ranked.status(actor)
  if(result.status==='waiting')return {mode:'ranked',phase:'waiting'}
  if(result.status!=='matched')return null
  const snap=ranked.snapshot(actor)
  if(snap.status!==200)throw Error('Ranked room status not available')
  if(snap.value.outcome===null)return {mode:'ranked',phase:'playing'}
  return null
 }
 async function friendlyActivity(actor){
  const res=await inner('friendly',actor,'/pvp/snapshot')
  if(res.status===404)return null
  if(!res.ok)throw Error('Friendly room status not available')
  return (await res.json()).outcome===null?{mode:'friendly',phase:'playing'}:null
 }
 async function activity(actor){
  const rank=rankActivity(actor), friendly=await friendlyActivity(actor)
  if(rank&&friendly)throw Error('QA identity has overlapping activities')
  return rank??friendly
 }
 const server=http.createServer(async(req,res)=>{
  const send=(status,value)=>{
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'})
   res.end(JSON.stringify(value))
  }
  if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return send(403,flag('ORIGIN_REJECTED'))
  const actor=lookupAccount(req.headers.cookie??'')
  if(!accounts.includes(actor))return send(401,flag('LOGIN_REQUIRED'))
  const path=req.url, method=req.method
  let body
  if(method==='POST'){
   if(!req.headers['content-type']?.startsWith('application/json'))return send(415,flag('JSON_REQUIRED'))
   try{
    let raw=''
    for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,flag('BODY_TOO_LARGE'))}
    body=JSON.parse(raw)
   }catch{return send(400,flag('INVALID_JSON'))}
  }
  if(method==='GET'&&path==='/lobby'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"})
   return res.end(lobby)
  }
  try{
   const op=async()=>{
    if(method==='GET'&&path==='/lobby/status'){
     const ownCode=readOwnContactCode?.(actor)
     return send(200,{active:await activity(actor),launchCommit,...(starter?{starter:starter.read(actor)}:{}),...(supportLoadout?{support:supportLoadout.read(actor)}:{}),...(typeof ownCode==='string'&&/^[A-Z0-9-]{12,24}$/.test(ownCode)?{ownCode}:{})})
    }
    if(method==='POST'&&path==='/lobby/starter'&&starter){
     if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length)return send(400,flag('INVALID_STARTER_CLAIM'))
     const bundle=starter.claim(actor)
     return bundle?send(200,bundle):send(403,flag('STARTER_UNAVAILABLE'))
    }
    if(method==='POST'&&path==='/lobby/support'&&supportLoadout){
     if(!body||Array.isArray(body)||Object.keys(body).join()!=='move'||!['heal','ward'].includes(body.move))return send(400,flag('INVALID_LOADOUT'))
     const support=supportLoadout.equip(actor,body.move)
     return support?send(200,support):send(403,flag('NOT_UNLOCKED'))
    }
    if(method==='POST'&&path==='/lobby/resume'){
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)return send(400,flag('INVALID_RESUME'))
     const current=await activity(actor)
     if(!current)return send(404,flag('NO_ACTIVE_MODE'))
     choices.set(actor,current.mode)
     return send(200,{mode:current.mode,path:current.phase==='playing'?'/pvp':entry(current.mode)})
    }
    if(method==='POST'&&path==='/lobby/enter'){
     if(!body||Array.isArray(body)||Object.keys(body).join()!=='mode'||!modes.includes(body.mode))return send(400,flag('INVALID_MODE'))
     const current=await activity(actor)
     if(current&&current.mode!==body.mode)return send(409,{code:'MODE_ACTIVE',active:current})
     choices.set(actor,body.mode)
     return send(200,{mode:body.mode,path:entry(body.mode)})
    }
    const mode=choices.get(actor)
    if(!(mode==='ranked'?rankPaths:mode==='friendly'?friendPaths:new Set()).has(path)){
     if(method==='GET'&&(path==='/pvp'||path==='/friendly')){
      res.writeHead(303,{Location:'/lobby','Cache-Control':'private, no-store'})
      return res.end()
     }
     return send(409,flag('SELECT_MODE_FIRST'))
    }
    if(method==='POST'&&mode==='ranked'&&path==='/pvp/queue'&&await friendlyActivity(actor))return send(409,flag('MODE_ACTIVE'))
    if(method==='POST'&&mode==='friendly'&&path==='/friendly/accept'&&typeof body?.inviteId==='string'){
     const invite=invites.prepare('SELECT sender,recipient,status FROM friendly_invites WHERE id=?').get(body.inviteId)
     // Do not reveal other identities or invitations in this guard.
     if(invite?.recipient===actor&&invite.status==='pending'&&[actor,invite.sender].some(rankActivity))
      return send(409,flag('MODE_ACTIVE'))
    }
    const upstream=await inner(mode,actor,path,method,body)
    const headers={'Cache-Control':'private, no-store'}
    for(const name of ['content-type','content-security-policy'])if(upstream.headers.has(name))headers[name]=upstream.headers.get(name)
    const output=(path==='/pvp'||path==='/friendly')&&method==='GET'&&upstream.ok
     ?(await upstream.text()).replace('<main>','<main><p style="position:sticky;top:0;z-index:7;padding:4px;background:#152922"><a style="color:#ffdc92" href="/lobby">返回游戏大厅</a></p>').replace('const messages={','const messages={MODE_ACTIVE:"有一方仍在排位等待或比赛，暂不能接受。",')
     :Buffer.from(await upstream.arrayBuffer())
    res.writeHead(upstream.status,headers)
    return res.end(output)
   }
   // Serialize mode decisions and new admissions on the small local host. Timer AI can
   // only promote a waiting account; waiting is treated as active before it can race.
   if(method==='POST'||path==='/lobby/status')return await serialize(op)
   return await op()
  }catch{return send(503,flag('QA_LOBBY_UNAVAILABLE'))}
 })
 server.listen(0,'127.0.0.1');await once(server,'listening')
 return {origin:'http://127.0.0.1:'+server.address().port,close:async()=>{
  server.close();await once(server,'close');await tail
  await rankServer.close();await friendServer.close();invites.close();rankDb.close();rankReview?.close()
 }}
}
