import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {once} from 'node:events'
import {readFileSync,mkdtempSync,mkdirSync,realpathSync,openSync,closeSync,rmSync} from 'node:fs'
import {join,basename,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'

assert.equal(process.platform,'win32')
assert.notEqual(process.env.NODE_ENV,'production')
const parent=realpathSync(tmpdir()), directory=mkdtempSync(join(parent,'mojing-cold-qa-'))
const checkout=realpathSync(process.argv[2]??new URL('../../',import.meta.url))
const require=createRequire(join(checkout,'package.json'))
const load=p=>import(pathToFileURL(join(checkout,p)).href)
const express=require('express'), Database=require('better-sqlite3')
const appSource=join(directory,'game.sqlite'), restores=join(directory,'restore')
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
async function copyCold(src,dst){
 assert.equal(dirname(realpathSync(src)),dirname(src))
 assert.equal(dirname(realpathSync(dirname(dst))),directory)
 closeSync(openSync(dst,'wx'))
 const db=new Database(src,{readonly:true,fileMustExist:true})
 try{await db.backup(dst)}finally{db.close()}
 const restored=new Database(dst,{readonly:true,fileMustExist:true})
 try{assert.deepEqual(restored.pragma('integrity_check',{simple:true}),'ok')}finally{restored.close()}
}
const previousTemp=process.env.TEMP, previousTmp=process.env.TMP
let db,server
try{
 mkdirSync(restores)
 Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_TOKEN_SECRET:randomUUID()+randomUUID(),PET_GARDEN_DB:appSource,TEMP:directory,TMP:directory})
 const main=await load('server/db.js');db=main.db;main.initDb()
 ;(await load('server/game/migrate-v2.js')).migrateV2()
 ;(await load('server/game/migrate-v3.js')).migrateV3()
 ;(await load('server/game/migrate-roster.js')).migrateRoster()
 db.prepare("INSERT INTO users(id,username,password_hash,role,grade,game_points) VALUES(?,?,?,?,?,?)").run('cold-student','synthetic-cold-student','qa-disabled','student',7,100)
 db.prepare("INSERT INTO items_template(id,name,type,price) VALUES(?,?,?,?)").run('cold-item','Synthetic item','test',7)
 const router=(await load('server/routes/game-v2.js')).default
 const token=(await load('server/utils/token.js')).generateToken('cold-student')
 const app=express();app.use(express.json());app.use('/api/v2',router)
 server=app.listen(0,'127.0.0.1');await once(server,'listening')
 const call=(path,body)=>fetch('http://127.0.0.1:'+server.address().port+'/api/v2'+path,{
  method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:body&&JSON.stringify(body),signal:AbortSignal.timeout(5000)})
 const initial=await call('/wallet');assert.equal(initial.status,200)
 const catalog=await call('/shop/catalog');assert.equal(catalog.status,200)
 const row=(await catalog.json()).items.find(item=>item.id==='cold-item')
 const orderId=randomUUID()
 const buy=await call('/shop/buy',{itemId:row.id,quantity:1,orderId,expectedPrice:row.price})
 assert.equal(buy.status,200,await buy.text())
 await new Promise(done=>server.close(done));server=null
 const inspectGame=d=>{
  const user=d.prepare("SELECT role,grade,game_points FROM users WHERE id='cold-student'").get()
  const item=d.prepare("SELECT quantity FROM player_items WHERE user_id='cold-student' AND item_id='cold-item'").get()
  const receipt=d.prepare("SELECT receipt FROM item_purchase_orders WHERE user_id='cold-student' AND order_id=?").pluck().get(orderId)
  assert.deepEqual(user,{role:'student',grade:7,game_points:100-row.price})
  assert.equal(item.quantity,1);assert(receipt)
  return {user,item,receipt}
 }
 const expected=inspectGame(db);db.close();db=null
 const slot=randomUUID(), {openStorySave}=await load('scripts/qa/pve-story-save.mjs')
 const story=openStorySave(slot)
 try{assert.equal(story.claim({stage:'story-1',coin:10,xp:15}),true)}finally{story.close()}
 const storySource=join(directory,'mojing-pve-story-qa-v1',slot+'.sqlite')
 assert.equal(dirname(realpathSync(dirname(storySource))),directory)
 for(const [source,name,inspect,wanted] of [
  [appSource,'game.sqlite',inspectGame,expected],
  [storySource,slot+'.sqlite',d=>d.prepare('SELECT stage,coin,xp FROM qa_story_receipts').all(),[{stage:'story-1',coin:10,xp:15}]]
 ]){
  const before=sha(source), target=join(restores,name)
  await copyCold(source,target);const restoredHash=sha(target)
  await assert.rejects(copyCold(source,target),{code:'EEXIST'})
  assert.equal(sha(target),restoredHash)
  const recovered=new Database(target,{readonly:true,fileMustExist:true})
  try{assert.deepEqual(inspect(recovered),wanted)}finally{recovered.close()}
  assert.equal(sha(source),before)
 }
 console.log('PASS Windows cold restore: actual server account, wallet, inventory and exact order receipt; actual standalone PvE receipt; both sources unchanged; existing destinations refused')
}finally{
 if(server)await new Promise(done=>server.close(done))
 db?.close()
 for(const [key,value] of [['TEMP',previousTemp],['TMP',previousTmp]]){if(value===undefined)delete process.env[key];else process.env[key]=value}
 const resolved=realpathSync(directory);assert.equal(dirname(resolved),parent);assert.match(basename(resolved),/^mojing-cold-qa-/)
 rmSync(resolved,{recursive:true,force:true})
}
