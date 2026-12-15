
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import Sqlite from 'better-sqlite3'
import {createOwnedPvpReleaseReader} from './owned-pvp-release-catalog.mjs'
import {startFriendlyPvp} from './six-friendly-invites.mjs'
assert.equal(process.platform,'win32')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
assert.notEqual(process.env.NODE_ENV,'production')
Object.assign(process.env,{NODE_ENV:'development',PET_GARDEN_DB:':memory:'})
const {db,initDb}=await import('../../server/db.js')
assert(db.prepare('PRAGMA database_list').all().every(x=>!x.file));initDb()
for(const n of ['V2','V3','Roster'])(await import('../../server/game/migrate-'+n.toLowerCase()+'.js'))['migrate'+n]()
;(await import('../../server/utils/userSchema.js')).ensureUserColumns()
const people=Array.from({length:8},(_,i)=>'qa-catalog-'+i), tokens=people.map(()=>randomUUID())
const known=['qa-wave-v1','qa-ward-v1','qa-basic-v1'], unknown='qa-no-profile-v1', inactive='qa-inactive-v1'
for(const t of [...known,unknown,inactive])db.prepare("INSERT INTO pets_template(id,name,element,role,description,skills_json,image_prefix,sort_order,is_active) VALUES (?,?,'qa','qa','synthetic only','[]','',1000,?)").run(t,t,Number(t!==inactive))
db.prepare("INSERT INTO classes(id,name) VALUES('qa-catalog-class','Synthetic catalog')").run()
for(const user of people){
 db.prepare("INSERT INTO users(id,username,password_hash,role,grade,class_id_ref,game_points) VALUES(?,?, '','student',7,'qa-catalog-class',13)").run(user,user)
 db.prepare("INSERT INTO students(id,student_no,name,class_id,grade) VALUES(?,?,?,'qa-catalog-class',7)").run(user,user,user)
 ;[...known,unknown,inactive].forEach((t,i)=>db.prepare('INSERT INTO player_pets(id,user_id,template_id,level) VALUES(?,?,?,1)').run(user+'-pet'+i,user,t))
}
const team=user=>[0,1,2].map(i=>user+'-pet'+i)
const baseline=()=>['users','pets_template','player_pets','pvp_rankings','game_points_records'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all())
const before=baseline(),changeCount=db.prepare('SELECT total_changes()').pluck().get()
const sha=b=>createHash('sha256').update(b).digest('hex')
const row=(template,i,rev)=>({template,version:'profile-'+rev,hp:52,speed:50,skills:i===0&&rev==='r1'?['hit','wave']:i===1?['hit','ward']:['hit']})
const doc=revision=>({revision,ruleVersion:'six-qa-only',profiles:[...known,inactive].map((t,i)=>row(t,i,revision))})
const encode=d=>Buffer.from(JSON.stringify(d))
let approved=null, source=new Map(), approvalReads=0
function install(doc){
 const body=encode(doc);source.set(doc.revision,body);approved={revision:doc.revision,sha256:sha(body),state:'approved'}
}
const opts={expectedRuleVersion:'six-qa-only',readApproval:()=>{approvalReads++;return approved},readManifest:r=>source.get(r)}
const defaultReader=createOwnedPvpReleaseReader(db,opts)
assert.equal(defaultReader(),null);assert.equal(approvalReads,0)
assert.equal(createOwnedPvpReleaseReader(db,{enabled:true})(),null)
for(const expectedRuleVersion of [undefined,'','NOT-A-RULE',1]){
 assert.equal(createOwnedPvpReleaseReader(db,{enabled:true,...opts,expectedRuleVersion})(),null)
}
assert.equal(approvalReads,0)
process.env.NODE_ENV='production';assert.equal(createOwnedPvpReleaseReader(db,{enabled:true,...opts})(),null);assert.equal(approvalReads,0);process.env.NODE_ENV='development'
const read=createOwnedPvpReleaseReader(db,{enabled:true,...opts})
assert.equal(read(),null)
install(doc('r1'));const oldApproval=approved, original=source.get('r1')
source.delete('r1');assert.equal(read(),null)
source.set('r1',Buffer.from('bad digest'));assert.equal(read(),null)
for(const broken of [
 {...doc('r1'),revision:'wrong-r1'},
 {...doc('r1'),ruleVersion:'six-qa-other'},
 {...doc('r1'),profiles:[row(known[0],0,'r1'),row(known[0],0,'r1')]},
 {...doc('r1'),profiles:[{...row(known[0],0,'r1'),skills:['hit','invalid']}]},
 {...doc('r1'),profiles:[{...row(known[0],0,'r1'),skills:['hit','hit']}]},
]){
 const b=encode(broken);source.set('r1',b);approved={...oldApproval,sha256:sha(b)};assert.equal(read(),null)
}
const invalid=Buffer.from('{invalid');source.set('r1',invalid);approved={...oldApproval,sha256:sha(invalid)};assert.equal(read(),null)
source.set('r1',original);approved=oldApproval
const check=read()
assert.equal(check.revision,'r1')
assert.deepEqual(check.lookup(people[0],team(people[0])).pets[0].skills,['hit','wave'])
assert.equal(check.lookup(people[0],[people[1]+'-pet0',...team(people[0]).slice(1)]),null)
assert.equal(check.lookup(people[0],[people[0]+'-pet3',...team(people[0]).slice(1)]),null)
assert.equal(check.lookup(people[0],[people[0]+'-pet4',...team(people[0]).slice(1)]),null)
const roster=(a,b)=>{
 const frozen=read();if(!frozen)return null
 const lineups=[a,b].map(x=>frozen.lookup(x,team(x)));if(lineups.some(x=>!x))return null
 return {catalogRevision:frozen.revision,energy:{player:45,enemy:45},
  pets:lineups.flatMap((l,i)=>l.pets.map((p,j)=>{const side=i?'enemy':'player';return{id:side+j,side,hp:p.hp,max:p.hp,shield:0,speed:p.speed,profileVersion:p.profileVersion,skills:p.skills}}))}
}
const directory=mkdtempSync(join(tmpdir(),'mojing-catalog-proof-'))
const boot=(prepareRoster=roster)=>startFriendlyPvp({enabled:true,directory,lookupAccount:raw=>people[tokens.indexOf(raw.replace(/^catqa=/,''))]??null,
 lookupTarget:(sender,code)=>{const i=people.indexOf(sender);return i>=0&&i%2===0&&code==='QA-CATALOG-RIGHT-'+i?people[i+1]:null},turnMs:60000,prepareRoster})
