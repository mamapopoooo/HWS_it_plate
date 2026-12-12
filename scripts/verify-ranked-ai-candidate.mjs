
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createRankedAiMatchRoute,selectRankedAi} from "../server/utils/rankedAiMatch.js";
const db=new DatabaseSync(":memory:");let n=0;
db.exec("CREATE TABLE users(id TEXT,role TEXT,is_guest INTEGER,is_active INTEGER);CREATE TABLE seasons(id TEXT,is_active INTEGER,start_date INTEGER);CREATE TABLE pvp_rankings(user_id TEXT,season_id TEXT,points INTEGER,tier TEXT);CREATE TABLE pets_template(id TEXT,is_active INTEGER);INSERT INTO users VALUES ('one','student',0,1),('off','student',0,0),('guest','student',1,1),('other','admin',0,1),('new','student',0,1);INSERT INTO seasons VALUES ('S1',0,1),('S2',1,2);INSERT INTO pvp_rankings VALUES ('one','S1',500,'bronze'),('one','S2',1000,' SILVER ');INSERT INTO pets_template VALUES ('A',1),('B',1),('C',1),('X',0);");
const make=(id,score,tier,teams=["A","B","C"],enabled=true)=>({id,score,tier,teams,enabled});
const bot=make("same",1020,"silver"),catalog=[make("cross",1001,"gold"),make("far",1081,"silver"),make("inactive",1000,"silver",["A","B","X"]),make("disabled",1000,"silver",["A","B","C"],false),bot];
const invoke=(id, cfg=catalog,body={score:9999,tier:"gold"})=>{
 let code=200,result;
 createRankedAiMatchRoute(db,cfg)({userId:id,body},{status(c){code=c;return this;},json(x){result=x}});
 return [code,result];
};
function eq(a,b){assert.deepEqual(a,b);n++;}
eq(invoke(),[401,{code:"LOGIN_REQUIRED"}]);
for(const id of ["off","guest","other","unknown"])eq(invoke(id),[403,{code:"STUDENT_REQUIRED"}]);
eq(invoke("new"),[404,{code:"RANK_NOT_INITIALIZED"}]);
eq(invoke("one")[1],{mode:"practice",opponent:{kind:"ranked-ai",id:"same",tier:"SILVER",score:1020,teams:["A","B","C"],rankedSettlement:false,rewardEnabled:false}});
eq(invoke("one",catalog.slice(0,-1)),[404,{code:"NO_SAME_TIER_AI"}]);
eq(invoke("one",[make("target",1080,"silver")])[0],200);
eq(invoke("one",[make("duplicate",1000,"silver",["A","A","B"])])[0],404);
eq(invoke("one",[make("z-bot",990,"silver"),make("a-bot",990,"silver"),make("b-bot",1010,"silver")])[1].opponent.id,"a-bot");
eq(selectRankedAi({points:1000,tier:"invalid"},catalog,new Set(["A","B","C"])),null);
eq(selectRankedAi({points:1000,tier:"silver"},catalog,new Set(["A","B","C"]),{scoreWindow:201}),null);
const x=invoke("one")[1].opponent.teams;x[0]="UNKNOWN";eq(bot.teams,["A","B","C"]);
eq(db.prepare("SELECT points,tier FROM pvp_rankings WHERE user_id='one' AND season_id='S2'").get().points,1000);
db.exec("UPDATE seasons SET is_active=0");eq(invoke("one"),[404,{code:"NO_ACTIVE_SEASON"}]);
console.log("ranked AI isolated SQLite:",n+"/"+n);
