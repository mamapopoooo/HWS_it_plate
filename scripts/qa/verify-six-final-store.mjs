import assert from 'node:assert/strict'
import DatabaseSync from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixture,worker,plan } from './six-replay-fixture.mjs'
assert.equal(process.platform,'win32')
const file=join(mkdtempSync(join(tmpdir(),'six-finals-db-')),'synthetic.sqlite')
let sql=new DatabaseSync(file)
sql.exec(`CREATE TABLE admission(battle TEXT PRIMARY KEY,account TEXT NOT NULL,instances TEXT NOT NULL);
CREATE TABLE checkpoint(battle TEXT PRIMARY KEY,body TEXT NOT NULL);
CREATE TABLE final(battle TEXT PRIMARY KEY,event TEXT NOT NULL UNIQUE,seq INTEGER NOT NULL,outcome TEXT NOT NULL);`)
const lookup=(battle,account)=>sql.prepare(`SELECT a.battle,a.account,a.instances,f.event,f.seq,f.outcome
 FROM final f JOIN admission a ON f.battle=a.battle WHERE f.battle=? AND a.account=?`).get(battle,account)
for(const early of [false,true]){
 const battle=early?'SIM-early':'SIM-hit',account='SIM-owner',row=fixture()
 const instances=row.state.pets.filter(p=>p.side==='player').map(p=>battle+'-owned-'+p.id)
 const p0=row.state.pets[0],e0=row.state.pets[3]
 if(early){p0.hp=1;e0.speed=230;e0.skills.push('hit')}else p0.skills.push('hit')
 sql.exec('BEGIN')
 sql.prepare('INSERT INTO admission VALUES(?,?,?)').run(battle,account,JSON.stringify(instances))
 sql.prepare('INSERT INTO checkpoint VALUES(?,?)').run(battle,JSON.stringify(row))
 sql.exec('COMMIT')
 let interrupt=true
 const db={
   get row(){return JSON.parse(sql.prepare('SELECT body FROM checkpoint WHERE battle=?').get(battle).body)},
   set row(next){
     sql.exec('BEGIN IMMEDIATE')
     try{
       sql.prepare('UPDATE checkpoint SET body=? WHERE battle=?').run(JSON.stringify(next),battle)
       const end=next.events.at(-1)
       if(end?.kind==='finished'){
         assert.equal(end.outcome,next.outcome)
         const outcome={player:'win',enemy:'loss',draw:'draw'}[end.outcome]
         sql.prepare('INSERT INTO final VALUES(?,?,?,?)').run(battle,battle+':final',end.seq,outcome)
         if(interrupt){interrupt=false;throw Error('fixture rollback')}
       }
       sql.exec('COMMIT')
     }catch(err){sql.exec('ROLLBACK');throw err}
   }
 }
 function picks(side){
   const r=db.row
   return plan(side).filter(a=>r.state.pets.find(p=>p.id===a.actor).hp>0).map(a=>{
     if(early && r.turn===1 && a.actor==='enemy0')return {actor:a.actor,move:'hit',target:'player0'}
     if(!early && r.turn===12 && a.actor==='player0')return {actor:a.actor,move:'hit',target:'enemy2'}
     return side==='enemy'?{...a,target:'enemy0'}:a
   })
 }
 let submit=worker(db,picks)
 for(let turn=1;turn<=12;turn++){
   submit('player',turn,'P'+turn,picks('player'))
   assert.equal(lookup(battle,account),undefined)
   const args=['enemy',turn,'E'+turn,picks('enemy')]
   if(turn!==12){submit(...args);continue}
   assert.throws(()=>submit(...args),/fixture rollback/)
   assert.equal(lookup(battle,account),undefined)
   assert.notEqual(db.row.events.at(-1).kind,'finished')
   const receipt=submit(...args), before=JSON.stringify(db.row), audit=lookup(battle,account)
   sql.close();sql=new DatabaseSync(file);submit=worker(db,picks)
   assert.deepEqual(lookup(battle,account),audit)
   assert.equal(lookup(battle,'SIM-other'),undefined)
   assert.deepEqual(submit(...args),receipt)
   assert.equal(JSON.stringify(db.row),before)
   assert.deepEqual(lookup(battle,account),audit)
   assert.equal(sql.prepare('SELECT count(*) AS n FROM final WHERE battle=?').get(battle).n,1)
   assert.deepEqual(JSON.parse(audit.instances),instances)
   assert.equal(audit.outcome,early?'loss':'win')
   if(early)assert(db.row.events.some(e=>e.turn===1&&e.actor==='player0'&&e.kind==='cancelled'))
   console.log(JSON.stringify({...audit,rollbackThenRetry:true,reopened:true}))
 }
}
sql.close()
console.log('PASS; SQLite fixture '+file)
