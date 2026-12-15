import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createFriendlyDatabaseAdapter } from '../../candidates/friendly-pvp/database-adapter.mjs'

assert.equal(process.platform,'win32')
assert.deepEqual(process.argv.slice(2),['--run-qa'])
process.env.PET_GARDEN_DB=':memory:'
const {db,initDb}=await import('../../server/db.js')
assert.ok(db.prepare('PRAGMA database_list').all().every(x=>!x.file))
initDb()
for(const [file,name] of [['migrate-v2','migrateV2'],['migrate-v3','migrateV3'],['migrate-roster','migrateRoster'],['import-seeds','importSeeds']]){
 (await import('../../server/game/'+file+'.js'))[name]()
}
;(await import('../../server/utils/userSchema.js')).ensureUserColumns()

const people=['a','b','c','d','e']
const classes=['current-a','current-a','current-a','old-term','different-campus']
const models=['pet_luwu','pet_zheng','pet_chiru']
for(const name of new Set(classes))db.prepare('INSERT INTO classes(id,name) VALUES(?,?)').run(name,'Fixture '+name)
const active=new Set(people)
const team=new Map()
for(const [i,actor] of people.entries()){
 const username='Synthetic-'+actor
 db.prepare('INSERT INTO users(id,username,role,is_guest,grade,class_id_ref,password_hash) VALUES(?,?,\'student\',0,7,?,\'\')').run(actor,username,classes[i])
 db.prepare('INSERT INTO students(id,student_no,name,grade,class_id) VALUES(?,?,\'Fictional Student\',7,?)').run('fixture-'+actor,username,classes[i])
 const ids=models.map((template,n)=>{
  const pet=actor+'-private-'+n
  db.prepare('INSERT INTO player_pets(id,user_id,template_id) VALUES(?,?,?)').run(pet,actor,template)
  return pet
 })
 team.set(actor,ids)
}
let installation={installed:true,ready:true,approved:true}
const scope={
 'current-a':{allowed:true,campusId:'fictional-campus',termId:'fixture-current'},
 'old-term':{allowed:true,campusId:'fictional-campus',termId:'fixture-old'},
 'different-campus':{allowed:true,campusId:'outside',termId:'fixture-current'},
}
const contacts=[]
const sessionMap=new Map(people.map(actor=>['Fixture '+actor,{id:actor,role:'student'}]))
const input={
 enabled:true,campusId:'fictional-campus',termId:'fixture-current',
 authenticatedSubject:req=>sessionMap.get(req.headers.authorization),
 accountActive:actor=>active.has(actor),readClassScope:id=>scope[id],readInstallation:()=>installation,
 readVisibleContact:(ctx)=>{contacts.push(ctx);return ctx.actor==='a'&&ctx.code==='QA-CODE-ABCD'?'b':null},
 readSelectedOwnedIds:actor=>team.get(actor),
 readApprovedProfile:template=>models.includes(template)?{approved:true,hp:40,speed:60,skills:['hit']}:null,
}
assert.throws(()=>createFriendlyDatabaseAdapter(db),/not configured/)
for(const key of ['authenticatedSubject','accountActive','readClassScope','readVisibleContact','readSelectedOwnedIds','readApprovedProfile','readInstallation']){
 assert.throws(()=>createFriendlyDatabaseAdapter(db,{...input,[key]:undefined}),/not configured/)
}
const adapter=createFriendlyDatabaseAdapter(db,input)
const server=createServer(async(req,res)=>{
 if(req.url!=='/pvp/capability'){res.writeHead(404).end();return}
 const answer=await adapter.capability({method:req.method,context:req})
 res.writeHead(answer.status,{'Content-Type':'application/json','Cache-Control':'private, no-store',...answer.headers})
 res.end(JSON.stringify(answer.value))
}).listen(0,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const query=async (actor,method='GET')=>{
 const res=await fetch(origin+'/pvp/capability',{method,headers:{...(actor?{Authorization:'Fixture '+actor}:{}),'X-Role':'student','X-School':'fictional-campus','X-Class':'current-a'}})
 return {status:res.status,value:await res.json(),cache:res.headers.get('cache-control')}
}
const changes=()=>db.prepare('SELECT total_changes()').pluck().get()
try{
 const start=changes()
 assert.deepEqual(await query('a'),{status:200,value:{friendly:true},cache:'private, no-store'})
 assert.equal((await query(null)).status,401)
 assert.equal((await query('a','POST')).status,404)
 assert.equal((await query('d')).status,403)
 assert.equal((await query('e')).status,403)
 installation={...installation,approved:false}
 assert.equal((await query('a')).status,404)
 installation={...installation,approved:true,ready:false}
 assert.equal((await query('a')).status,404)
 installation={...installation,ready:true}
 active.delete('a')
 assert.equal((await query('a')).status,403)
 assert.equal(adapter.lookupContact('a','QA-CODE-ABCD'),null)
 assert.equal(contacts.length,0)
 active.add('a')
 assert.equal(adapter.lookupContact('a','QA-CODE-ABCD'),'b')
 assert.equal(adapter.lookupContact('c','QA-CODE-ABCD'),null)
 assert.equal(adapter.lookupContact('d','QA-CODE-ABCD'),null)
 active.delete('b')
 assert.equal(adapter.lookupContact('a','QA-CODE-ABCD'),null)
 active.add('b')
 const selected=team.get('a')
 assert.deepEqual(adapter.readOwnRoster('a').map(p=>p.id),selected)
 team.set('a',[selected[0],selected[1],team.get('b')[2]])
 assert.equal((await query('a')).status,409)
 team.set('a',selected)
 assert.equal(changes(),start)
 db.prepare("UPDATE students SET class_id='old-term' WHERE student_no='Synthetic-a'").run()
 const moved=changes()
 assert.equal((await query('a')).status,403)
 assert.equal(changes(),moved)
 db.prepare("UPDATE users SET role='teacher' WHERE id='b'").run()
 db.prepare("UPDATE users SET is_guest=1 WHERE id='c'").run()
 const changed=changes()
 assert.equal((await query('b')).status,403)
 assert.equal((await query('c')).status,403)
 assert.equal(changes(),changed)
 console.log('PASS Windows real public schema: installed approved read-only capability; roster/campus/term/role/guest/activity/contact/ownership boundaries; zero writes from adapter')
}finally{await new Promise(ok=>server.close(ok));db.close()}
