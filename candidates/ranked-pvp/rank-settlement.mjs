import { createHash } from 'node:crypto'

const text=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const count=x=>Number.isSafeInteger(x)&&x>=0
const rating=x=>count(x?.points)&&text(x.tier)&&count(x.wins)&&count(x.losses)&&count(x.win_streak)
const seasons=new Set(['player','enemy','draw'])

// Accept only terminal facts loaded by a trusted server-side verifier; never expose settle to a route.
export function openRankSettlement(db,{enabled=false,readVerifiedTerminal,applyApprovedPolicy,clock=Date.now}={}){
 if(enabled!==true||[readVerifiedTerminal,applyApprovedPolicy,clock].some(x=>typeof x!=='function'))throw Error('Rank settlement disabled')
 db.exec(`
   CREATE TABLE IF NOT EXISTS ranked_battle_settlements(
     season_id TEXT NOT NULL REFERENCES seasons(id),
     battle_id TEXT NOT NULL,
     digest TEXT NOT NULL,
     PRIMARY KEY(season_id,battle_id)
   );
   CREATE TABLE IF NOT EXISTS ranked_battle_receipts(
     season_id TEXT NOT NULL,
     battle_id TEXT NOT NULL,
     user_id TEXT NOT NULL REFERENCES users(id),
     seat TEXT NOT NULL CHECK(seat IN ('player','enemy')),
     before_points INTEGER NOT NULL,
     after_points INTEGER NOT NULL,
     delta_points INTEGER NOT NULL,
     PRIMARY KEY(season_id,battle_id,user_id),
     UNIQUE(season_id,battle_id,seat),
     FOREIGN KEY(season_id,battle_id) REFERENCES ranked_battle_settlements(season_id,battle_id)
   );
 `)
 const previous=db.prepare('SELECT digest FROM ranked_battle_settlements WHERE season_id=? AND battle_id=?')
 const receipts=db.prepare("SELECT user_id as account,seat,before_points as before,after_points as after,delta_points as delta FROM ranked_battle_receipts WHERE season_id=? AND battle_id=? ORDER BY CASE seat WHEN 'player' THEN 0 ELSE 1 END")
 const active=db.prepare('SELECT id FROM seasons WHERE is_active=1')
 const get=db.prepare("SELECT r.points,r.tier,r.wins,r.losses,r.win_streak,r.last_battle_at FROM pvp_rankings r JOIN users u ON u.id=r.user_id WHERE r.season_id=? AND r.user_id=? AND u.role='student' AND u.is_guest=0")
 const update=db.prepare('UPDATE pvp_rankings SET points=?,tier=?,wins=?,losses=?,win_streak=?,last_battle_at=? WHERE season_id=? AND user_id=?')
 const start=db.prepare('INSERT INTO ranked_battle_settlements VALUES(?,?,?)')
 const insert=db.prepare('INSERT INTO ranked_battle_receipts VALUES(?,?,?,?,?,?,?)')
 const settle=db.transaction((battle,season)=>{
  const proof=readVerifiedTerminal({battle,season})
  if(!proof||proof.battle!==battle||proof.season!==season||proof.final!==true||
     !seasons.has(proof.outcome)||!text(proof.ruleVersion)||!text(proof.terminalId)||!text(proof.player?.account)||
     !count(proof.player?.admissionRank)||!count(proof.enemy?.admissionRank)||
     !['human','mirror'].includes(proof.kind))throw Error('Verified terminal required')
  const mirror=proof.kind==='mirror'
  if(mirror?Object.hasOwn(proof.enemy,'account'):(!text(proof.enemy.account)||proof.enemy.account===proof.player.account))
    throw Error('Invalid ranking subjects')
  const parties=[{seat:'player',account:proof.player.account,admissionRank:proof.player.admissionRank}]
  if(!mirror)parties.push({seat:'enemy',account:proof.enemy.account,admissionRank:proof.enemy.admissionRank})
  const digest=hash([proof.kind,proof.outcome,proof.ruleVersion,proof.terminalId,proof.enemy.admissionRank,parties])
  const existing=previous.get(season,battle)
  if(existing){
   if(existing.digest!==digest)throw Error('Conflicting terminal')
   const saved=receipts.all(season,battle)
   if(saved.length!==parties.length||saved.some((r,i)=>r.account!==parties[i].account||r.seat!==parties[i].seat))
     throw Error('Incomplete settlement')
   return {replayed:true,receipts:saved}
  }
  const currentSeason=active.all()
  if(currentSeason.length!==1||currentSeason[0].id!==season)throw Error('Season is not active')
  const stamp=clock()
  if(!count(stamp))throw Error('Invalid clock')
  const plans=parties.map(subject=>{
   const row=get.get(season,subject.account)
   if(!rating(row))throw Error('Rank record unavailable')
   const opponentRank=subject.seat==='player'?proof.enemy.admissionRank:proof.player.admissionRank
   const next=applyApprovedPolicy(Object.freeze({kind:proof.kind,outcome:proof.outcome,ruleVersion:proof.ruleVersion,
    seat:subject.seat,admissionRank:subject.admissionRank,opponentRank,current:Object.freeze({...row})}))
   if(!rating(next))throw Error('Invalid approved policy output')
   return {subject,row,points:next.points,tier:next.tier,wins:next.wins,losses:next.losses,streak:next.win_streak}
  })
  start.run(season,battle,digest)
  for(const {subject,row,points,tier,wins,losses,streak} of plans){
   if(update.run(points,tier,wins,losses,streak,Math.max(row.last_battle_at??0,stamp),season,subject.account).changes!==1)
      throw Error('Rank update missing')
   insert.run(season,battle,subject.account,subject.seat,row.points,points,points-row.points)
  }
  return {replayed:false,receipts:receipts.all(season,battle)}
 })
 return {settle({battle,season}={}){
  if(!text(battle)||!text(season))throw Error('Invalid settlement key')
  return settle.immediate(battle,season)
 }}
}