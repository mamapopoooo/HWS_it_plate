import A from 'node:assert/strict'
import {mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import Database from 'better-sqlite3'
import {openRankSettlement} from '../../candidates/ranked-pvp/rank-settlement.mjs'

A.equal(process.platform,'win32')
process.env.PET_GARDEN_DB=':memory:'
const {db,initDb}=await import('../../server/db.js')
A(db.pragma('database_list').every(row=>!row.file))
initDb();const {migrateV2}=await import('../../server/game/migrate-v2.js');migrateV2()
const directory=mkdtempSync(join(tmpdir(),'rank-storage-fixture-'))
const file=join(directory,'synthetic.sqlite')
await db.backup(file);db.close()
let test=new Database(file)
try{
 test.exec("INSERT INTO users(id,username,password_hash,role,is_guest) VALUES('A','fixture-a','','student',0),('B','fixture-b','','student',0),('C','fixture-c','','student',0)")
 const season=test.prepare('SELECT id FROM seasons WHERE is_active=1').pluck().get()
 for(const id of ['A','B','C'])test.prepare('INSERT INTO pvp_rankings(user_id,season_id) VALUES(?,?)').run(id,season)
 const proof={battle:'b1',season,final:true,terminalId:'terminal-1',kind:'human',outcome:'player',ruleVersion:'injected-fixture-only',
  player:{account:'A',admissionRank:1000},enemy:{account:'B',admissionRank:1000}}
 let verified=proof,policyCalls=0
 // Fixture numbers prove storage; no policy selection or balance recommendation.
 const open=()=>openRankSettlement(test,{enabled:true,readVerifiedTerminal:()=>verified,clock:()=>42,
  applyApprovedPolicy:({seat,current})=>{policyCalls++;return {...current,points:current.points+(seat==='player'?7:-7)}}})
 const input={battle:'b1',season}
 A.throws(()=>openRankSettlement(test),/disabled/)
 let adapter=open()
 test.exec("CREATE TRIGGER fixture_failure BEFORE INSERT ON ranked_battle_receipts WHEN NEW.user_id='B' BEGIN SELECT RAISE(ABORT,'fixture transaction rollback'); END;")
 A.throws(()=>adapter.settle(input),/transaction rollback/)
 A.deepEqual(test.prepare('SELECT points FROM pvp_rankings ORDER BY user_id').pluck().all(),[1000,1000,1000])
 A.equal(test.prepare('SELECT COUNT(*) FROM ranked_battle_settlements').pluck().get(),0)
 A.equal(test.prepare('SELECT COUNT(*) FROM ranked_battle_receipts').pluck().get(),0)
 test.exec('DROP TRIGGER fixture_failure')
 const first=adapter.settle(input)
 A.equal(first.replayed,false)
 A.deepEqual(first.receipts.map(r=>[r.account,r.before,r.after]),[['A',1000,1007],['B',1000,993]])
 test.close(); test=new Database(file); adapter=open()
 const preReplay=policyCalls
 A.deepEqual(adapter.settle(input),{...first,replayed:true})
 A.equal(policyCalls,preReplay)
 verified={...proof,outcome:'draw'}
 A.throws(()=>adapter.settle(input),/Conflicting/)
 const mirror={...proof,battle:'b2',terminalId:'terminal-2',kind:'mirror',enemy:{admissionRank:1000}}
 verified={...mirror,enemy:{...mirror.enemy,account:'C'}}
 A.throws(()=>adapter.settle({battle:'b2',season}),/Invalid ranking subjects/)
 verified=mirror
 A.deepEqual(adapter.settle({battle:'b2',season}).receipts.map(r=>[r.account,r.before,r.after]),[['A',1007,1014]])
 A.deepEqual(test.prepare('SELECT points FROM pvp_rankings ORDER BY user_id').pluck().all(),[1014,993,1000])
 test.exec('UPDATE seasons SET is_active=0')
 A.equal(adapter.settle({battle:'b2',season}).replayed,true)
 verified={...mirror,battle:'b3'}
 A.throws(()=>adapter.settle({battle:'b3',season}),/not active/)
 A.equal(test.prepare('SELECT COUNT(*) FROM ranked_battle_receipts').pluck().get(),3)
 console.log('PASS migrated schema; real rollback, human/mirror exactly-once, cold replay, archived season replay, no mirror-owner scoring')
}finally{
 test.close()
 for(const suffix of ['','-wal','-shm','-journal']){try{unlinkSync(file+suffix)}catch(e){if(e.code!=='ENOENT')throw e}}
 rmdirSync(directory)
}