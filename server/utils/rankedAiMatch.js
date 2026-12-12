
const validScore=n=>Number.isSafeInteger(n)&&n>=0;
const tierOf=v=>typeof v==="string"?v.trim().toUpperCase():"";
const tiers=new Set(["MASTER","DIAMOND","PLATINUM","GOLD","SILVER","BRONZE"]);
function validRoster(ids,templates){
 return Array.isArray(ids)&&ids.length===3&&new Set(ids).size===3&&ids.every(id=>typeof id==="string"&&templates.has(id));
}
export function selectRankedAi(rank,catalog,templates,{scoreWindow=80}={}){
 if(!rank||!validScore(rank.points))return null;
 const tier=tierOf(rank.tier);
 if(!tiers.has(tier)||!(templates instanceof Set)||!Array.isArray(catalog)||
   !Number.isSafeInteger(scoreWindow)||scoreWindow<0||scoreWindow>200)return null;
 const players=catalog.filter(bot=>bot?.enabled===true&&typeof bot.id==="string"&&/^[a-z0-9-]{1,40}$/.test(bot.id)&&
  validScore(bot.score)&&tierOf(bot.tier)===tier&&Math.abs(bot.score-rank.points)<=scoreWindow&&validRoster(bot.teams,templates));
 players.sort((a,b)=>Math.abs(a.score-rank.points)-Math.abs(b.score-rank.points)||a.score-b.score||a.id.localeCompare(b.id,"en"));
 if(!players.length)return null;
 const bot=players[0];
 return {kind:"ranked-ai",id:bot.id,tier,score:bot.score,teams:[...bot.teams],rankedSettlement:false,rewardEnabled:false};
}
export function createRankedAiMatchRoute(db,catalog,options){
 return (req,res)=>{
  const send=(status,code)=>res.status(status).json({code});
  if(!req.userId)return send(401,"LOGIN_REQUIRED");
  const user=db.prepare("SELECT role,is_guest,is_active FROM users WHERE id=?").get(req.userId);
  if(!user||user.role!=="student"||user.is_guest!==0||user.is_active!==1)return send(403,"STUDENT_REQUIRED");
  const season=db.prepare("SELECT id FROM seasons WHERE is_active=1 ORDER BY start_date DESC,id LIMIT 1").get();
  if(!season)return send(404,"NO_ACTIVE_SEASON");
  const rank=db.prepare("SELECT points,tier FROM pvp_rankings WHERE user_id=? AND season_id=?").get(req.userId,season.id);
  if(!rank)return send(404,"RANK_NOT_INITIALIZED");
  const templates=new Set(db.prepare("SELECT id FROM pets_template WHERE is_active=1").all().map(x=>x.id));
  const opponent=selectRankedAi(rank,catalog,templates,options);
  if(!opponent)return send(404,"NO_SAME_TIER_AI");
  return res.json({mode:"practice",opponent});
 };
}
