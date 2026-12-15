import assert from 'node:assert/strict'
import { createFriendlyDatabaseAdapter } from '../../candidates/friendly-pvp/database-adapter.mjs'
import { openConfirmedFriendlyClassScope } from '../../candidates/friendly-pvp/confirmed-class-scope.mjs'
import { schema } from '../../server/utils/class-status-grants.mjs'
import { createFriendlyContactReader } from '../../candidates/friendly-pvp/contact-reader.mjs'

assert.equal(process.platform,'win32')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
process.env.PET_GARDEN_DB=':memory:'
const {db,initDb}=await import('../../server/db.js')
assert.ok(db.prepare('PRAGMA database_list').all().every(x=>!x.file))
initDb()
for(const [file,name] of [['migrate-v2','migrateV2'],['migrate-roster','migrateRoster']]){
 (await import('../../server/game/'+file+'.js'))[name]()
}
const clock=()=>1200
let approval={approved:true,campusId:'fixture-campus',termId:'fixture-term',start:1000,end:2000,classIds:['allowed','second','unconfirmed','stale']}
const config={readApprovedTerm:()=>approval,clock}
assert.equal(openConfirmedFriendlyClassScope(db,config)('allowed'),null)
db.exec(schema)
const scope=openConfirmedFriendlyClassScope(db,config)
const classes=['allowed','second','unconfirmed','stale','unlisted']
for(const id of classes)db.prepare('INSERT INTO classes(id,name) VALUES (?,?)').run(id,'Fixture')
const users=db.prepare("INSERT INTO users(id,username,role,is_guest,grade,class_id_ref,password_hash) VALUES(?,?,?,?,7,?,'')")
const roster=db.prepare("INSERT INTO students(id,student_no,name,grade,class_id) VALUES (?,?,'Fixture',7,?)")
const members=[['a','student',0,'allowed'],['e','student',0,'second'],['b','student',0,'unconfirmed'],['c','student',0,'stale'],
 ['t','teacher',0,'allowed'],['g','student',1,'allowed'],['d','student',0,'unlisted']]
