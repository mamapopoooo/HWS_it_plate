
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createRankedAiMatchRoute,selectRankedAi} from "../server/utils/rankedAiMatch.js";
const db=new DatabaseSync(":memory:");let n=0;const messages={LOGIN_REQUIRED:'请先登录。',STUDENT_REQUIRED:'仅启用的学生账号能参加同段演练。',NO_ACTIVE_SEASON:'目前没有开放赛季。',RANK_NOT_INITIALIZED:'本账号还没有赛季段位。',NO_SAME_TIER_AI:'没有同段近分对手。不会跨段匹配。'};
db.exec("CREATE TABLE users(id TEXT,role TEXT,is_guest INTEGER,is_active INTEGER,username TEXT,grade INTEGER,class_id_ref TEXT);CREATE TABLE students(student_no TEXT,grade INTEGER,class_id TEXT);CREATE TABLE seasons(id TEXT,is_active INTEGER,start_date INTEGER);CREATE TABLE pvp_rankings(user_id TEXT,season_id TEXT,points INTEGER,tier TEXT);CREATE TABLE pets_template(id TEXT,is_active INTEGER);INSERT INTO users VALUES ('one','student',0,1,'one',7,'demo'),('off','student',0,0,'off',7,'demo'),('guest','student',1,1,'guest',7,'demo'),('other','admin',0,1,'other',7,'demo'),('new','student',0,1,'new',7,'demo'),('removed','student',0,1,'removed',7,'demo');INSERT INTO students VALUES ('one',7,'demo'),('off',7,'demo'),('guest',7,'demo'),('other',7,'demo'),('new',7,'demo');INSERT INTO seasons VALUES ('S1',0,1),('S2',1,2);INSERT INTO pvp_rankings VALUES ('one','S1',500,'bronze'),('one','S2',1000,' SILVER ');INSERT INTO pets_template VALUES ('A',1),('B',1),('C',1),('X',0);");
const make=(id,score,tier,teams=["A","B","C"],enabled=true)=>({id,score,tier,teams,enabled});
const bot=make("same",1020,"silver"),catalog=[make("cross",1001,"gold"),make("far",1081,"silver"),make("inactive",1000,"silver",["A","B","X"]),make("disabled",1000,"silver",["A","B","C"],false),bot];
const invoke=(id, cfg=catalog,body={score:9999,tier:"gold"})=>{
 let code=200,result;
 createRankedAiMatchRoute(db,cfg)({userId:id,body},{status(c){code=c;return this;},json(x){result=x}});
 return [code,result];
};
function eq(a,b){assert.deepEqual(a,b);n++;}
eq(invoke(),[401,{code:"LOGIN_REQUIRED",error:messages.LOGIN_REQUIRED}]);
for(const id of ["off","guest","other","unknown","removed"])eq(invoke(id),[403,{code:"STUDENT_REQUIRED",error:messages.STUDENT_REQUIRED}]);
eq(invoke("new"),[404,{code:"RANK_NOT_INITIALIZED",error:messages.RANK_NOT_INITIALIZED}]);
eq(invoke("one")[1],{mode:"practice",playerScore:1000,opponent:{kind:"ranked-ai",id:"same",tier:"SILVER",score:1020,teams:["A","B","C"],rankedSettlement:false,rewardEnabled:false}});
eq(invoke("one",catalog.slice(0,-1)),[404,{code:"NO_SAME_TIER_AI",error:messages.NO_SAME_TIER_AI}]);
eq(invoke("one",[make("target",1080,"silver")])[0],200);
eq(invoke("one",[make("duplicate",1000,"silver",["A","A","B"])])[0],404);
eq(invoke("one",[make("z-bot",990,"silver"),make("a-bot",990,"silver"),make("b-bot",1010,"silver")])[1].opponent.id,"a-bot");
eq(selectRankedAi({points:1000,tier:"invalid"},catalog,new Set(["A","B","C"])),null);
eq(selectRankedAi({points:1000,tier:"silver"},catalog,new Set(["A","B","C"]),{scoreWindow:201}),null);
const x=invoke("one")[1].opponent.teams;x[0]="UNKNOWN";eq(bot.teams,["A","B","C"]);
eq(db.prepare("SELECT points,tier FROM pvp_rankings WHERE user_id='one' AND season_id='S2'").get().points,1000);
db.exec("UPDATE seasons SET is_active=0");eq(invoke("one"),[404,{code:"NO_ACTIVE_SEASON",error:messages.NO_ACTIVE_SEASON}]);
console.log("ranked AI isolated SQLite:",n+"/"+n);