let host
const request=async(i,p,b)=>{
 const r=await fetch(host.origin+p,{signal:AbortSignal.timeout(5000),headers:{Cookie:'catqa='+tokens[i],...(b?{'Content-Type':'application/json'}:{})},
  ...(b?{method:'POST',body:JSON.stringify(b)}:{})})
 return {status:r.status,data:await r.json()}
}
const invite=async i=>{const x=await request(i,'/friendly/invite',{recipientCode:'QA-CATALOG-RIGHT-'+i});assert.equal(x.status,201);return x.data.inviteId}
const accept=(i,inviteId)=>request(i,'/friendly/accept',{inviteId})
const snapshot=async i=>{const x=await request(i,'/pvp/snapshot');assert.equal(x.status,200);return x.data}
const skills=s=>s.state.pets.find(p=>p.id==='player0').skills
try{
 host=await boot()
 const one=await accept(1,await invite(0));assert.equal(one.status,200);const first=await snapshot(0);assert.deepEqual(skills(first),['hit','wave'])
 const pending=await invite(2)
 install(doc('r2'))
 assert.deepEqual(skills(await snapshot(0)),['hit','wave'])
 const two=await accept(3,pending);assert.equal(two.status,200);assert.deepEqual(skills(await snapshot(2)),['hit'])
 const three=await accept(5,await invite(4));assert.equal(three.status,200);assert.deepEqual(skills(await snapshot(4)),['hit'])
 const waiting=await invite(6)
 approved={...approved,state:'revoked'}
 assert.equal(read(),null);const no=await accept(7,waiting);assert.equal(no.status,409);assert.equal(no.data.code,'FRIENDLY_ROSTER_REQUIRED')
 assert.equal((await request(7,'/pvp/snapshot')).status,404)
 await host.close();host=await boot()
 const resumed=await snapshot(0);assert.equal(resumed.battleId,first.battleId);assert.deepEqual(skills(resumed),['hit','wave'])
 const draft=await request(0,'/pvp/draft',{battleId:resumed.battleId,turn:resumed.turn,revision:resumed.own.revision,actions:[{actor:'player0',move:'wave',target:null}]})
 assert.equal(draft.status,200);assert.equal((await snapshot(0)).own.actions[0].move,'wave')
 const readOnly=new Sqlite(join(directory,'invites.sqlite'),{readonly:true,fileMustExist:true})
 try{const stored=readOnly.prepare('SELECT state FROM friendly_rosters WHERE battle=?').pluck();for(const [x,rev] of [[one,'r1'],[two,'r2'],[three,'r2']]){const row=JSON.parse(stored.get(x.data.battleId));assert.equal(row.catalogRevision,rev);assert(row.pets.every(p=>p.profileVersion==='profile-'+rev))}}finally{readOnly.close()}
 assert.deepEqual(skills(await snapshot(2)),['hit']);assert.deepEqual(before,baseline())
 assert.equal(db.prepare('SELECT total_changes()').pluck().get(),changeCount)
 console.log('PASS Windows owned PvP release reader: default off; approved digest/schema/active ownership; pending uses accept revision; old room survives ordinary update, hard withdrawal and cold reopen; new denied and roster/rank/wallet unchanged')
}finally{
 await host?.close();db.close()
 for(const f of readdirSync(directory)){assert.match(f,/^(invites|room-[a-f0-9-]{36})\.sqlite(?:-(journal|wal|shm))?$/);unlinkSync(join(directory,f))}
 rmdirSync(directory)
}
