import { randomUUID } from 'node:crypto'

const keys=(value,exact)=>value && typeof value==='object' && !Array.isArray(value)&&Object.keys(value).sort().join()===exact
const response=(status,value)=>({status,value})
const unavailable=()=>response(404,{code:'INVITE_UNAVAILABLE'})
export const friendlyMode={mode:'friendly',ranked:false,rewardEnabled:false}

export function openFriendlyInvites(db,{enabled=false,lookupTarget,mapVersion,clock=Date.now,ttlMs=120000,canStart=()=>true,allowNewRoom,prepareRoster,prepareSender}={}){
 if(enabled!==true||typeof mapVersion!=='string'||!mapVersion||typeof lookupTarget!=='function')throw Error('friendly invitations disabled')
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

 const senderStore=prepareSender?(()=>{
  db.exec('CREATE TABLE IF NOT EXISTS friendly_sender_rosters (invite TEXT PRIMARY KEY REFERENCES friendly_invites(id), state TEXT NOT NULL)')
  return {
   save:db.prepare('INSERT INTO friendly_sender_rosters VALUES (?,?)'),
   read:db.prepare('SELECT state FROM friendly_sender_rosters WHERE invite=?').pluck(),
  }
 })():null
 const row=db.prepare('SELECT * FROM friendly_invites WHERE id=?')
 const admission=db.prepare('SELECT * FROM friendly_admissions WHERE invite=?')
 function publicView(invite,actor,now){
  const saved=invite.status==='accepted'?admission.get(invite.id):null
  return {inviteId:invite.id,direction:invite.sender===actor?'sent':'received',
    status:invite.status==='pending'&&now>=invite.expires?'expired':invite.status,
    expiresAt:invite.expires,...(saved?{battleId:saved.battle,...friendlyMode}:{})}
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
  const senderRoster=prepareSender?.(actor)
  if(prepareSender&&!senderRoster)return response(409,{code:'FRIENDLY_ROSTER_REQUIRED'})
  const id=randomUUID()
  db.prepare("INSERT INTO friendly_invites VALUES (?,?,?,?,?,?,'pending')").run(id,actor,recipient,pair,now,now+ttlMs)
  if(senderStore)senderStore.save.run(id,JSON.stringify(senderRoster))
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
   if(allowNewRoom && allowNewRoom(invite.sender,invite.recipient)!==true)return unavailable()
   if(!canStart(invite.sender,invite.recipient))return response(409,{code:'FRIENDLY_ROOM_ACTIVE'})

   const savedSender=senderStore?.read.get(invite.id)
   if(senderStore&&!savedSender)return response(409,{code:'FRIENDLY_ROSTER_REQUIRED'})
   const state=senderStore?prepareRoster?.(invite.sender,invite.recipient,JSON.parse(savedSender)):prepareRoster?.(invite.sender,invite.recipient)
   if(prepareRoster&&!state)return response(409,{code:'FRIENDLY_ROSTER_REQUIRED'})
   const battle=randomUUID()
   db.prepare('INSERT INTO friendly_admissions VALUES (?,?,?,?,?)').run(battle,invite.id,invite.sender,invite.recipient,now)
   saveMap.run(battle,mapVersion)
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
  roster:battle=>saveRoster?JSON.parse(db.prepare('SELECT state FROM friendly_rosters WHERE battle=?').pluck().get(battle)??'null'):null,
  mapVersion:battle=>loadMap.get(battle),
  loadAdmission:battle=>db.prepare('SELECT * FROM friendly_admissions WHERE battle=?').get(battle),
  listAdmissions:()=>db.prepare('SELECT * FROM friendly_admissions ORDER BY rowid').all(),
 }
}
