
"use strict";
const {DatabaseSync}=require("node:sqlite");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {Worker}=require("node:worker_threads");
const {mkdtempSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {periodAt,transact,claimQuiz}=require("./quiz-wallet-service.cjs");
const schema=`
  CREATE TABLE wallet(account TEXT NOT NULL,currency TEXT NOT NULL CHECK(currency IN('coin','classroom')),balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 9007199254740991),PRIMARY KEY(account,currency)) STRICT;
  CREATE TABLE ledger(account TEXT NOT NULL,kind TEXT NOT NULL,currency TEXT NOT NULL,event_id TEXT NOT NULL,delta INTEGER NOT NULL CHECK(delta<>0),period TEXT NOT NULL,receipt TEXT NOT NULL,
    CHECK((kind='daily' AND currency='coin' AND delta=10) OR (kind='purchase' AND currency='coin' AND delta=-20) OR (kind='redeem' AND currency='classroom' AND delta=-5)),
    PRIMARY KEY(account,kind,event_id,currency),FOREIGN KEY(account,currency) REFERENCES wallet(account,currency)) STRICT;
  CREATE INDEX ix_demo_redemption_cap ON ledger(account,kind,currency,period);
  CREATE TABLE owns(account TEXT NOT NULL,sku TEXT NOT NULL,PRIMARY KEY(account,sku)) STRICT;
  CREATE TABLE character_progress(account TEXT PRIMARY KEY,xp INTEGER NOT NULL CHECK(xp BETWEEN 0 AND 9007199254740991)) STRICT;
  CREATE TABLE users(id TEXT PRIMARY KEY,game_points INTEGER) STRICT;
  CREATE TABLE game_points_records(user_id TEXT,amount INTEGER) STRICT;
  CREATE TABLE player_character_skins(user_id TEXT,skin_id TEXT) STRICT;
  CREATE TABLE simulated_realm(user_id TEXT,realm TEXT) STRICT;
  CREATE TABLE pvp_rankings(user_id TEXT,points INTEGER,tier TEXT) STRICT;
  CREATE TABLE player_pets(user_id TEXT,xp INTEGER,attack INTEGER,speed INTEGER) STRICT;
`;
function setup(db){
 db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
 db.exec(schema);
 for(const [a,c,p] of [["coin-only",0,0],["class-only",0,100],["both",100,30],["short",100,4],["race",0,30]]){
  db.prepare("INSERT INTO wallet(account,currency,balance) VALUES (?,'coin',?),(?,'classroom',?)").run(a,c,a,p);
  db.prepare("INSERT INTO users VALUES (?,777)").run(a);
  db.prepare("INSERT INTO game_points_records VALUES (?,900)").run(a);
  db.prepare("INSERT INTO player_character_skins VALUES (?,'legacy-ink')").run(a);
  db.prepare("INSERT INTO simulated_realm VALUES (?,'fixture-realm')").run(a);
  db.prepare("INSERT INTO pvp_rankings VALUES (?,1300,'silver')").run(a);
  db.prepare("INSERT INTO player_pets VALUES (?,99,17,16)").run(a);
 }
}
const quizPreset=(account,attemptId,instant,options={})=>({account,attemptId,settlement:"verified",snapshotVerified:true,eligibleToday:true,attemptStartDay:periodAt(instant).day,questionCount:5,correctCount:3,attemptNumber:1,settledAt:Date.parse(instant),...options});
const claim=(db,a,id,t,over={})=>claimQuiz(db,a,{attemptId:id},t,()=>quizPreset(a,id,t,over));

exports.transact=transact;
exports.setup=setup;
const dt=(d,h="12")=>`2026-12-${d}T${h}:00:00Z`;
const call=(db,account,kind,eventId,instant=dt(16))=>transact(db,{account,kind,eventId},instant);
const balances=(db,a)=>Object.fromEntries(db.prepare("SELECT currency,balance FROM wallet WHERE account=?").all(a).map(r=>[r.currency,r.balance]));
const receipts=(db,a)=>db.prepare("SELECT kind,currency,event_id,delta,period,receipt FROM ledger WHERE account=? ORDER BY kind,event_id").all(a);
const xp=(db,a)=>db.prepare("SELECT xp FROM character_progress WHERE account=?").get(a)?.xp??0;
const owns=(db,a)=>db.prepare("SELECT sku FROM owns WHERE account=? ORDER BY sku").all(a).map(x=>x.sku);
const snapshot=db=>JSON.stringify(["users","game_points_records","player_character_skins","simulated_realm","pvp_rankings","player_pets"].map(t=>db.prepare("SELECT * FROM "+t+" ORDER BY 1").all()));
function withDb(fn){const db=new DatabaseSync(":memory:");try{setup(db);fn(db);}finally{db.close();}}
function failed(db,a,k,id,d){const r=call(db,a,k,id,d);assert.equal(r.ok,false);return r.code??r.error;}
if(require.main===module){
test("zero classroom points: two daily claims buy exactly one ordinary item",()=>withDb(db=>{
 const legacy=snapshot(db);
 assert.equal(claim(db,"coin-only","quiz1",dt(14)).ok,true);
 assert.equal(claim(db,"coin-only","quiz2",dt(14),{attemptNumber:2}).ok,true);
 assert.equal(claim(db,"coin-only","quiz3",dt(15)).ok,true);
 assert.deepEqual(balances(db,"coin-only"),{classroom:0,coin:20});
 assert.equal(call(db,"coin-only","purchase","b1").ok,true);
 assert.equal(call(db,"coin-only","purchase","b1").ok,true);
 assert.equal(call(db,"coin-only","purchase","b2").ok,false);
 assert.deepEqual(balances(db,"coin-only"),{classroom:0,coin:0});
 assert.deepEqual(owns(db,"coin-only"),["demo-ribbon"]);
 assert.equal(receipts(db,"coin-only").length,3);
 assert.equal(snapshot(db),legacy);
}));
test("non-interchangeable wallets and no new ledger record for failures",()=>withDb(db=>{
 const legacy=snapshot(db);
 assert.equal(call(db,"short","redeem","r1").ok,false);
 assert.equal(call(db,"class-only","purchase","b1").ok,false);
 assert.equal(call(db,"unknown","daily","d1").ok,false);
 assert.deepEqual(balances(db,"short"),{classroom:4,coin:100});
 assert.deepEqual(balances(db,"class-only"),{classroom:100,coin:0});
 assert.equal(receipts(db,"short").length,0);assert.equal(receipts(db,"class-only").length,0);
 assert.equal(snapshot(db),legacy);
}));
test("same event cross-week replay, weekly 2-cap, XP only; Shanghai Monday boundary",()=>withDb(db=>{
 const legacy=snapshot(db);
 assert.equal(periodAt("2026-12-13T15:59:59Z").week,"2026-W50");
 assert.equal(periodAt("2026-12-13T16:00:00Z").week,"2026-W51");
 assert.equal(periodAt("2026-12-31T16:01:00Z").week,"2026-W53");
 const r1=call(db,"both","redeem","r1",dt(13,"15"));assert.equal(r1.ok,true);
 assert.equal(call(db,"both","redeem","r2",dt(13,"15")).ok,true);
 assert.equal(call(db,"both","redeem","r3",dt(13,"15")).ok,false);
 assert.equal(call(db,"both","redeem","r1",dt(13,"16")).ok,true);
 assert.deepEqual(balances(db,"both"),{classroom:20,coin:100});assert.equal(xp(db,"both"),20);
 assert.equal(call(db,"both","redeem","r3",dt(13,"16")).ok,true);
 assert.deepEqual(balances(db,"both"),{classroom:15,coin:100});assert.equal(xp(db,"both"),30);
 assert.equal(receipts(db,"both").length,3);assert.equal(snapshot(db),legacy);
}));
test("client cannot set alternate currency, custom price, or spoof period",()=>withDb(db=>{
 for(const x of [{currency:"classroom"},{amount:0},{period:"2099-W01"},{characterXp:999}])assert.throws(()=>transact(db,{account:"both",kind:"purchase",eventId:"buy",...x},dt(16)),/Untrusted/);
 assert.equal(call(db,"both","swap","e1").ok,false);
 assert.equal(receipts(db,"both").length,0);assert.deepEqual(balances(db,"both"),{classroom:30,coin:100});
}));
test("fault after balance / output before receipt rolls all back",()=>withDb(db=>{
 db.exec("CREATE TRIGGER qa_abort_receipt BEFORE INSERT ON ledger BEGIN SELECT RAISE(ABORT,'qa receipt fault'); END;");
 assert.throws(()=>call(db,"both","redeem","xp1"),/qa receipt fault/);assert.throws(()=>call(db,"both","purchase","item1"),/qa receipt fault/);
 assert.deepEqual(balances(db,"both"),{classroom:30,coin:100});assert.equal(xp(db,"both"),0);
 assert.deepEqual(owns(db,"both"),[]);assert.equal(receipts(db,"both").length,0);
}));
test("trusted 5-item quiz boundary, attempt 10 valid, 11 denied, one award per Shanghai day",()=>withDb(db=>{
 const a="coin-only", when="2026-12-13T15:59:59Z", midnight="2026-12-13T16:00:00Z";
 const t=(id,o)=>claim(db,a,id,when,o);
 assert.equal(t("two-correct",{correctCount:2}).ok,false);
 assert.equal(t("four-questions",{questionCount:4}).ok,false);
 assert.equal(t("unverified",{settlement:"pending"}).ok,false);
 assert.equal(t("other-owner",{account:"someone-else"}).ok,false);
 assert.equal(t("eleven",{attemptNumber:11}).ok,false);
 assert.throws(()=>claimQuiz(db,a,{attemptId:"faked",correctCount:5,amount:999},when,()=>quizPreset(a,"faked",when)),/Only trusted/);
 assert.equal(receipts(db,a).length,0);
 const latest=t("attempt10",{attemptNumber:10});assert.equal(latest.ok,true);
 assert.equal(t("repeat-day",{attemptNumber:9}).ok,true);assert.equal(balances(db,a).coin,10);
 assert.equal(claim(db,a,"stale",midnight,{settledAt:Date.parse(when)}).ok,false);
 assert.equal(claim(db,a,"next-day",midnight).ok,true);assert.equal(balances(db,a).coin,20);
 assert.deepEqual(receipts(db,a).map(x=>x.event_id),["2026-12-13","2026-12-14"]);
}));
test("stable immutable replay includes original coin and XP, after unrelated balance changes",()=>withDb(db=>{
 const normalize=({replayed,...r})=>r;
 const first=call(db,"both","redeem","r-x",dt(14));assert.equal(first.ok,true);
 const second=call(db,"both","redeem","r-y",dt(14));assert.equal(second.ok,true);
 assert.notEqual(first.balance,second.balance);assert.equal(xp(db,"both"),20);
 const replay=call(db,"both","redeem","r-x",dt(14));
 assert.equal(replay.ok,true);assert.deepEqual(normalize(replay),normalize(first));
 const grant=claim(db,"both","stable123",dt(14));
 assert.equal(call(db,"both","purchase","b-x",dt(14)).ok,true);
 assert.deepEqual(normalize(claim(db,"both","stable456",dt(14))),normalize(grant));
}));
test("partial wallet is not initialized from another currency",()=>withDb(db=>{
 const a="class-only";db.prepare("DELETE FROM wallet WHERE account=? AND currency='coin'").run(a);
 assert.equal(claim(db,a,"quiz-1",dt(14)).ok,false);
 assert.deepEqual(balances(db,a),{classroom:100});assert.equal(receipts(db,a).length,0);
}));
test("SQLite serializes two independent claim and weekly limit writers",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"mojing-dual-coin-fixture-"));
 const file=join(dir,"dummy-only.sqlite");const db=new DatabaseSync(file);
 const barrier=new SharedArrayBuffer(4);
 const workerCode=`
  const { parentPort, workerData }=require('node:worker_threads');
  const { DatabaseSync }=require('node:sqlite');
  const { transact }=require(workerData.fixtureRunner);
  const db=new DatabaseSync(workerData.file);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  parentPort.postMessage({ready:true});
  Atomics.wait(new Int32Array(workerData.barrier),0,0,12000);
  try { parentPort.postMessage({receipt:transact(db,workerData.input,workerData.instant)}); }
  finally { db.close(); }
 `;
 const race=(kind,ids)=>new Promise((resolve,reject)=>{
  const view=new Int32Array(barrier);Atomics.store(view,0,0);let ready=0;const receipts=[];
  const workers=ids.map(eventId=>new Worker(workerCode,{eval:true,workerData:{file,barrier,input:{account:"race",kind,eventId},instant:dt(16),fixtureRunner:__filename}}));
  for(const worker of workers){worker.on("error",reject);worker.on("message",m=>{
   if(m.ready){if(++ready===workers.length){Atomics.store(view,0,1);Atomics.notify(view,0);}return;}
   receipts.push(m.receipt);if(receipts.length===workers.length)resolve(receipts);
  });}
 });
 try{
  setup(db);
  const a=await race("daily",["d1","d2"]);assert(a.every(r=>r.ok));
  assert.equal(balances(db,"race").coin,10);
  assert.equal(receipts(db,"race").filter(x=>x.kind==="daily").length,1);
  assert.equal(call(db,"race","redeem","initial").ok,true);
  const b=await race("redeem",["r1","r2"]);assert.equal(b.filter(r=>r.ok).length,1);
  assert.equal(receipts(db,"race").filter(x=>x.kind==="redeem").length,2);
  assert.equal(xp(db,"race"),20);assert.deepEqual(balances(db,"race"),{classroom:20,coin:10});
 } finally {db.close();}
});
}