const active=new Set(members.map(x=>x[0]))
for(const [actor,role,guest,cls] of members){
 users.run(actor,'fixture-'+actor,role,guest,cls);roster.run('person-'+actor,'fixture-'+actor,cls)
}
users.run('approver','fixture-approver','admin',0,'allowed')
const grant=db.prepare('INSERT INTO school_confirmed_classes VALUES (?,\'approver\',?,NULL)')
grant.run('allowed',1100)
grant.run('second',1100)
grant.run('stale',950)
grant.run('unlisted',1100)
const template=db.prepare("INSERT INTO pets_template(id,name,element,role,is_active) VALUES (?,'Fixture','test','test',1)")
const own=db.prepare('INSERT INTO player_pets(id,user_id,template_id) VALUES (?,?,?)')
const team=['owned1','owned2','owned3']
for(const p of team){template.run(p);own.run(p,'a',p)}
const code='SYNTHETIC-INVITE-01'
db.exec(`
 CREATE TABLE fixture_codes(code TEXT, campus TEXT, term TEXT, target TEXT, expires INT, enabled INT, PRIMARY KEY(code,campus,term));
 CREATE TABLE fixture_pairs(sender TEXT, recipient TEXT, campus TEXT, term TEXT, PRIMARY KEY(sender,recipient,campus,term));
`)
db.prepare('INSERT INTO fixture_codes VALUES (?,?,?,?,?,?)').run(code,'fixture-campus','fixture-term','e',1300,1)
db.prepare("INSERT INTO fixture_pairs VALUES ('a','e','fixture-campus','fixture-term')").run()
const visible=createFriendlyContactReader({clock,
 readIssuedCode({code,campusId,termId}){
  const row=db.prepare('SELECT campus AS campusId,term AS termId,target,expires AS expiresAt,enabled FROM fixture_codes WHERE code=? AND campus=? AND term=?').get(code,campusId,termId)
  return row?{...row,enabled:row.enabled===1}:null
 },
 readPairPermission({sender,recipient,campusId,termId}){
  return db.prepare('SELECT 1 FROM fixture_pairs WHERE sender=? AND recipient=? AND campus=? AND term=?').pluck().get(sender,recipient,campusId,termId)===1
 },
})
const api=createFriendlyDatabaseAdapter(db,{
 enabled:true,campusId:'fixture-campus',termId:'fixture-term',readClassScope:scope,
 authenticatedSubject:ctx=>typeof ctx==='string'?{id:ctx}:null,
 accountActive:id=>active.has(id),readVisibleContact:visible,
 readInstallation:()=>({installed:true,ready:true,approved:true}),
 readSelectedOwnedIds:id=>id==='a'?team:[],
 readApprovedProfile:()=>({approved:true,hp:40,speed:60,skills:['hit']}),
})
const can=id=>api.capability({method:'GET',context:id})
const delta=()=>db.prepare('SELECT total_changes()').pluck().get()
async function noWrite(fn){const prev=delta();await fn();assert.equal(delta(),prev)}
try{
 await noWrite(async()=>{
  assert.deepEqual(scope('allowed'),{allowed:true,campusId:'fixture-campus',termId:'fixture-term'})
  assert.equal((await can('a')).status,200)
  for(const id of ['b','c','t','g','d'])assert.equal((await can(id)).status,403)
  approval={...approval,approved:false}
  assert.equal((await can('a')).status,403)
  approval={...approval,approved:true,end:1200}
  assert.equal((await can('a')).status,403)
  approval={...approval,end:2000}
  active.delete('a')
  assert.equal((await can('a')).status,403)
  active.add('a')
 })
 db.exec("UPDATE school_confirmed_classes SET withdrawn_at=1200 WHERE class_id='allowed'")
 await noWrite(async()=>assert.equal((await can('a')).status,403))
 db.exec("UPDATE school_confirmed_classes SET withdrawn_at=NULL WHERE class_id='allowed'")
 db.exec("UPDATE students SET class_id='unconfirmed' WHERE student_no='fixture-a'")
 await noWrite(async()=>assert.equal((await can('a')).status,403))
 db.exec("UPDATE students SET class_id='allowed' WHERE student_no='fixture-a'")
 db.exec("DELETE FROM students WHERE student_no='fixture-a'")
 await noWrite(async()=>assert.equal((await can('a')).status,403))
 db.exec("INSERT INTO students(id,student_no,name,grade,class_id) VALUES ('person-a','fixture-a','Fixture',7,'allowed')")
 await noWrite(async()=>{
  assert.equal(api.lookupContact('a',code),'e')
  assert.equal(api.lookupContact('e',code),null)
  assert.equal(api.lookupContact('b',code),null)
  assert.equal(api.lookupContact('a','UNKNOWN-INVITE-CODE'),null)
  assert.equal(visible({actor:'a',code,campusId:'other-campus',termId:'fixture-term'}),null)
  assert.equal(visible({actor:'a',code,campusId:'fixture-campus',termId:'other-term'}),null)
 })
 db.exec("UPDATE fixture_codes SET expires=1200")
 await noWrite(async()=>assert.equal(api.lookupContact('a',code),null))
 db.exec("UPDATE fixture_codes SET expires=1300,enabled=0")
 await noWrite(async()=>assert.equal(api.lookupContact('a',code),null))
 db.exec("UPDATE fixture_codes SET enabled=1; DELETE FROM fixture_pairs")
 await noWrite(async()=>assert.equal(api.lookupContact('a',code),null))
 db.exec("INSERT INTO fixture_pairs VALUES ('a','e','fixture-campus','fixture-term'); UPDATE school_confirmed_classes SET withdrawn_at=1200 WHERE class_id='second'")
 await noWrite(async()=>assert.equal(api.lookupContact('a',code),null))
 console.log('PASS Windows synthetic contact scope: allowed shared code resolves only for its approved pair; unconfirmed class, expired or revoked code, revoked contact and outside term return nothing; no reads write data')
 console.log('PASS Windows real SQLite: existing school confirmation plus approved current term; withdrawal, leave, transfer, guests and teachers denied; read-only; explicit activity required')
}finally{db.close()}
