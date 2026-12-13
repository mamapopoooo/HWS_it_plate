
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
function isPracticeStudent(db,userId){
  const activeColumn=db.prepare("PRAGMA table_info(users)").all().some(column=>column.name==="is_active");
  const user=db.prepare(`SELECT role,COALESCE(is_guest,0) AS is_guest,${activeColumn?"COALESCE(is_active,1)":"1"} AS active,
    (SELECT COUNT(*) FROM students s WHERE s.student_no=u.username AND s.grade=u.grade AND s.class_id=u.class_id_ref) AS rosterCount
    FROM users u WHERE id=?`).get(userId);
  return user?.role==="student"&&user.is_guest===0&&user.active===1&&user.rosterCount===1;
}

export function createRankedAiMatchRoute(db,catalog,options){
 return (req,res)=>{
  const errors = {
    LOGIN_REQUIRED:'请先登录。', STUDENT_REQUIRED:'仅启用的学生账号能参加同段演练。',
    NO_ACTIVE_SEASON:'目前没有开放赛季。', RANK_NOT_INITIALIZED:'本账号还没有赛季段位。',
    NO_SAME_TIER_AI:'没有同段近分对手。不会跨段匹配。'
  };
  const send=(status,code)=>res.status(status).json({code,error:errors[code]});
  if(!req.userId)return send(401,"LOGIN_REQUIRED");
  if(!isPracticeStudent(db,req.userId))return send(403,"STUDENT_REQUIRED");
  const season=db.prepare("SELECT id FROM seasons WHERE is_active=1 ORDER BY start_date DESC,id LIMIT 1").get();
  if(!season)return send(404,"NO_ACTIVE_SEASON");
  const rank=db.prepare("SELECT points,tier FROM pvp_rankings WHERE user_id=? AND season_id=?").get(req.userId,season.id);
  if(!rank)return send(404,"RANK_NOT_INITIALIZED");
  const templates=new Set(db.prepare("SELECT id FROM pets_template WHERE is_active=1").all().map(x=>x.id));
  const opponent=selectRankedAi(rank,catalog,templates,options);
  if(!opponent)return send(404,"NO_SAME_TIER_AI");
  return res.json({mode:"practice",playerScore:rank.points,opponent});
 };
}

/** Validate owned practice instances without creating a battle or updating any state. */
export function createRankedPracticeRosterCheck(db){
 return (req,res)=>{
  if(!req.userId)return res.status(401).json({code:"LOGIN_REQUIRED"});
  if(!isPracticeStudent(db,req.userId))return res.status(403).json({code:"STUDENT_REQUIRED"});
  const body=req.body;
  const ids=body?.teamPetIds;
  if(typeof body!=="object"||Array.isArray(body)||Object.keys(body??{}).length!==1||
    !Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3||
    !ids.every(id=>typeof id==="string"&&id.length>0&&id.length<=128&&id.trim()===id)){
   return res.status(400).json({code:"INVALID_PRACTICE_ROSTER"});
  }
  const owned=db.prepare(`
    SELECT COUNT(*) AS count
    FROM player_pets pp
    JOIN pets_template pt ON pt.id=pp.template_id AND pt.is_active=1
    WHERE pp.user_id=? AND pp.id IN (?,?,?)
  `).get(req.userId,...ids);
  if(owned.count!==3)return res.status(404).json({code:"PRACTICE_PET_UNAVAILABLE"});
  return res.json({eligible:true});
 };
}
