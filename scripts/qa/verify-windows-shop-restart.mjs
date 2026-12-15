import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {once} from 'node:events';import {randomUUID,randomBytes} from 'node:crypto';import {createRequire,registerHooks} from 'node:module';import {mkdtempSync,realpathSync,readFileSync,lstatSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,dirname,basename} from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
assert.equal(process.platform,'win32');
const child=process.argv[2]==='child';
assert.notEqual(process.env.NODE_ENV,'production','QA refuses production mode before opening any file');
if(child){
 assert(process.connected&&typeof process.send==='function','QA child requires parent IPC');
 assert(process.argv.length===4&&['A','B','C'].includes(process.argv[3]),'Invalid QA child phase');
}else assert(process.argv.length===2,'QA takes no override arguments');
const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(join(root,'package.json'));
const url=p=>pathToFileURL(join(root,'server',p)).href;
const load=p=>import(url(p));
const user='synthetic-restart-student';
const owner='synthetic-archive-owner';
const skinId='qa-archive-skin';
if(child){
 // Tests the actual auth middleware/DB/HTTP route, not JWT signing. There is no signer on disk required.
 assert.equal(process.env.NODE_ENV,'test');
 const fixture=process.env.MOJING_FAKE_SHOP_SUBJECT;
 assert.match(fixture,/^[a-f0-9]{64}$/);
 const ownerFixture=process.env.MOJING_FAKE_ARCHIVE_SUBJECT;
 assert.match(ownerFixture,/^[a-f0-9]{64}$/);
 assert.notEqual(ownerFixture,fixture);
 const dbFile=process.env.PET_GARDEN_DB;
 assert(typeof dbFile==='string'&&basename(dbFile)==='shop.sqlite','Invalid QA database name');
 const dir=dirname(dbFile),temp=realpathSync(tmpdir());
 assert.equal(dirname(dir),temp,'QA database must be directly below OS temp');
 assert.match(basename(dir),/^mojing-shop-restart-qa-[A-Za-z0-9]{6}$/);
 assert.equal(realpathSync(dir),dir,'QA directory cannot be redirected');
 const sentinel=join(dir,'owner.fixture');
 assert(lstatSync(sentinel).isFile()&&realpathSync(sentinel)===sentinel);
 assert.equal(readFileSync(sentinel,'utf8'),fixture,'QA database does not belong to this parent');
 if(process.argv[3]!=='A')assert(lstatSync(dbFile).isFile()&&realpathSync(dbFile)===dbFile);
 else { let existing=false;try{lstatSync(dbFile);existing=true}catch(e){if(e.code!=='ENOENT')throw e}assert(!existing,'QA first process requires an empty database slot'); }
 const substitute='data:text/javascript,'+encodeURIComponent('export const verifyToken=t=>t==='+JSON.stringify(fixture)+'?{userId:'+JSON.stringify(user)+'}:t==='+JSON.stringify(ownerFixture)+'?{userId:'+JSON.stringify(owner)+'}:null;export const generateToken=()=>{throw Error("Signing out of scope")};');
 const importer=new Set([url('middleware/auth.js'),url('routes/game-v2.js'),url('utils/studentLogin.js')]);
 registerHooks({resolve(specifier,context,next){if(importer.has(context.parentURL)&&specifier.startsWith('.')&&new URL(specifier,context.parentURL).href===url('utils/token.js'))return {url:substitute,shortCircuit:true};return next(specifier,context)}});
 const express=require('express');const {db,initDb}=await load('db.js');
 if(process.argv[3]==='A'){initDb();(await load('game/migrate-v2.js')).migrateV2();(await load('game/migrate-v3.js')).migrateV3();(await load('game/migrate-roster.js')).migrateRoster();
 db.prepare('INSERT INTO users(id,username,password_hash,role,grade,game_points) VALUES(?,?,?,?,?,?)').run(user,user,'test','student',6,15);
 const item=db.prepare('INSERT INTO items_template(id,name,type,price) VALUES(?,?,?,?)');item.run('qa-item','QA Item','test',7);
 db.prepare('INSERT INTO users(id,username,password_hash,role,grade,game_points) VALUES(?,?,?,?,?,?)').run(owner,owner,'test','student',6,25);
 db.prepare('INSERT INTO characters(id,user_id) VALUES(?,?)').run('qa-archive-character',owner);
 db.prepare('INSERT INTO character_skins(id,name,theme,gender,price,image) VALUES(?,?,?,?,?,?)').run(skinId,'Synthetic Archive Skin','school','unisex',7,'/fixture.webp');
 }else if(process.argv[3]==='B'){
   // Model an approved back-office archive on fixtures only; no admin route is invented.
   assert.equal(db.prepare('UPDATE character_skins SET is_active=0 WHERE id=? AND is_active=1').run(skinId).changes,1);
 }
 const app=express();app.use(express.json());app.use((q,s,n)=>{if(process.argv[3]==='A'&&q.get('x-qa-drop')==='1'&&q.path==='/api/v2/shop/buy'){const original=s.json.bind(s);s.json=body=>{if(body?.success){s.destroy();return s}return original(body)}}n()});
 app.use('/api/v2',(await load('routes/game-v2.js')).default);
 app.use('/api/v3',(await load('routes/game-v3.js')).default);
 const srv=app.listen(0,'127.0.0.1');await once(srv,'listening');
 process.send({port:srv.address().port,pid:process.pid});
 process.on('message',()=>srv.close(()=>{db.close();process.exit(0)}));
} else {
const dir=mkdtempSync(join(realpathSync(tmpdir()),'mojing-shop-restart-qa-'));
const dbPath=join(dir,'shop.sqlite');
const fixture=randomBytes(32).toString('hex');
const ownerFixture=randomBytes(32).toString('hex');
writeFileSync(join(dir,'owner.fixture'),fixture,{flag:'wx'});
const env={...process.env,NODE_ENV:'test',PET_GARDEN_DB:dbPath,MOJING_FAKE_SHOP_SUBJECT:fixture,MOJING_FAKE_ARCHIVE_SUBJECT:ownerFixture};delete env.PET_GARDEN_TOKEN_SECRET;const Database=require('better-sqlite3');
const inspect=()=>{const d=new Database(dbPath,{readonly:true,fileMustExist:true});try{return {balance:d.prepare('SELECT game_points FROM users WHERE id=?').pluck().get(user),items:d.prepare('SELECT item_id, quantity FROM player_items WHERE user_id=?').all(user),ledger:d.prepare('SELECT item_id,cost_points FROM exchange_records WHERE user_id=? ORDER BY rowid').all(user),orders:d.prepare('SELECT order_id,receipt FROM item_purchase_orders WHERE user_id=? ORDER BY rowid').all(user)}}finally{d.close()}};
let p;const open=async phase=>{p=spawn(process.execPath,[fileURLToPath(import.meta.url),'child',phase],{env,stdio:['ignore','ignore','inherit','ipc']});const [v]=await Promise.race([once(p,'message'),once(p,'exit').then(a=>{throw Error('child exit '+a)})]);return v};const shut=async()=>{const x=once(p,'exit');p.send('stop');assert.equal((await x)[0],0);p=null};
const call=(proc,path,body,drop=false)=>fetch('http://127.0.0.1:'+proc.port+'/api/v2'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+fixture,'Content-Type':'application/json',...(drop?{'x-qa-drop':'1'}:{})},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(5000)});
const charCall=(proc,path,token,body)=>fetch('http://127.0.0.1:'+proc.port+'/api/v3/character'+path,{
 method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
 body:body&&JSON.stringify(body),signal:AbortSignal.timeout(5000),
});
const inspectArchive=()=>{
 const d=new Database(dbPath,{readonly:true,fileMustExist:true});
 try{return {
  balances:d.prepare('SELECT id,game_points FROM users WHERE id IN (?,?) ORDER BY id').all(user,owner),
  owned:d.prepare('SELECT user_id,skin_id,obtained_at FROM player_character_skins WHERE skin_id=? ORDER BY user_id').all(skinId),
  equipped:d.prepare('SELECT current_skin_id FROM characters WHERE user_id=?').pluck().get(owner),
  status:d.prepare('SELECT is_active FROM character_skins WHERE id=?').pluck().get(skinId),
 }}finally{d.close()}
};
try{const a=await open('A');
const listing=await (await charCall(a,'/shop',ownerFixture)).json();
const skin=listing.skins.find(row=>row.id===skinId);assert.equal(skin.price,7);
const bought=await charCall(a,'/buy-skin',ownerFixture,{skinId,expectedPrice:skin.price});
assert.equal(bought.status,200);assert.equal((await bought.json()).newPoints,18);
const stateBeforeArchive=inspectArchive();
assert.equal(stateBeforeArchive.owned.length,1);assert.equal(stateBeforeArchive.owned[0].user_id,owner);
assert.equal(stateBeforeArchive.status,1);assert.equal(stateBeforeArchive.equipped,'');const cat=await (await call(a,'/shop/catalog')).json();const row=cat.items.find(x=>x.id==='qa-item'); assert.equal(row.price,7);assert(!cat.items.some(x=>x.id==='item_1'));assert(cat.previewItems.some(x=>x.id==='item_1'&&!Object.hasOwn(x,'price')));
const first={itemId:'qa-item',orderId:randomUUID(),expectedPrice:row.price};
await assert.rejects(call(a,'/shop/buy',first,true),/fetch failed/);
await shut();const snapshot=inspect();assert.equal(snapshot.balance,8);assert.deepEqual(snapshot.items,[{item_id:'qa-item',quantity:1}]);assert.deepEqual(snapshot.ledger,[{item_id:'qa-item',cost_points:7}]);assert.equal(snapshot.orders.length,1);
const b=await open('B');assert.notEqual(a.pid,b.pid);const replay=await call(b,'/shop/buy',first);assert.equal(replay.status,200);assert.deepEqual(await replay.json(),{...JSON.parse(snapshot.orders[0].receipt),replayed:true});assert.deepEqual(inspect(),snapshot);
const next=await call(b,'/shop/buy',{...first,orderId:randomUUID()});assert.equal(next.status,200);const newReceipt=await next.json();assert.notEqual(newReceipt.receiptId,JSON.parse(snapshot.orders[0].receipt).receiptId);const two=inspect();assert.equal(two.balance,1);assert.equal(two.items[0].quantity,2);assert.equal(two.ledger.length,2);assert.equal(two.orders.length,2);
for(const [body,status,code] of [[{...first,orderId:randomUUID()},400,'INSUFFICIENT_POINTS'],[{itemId:'item_1',orderId:randomUUID(),expectedPrice:4},409,'ITEM_NOT_FOR_SALE']]){const r=await call(b,'/shop/buy',body);assert.equal(r.status,status);assert.equal((await r.json()).code,code);assert.deepEqual(inspect(),two)}
const archived=inspectArchive();
assert.deepEqual(archived,{...stateBeforeArchive,status:0,balances:stateBeforeArchive.balances.map(x=>x.id===user?{...x,game_points:two.balance}:x)});
assert.equal(archived.balances.find(x=>x.id===owner).game_points,18);
const ownerCatalog=await (await charCall(b,'/shop',ownerFixture)).json();
assert(!ownerCatalog.skins.some(row=>row.id===skinId));
assert.deepEqual(ownerCatalog.ownedArchivedSkins.map(row=>row.id),[skinId]);
const otherCatalog=await (await charCall(b,'/shop',fixture)).json();
assert(!otherCatalog.skins.some(row=>row.id===skinId));
assert(!otherCatalog.ownedArchivedSkins.some(row=>row.id===skinId));
const staleBuy=await charCall(b,'/buy-skin',fixture,{skinId,expectedPrice:skin.price});
assert.equal(staleBuy.status,404);assert.equal((await staleBuy.json()).code,'SKIN_UNAVAILABLE');
assert.deepEqual(inspectArchive(),archived);
const equip=await charCall(b,'/equip-skin',ownerFixture,{skinId});
assert.equal(equip.status,200);assert.deepEqual(await equip.json(),{success:true,equippedSkinId:skinId});
const equipped={...archived,equipped:skinId};
assert.deepEqual(inspectArchive(),equipped);
assert.equal((await (await charCall(b,'/shop',ownerFixture)).json()).equippedSkinId,skinId);
await shut();
const c=await open('C');
assert.notEqual(b.pid,c.pid);
const afterRestart=await (await charCall(c,'/shop',ownerFixture)).json();
assert.equal(afterRestart.equippedSkinId,skinId);
assert.deepEqual(afterRestart.ownedArchivedSkins.map(row=>row.id),[skinId]);
assert.equal(afterRestart.balance,18);
await shut();assert.deepEqual(inspectArchive(),equipped);
console.log('PASS actual V3 character shop: archived stale quote rejected without a debit, owner alone sees archive and equips; paid ownership and equip durable');
assert.deepEqual(inspect(),two);console.log('PASS distinct Windows service PIDs '+a.pid+' -> '+b.pid+'; committed dropped response, exact replay, second distinct order, insufficient/preview no writes; wallet 15->8->1, quantity/ledger/orders 0->1->2');
}finally{p?.kill()} }
