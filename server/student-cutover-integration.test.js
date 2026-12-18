// @vitest-environment node
import { once } from 'node:events'
import Database from 'better-sqlite3'
import express from 'express'
import { it, expect, vi } from 'vitest'

const fixture=vi.hoisted(()=>({db:null}))
vi.mock('./db.js',()=>({get db(){return fixture.db}}))
vi.mock('./utils/token.js',()=>({
 verifyToken:value=>value==='legacy-student'?{userId:'fake-a'}:value==='teacher-token'?{userId:'fixture-teacher'}:null,
 generateToken:()=> 'fixture-admin-token',
}))
const {installStudentCutover}=await import('../candidates/student-login/install-cutover.mjs')
const domain='https://fixture.school.invalid'
it('checks production wallet and ranking middleware with the staged student login',async()=>{
 const db=fixture.db=new Database(':memory:')
 db.exec(`
  CREATE TABLE classes(id TEXT PRIMARY KEY,name TEXT);
  CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,role TEXT,is_guest INTEGER,class_id_ref TEXT,grade INT,game_points INT);
  CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT,gender TEXT);
  CREATE TABLE trainers(user_id TEXT PRIMARY KEY, title TEXT, level INT, avatar TEXT);
  CREATE TABLE characters(id TEXT PRIMARY KEY,user_id TEXT NOT NULL UNIQUE,gender TEXT,
    nickname TEXT,created_at INTEGER,updated_at INTEGER);
  CREATE TABLE game_points_records(user_id TEXT,amount INT,created_at INT);
  CREATE TABLE battle_records(player_a_id TEXT,player_b_id TEXT,created_at INT);
  CREATE TABLE player_fragments(user_id TEXT,count INTEGER);
  CREATE TABLE player_pets(user_id TEXT,template_id TEXT,power INT);
  CREATE TABLE economy_config(key TEXT,value_json TEXT);
  CREATE TABLE ranking_config(id TEXT,metric TEXT,scope TEXT,is_active INT);
  INSERT INTO classes VALUES ('six','Fixture 6'),('seven','Fixture 7');
  INSERT INTO trainers VALUES ('fake-a','Fixture title',4,'test-avatar'),('fixture-teacher','Staff title',1,'staff-avatar');
  INSERT INTO characters(id,user_id,nickname) VALUES ('fixture-a-character','fake-a','Untrusted Avatar Label');
  INSERT INTO game_points_records VALUES ('fake-a',12,${Date.now()});
 `)
 db.exec(`
  INSERT INTO users VALUES ('fake-a','0001','student',0,'six',6,81),('fake-b','0002','student',0,'six',6,70),
     ('fake-c','0003','student',0,'seven',7,100),('fixture-teacher','teacher','teacher',0,NULL,NULL,0);
  INSERT INTO students(student_no,class_id,name,name_en) VALUES ('0001','six','虚构姓名','Fiction A'),('0002','six','另一位','Fiction B'),('0003','seven','另一班','Fiction C');
  UPDATE students SET gender='\u7537' WHERE student_no='0001';
  ALTER TABLE users ADD COLUMN name_en TEXT;
  INSERT INTO ranking_config VALUES ('points','points','grade',1);
 `)
 let server
 try{
  const app=express()
  // Test transport adapter only; install rejects supplying one outside NODE_ENV=test.
  const cutover=installStudentCutover(app,db,{approved:true,passwordChangeApproved:true,origin:domain,fixtureTransport:req=>req.get('X-Fixture-Secure')==='yes'})
  const [{code}]=cutover.prepare(['0001'],{preview:false}).issued
  const v2=(await import('./routes/game-v2.js')).default
  const v3=(await import('./routes/game-v3.js')).default
  const authRoutes=(await import('./routes/auth.js')).default
  app.use('/api/auth',authRoutes)
  app.use('/api/v2',v2)
  app.use('/api/v3',v3)
  server=app.listen(0,'127.0.0.1');await once(server,'listening')
  const call=(path,{body,token,secure=true,origin=domain}={})=>fetch('http://127.0.0.1:'+server.address().port+path,{
   method:body===undefined?'GET':'POST',
   headers:{Origin:origin,...(secure?{'X-Fixture-Secure':'yes'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
   body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(4000)
  })
  const capabilityPath='/api/auth/student/capability'
  const capability=await call(capabilityPath)
  expect(capability.status).toBe(200)
  expect(capability.headers.get('Cache-Control')).toBe('private, no-store')
  expect(await capability.json()).toEqual({mode:'password-activation',passwordChange:true})
  for(const opts of [{secure:false},{origin:'https://other.invalid'}]){
   const rejected=await call(capabilityPath,opts)
   expect(rejected.status).toBe(403)
   expect(await rejected.json()).toEqual({code:'SECURE_CONNECTION_REQUIRED'})
  }
  const attempt={studentNo:'0001',proof:code}
  expect((await call('/api/auth/student/sign-in',{body:attempt,secure:false})).status).toBe(403)
  expect((await call('/api/auth/student/sign-in',{body:attempt,origin:'https://other.invalid'})).status).toBe(403)
  expect((await call('/api/v2/auth/student/login',{body:{studentNo:'0001',realName:'虚构姓名'}})).status).toBe(404)
  expect((await call('/api/v2/wallet',{token:'legacy-student'})).status).toBe(401)
  expect((await call('/api/v2/wallet',{token:'teacher-token'})).status).toBe(200)
  const step=await (await call('/api/auth/student/sign-in',{body:attempt})).json()
  expect(Object.keys(step).sort()).toEqual(['activation','code'])
  expect((await call('/api/v2/wallet',{token:step.activation})).status).toBe(401)
  const changed=await (await call('/api/auth/student/activate',{body:{activation:step.activation,password:'Fixture-forest-1209',nickname:'清荷_12'}})).json()
  expect(changed.code).toBe('SIGNED_IN')
  expect((await (await call('/api/v2/wallet',{token:changed.session})).json()).points).toBe(81)
  const profile=await call('/api/auth/me',{token:changed.session})
  expect(profile.status).toBe(200)
  expect(await profile.json()).toEqual({user:{id:'fake-a',role:'student',nickname:'清荷_12',grade:6,gamePoints:81}})

  const v2profile=await call('/api/v2/auth/me',{token:changed.session})
  expect(v2profile.status).toBe(200)
  expect(v2profile.headers.get('Cache-Control')).toBe('private, no-store')
  const expectedProfile=await call('/api/auth/me',{token:changed.session})
  expect(await v2profile.json()).toEqual(await expectedProfile.json())
  const teacherProfile=await call('/api/v2/auth/me',{token:'teacher-token'})
  expect(teacherProfile.status).toBe(200)
  expect((await teacherProfile.json()).user).toMatchObject({id:'fixture-teacher',role:'teacher',username:'teacher'})
  expect((await call('/api/v2/auth/me')).status).toBe(401)

  const trainerResponse=await call('/api/v2/trainer/me',{token:changed.session})
  expect(trainerResponse.status).toBe(200)
  expect(trainerResponse.headers.get('Cache-Control')).toBe('private, no-store')
  const {trainer}=await trainerResponse.json()
  const {user}=await (await call('/api/auth/me',{token:changed.session})).json()
  expect(trainer).toEqual({user_id:'fake-a',character_nickname:user.nickname,grade:6,class_name:'Fixture 6',
    title:'Fixture title',level:4,game_points:81,today_points:12,today_battles:0,fragment_total:0,
    gender:'male',lifetime_points:12})
  const staffTrainer=await (await call('/api/v2/trainer/me',{token:'teacher-token'})).json()
  expect(staffTrainer.trainer).toMatchObject({username:'teacher',avatar:'staff-avatar',title:'Staff title'})
  expect(staffTrainer.trainer).not.toHaveProperty('role')

  const beforeLegacy=db.prepare('SELECT total_changes()').pluck().get()
  for(const token of [undefined,changed.session]){
   for(const [path,body] of [['/api/v2/ranking/pvp',undefined],['/api/v2/battle/pvp/match',{}]]){
    const retired=await call(path,{token,body})
    expect(retired.status).toBe(410)
    expect(retired.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await retired.json()).toEqual({code:'LEGACY_PVP_RETIRED',error:'旧版排位入口已停用'})
   }
  }
  expect(db.prepare('SELECT total_changes()').pluck().get()).toBe(beforeLegacy)
  const legacyPoints=await call('/api/v2/ranking/points',{token:changed.session})
  expect(legacyPoints.status).toBe(200)
  expect((await legacyPoints.json()).rankings.map(x=>x.points)).toEqual([81,70])
  const legacyClasses=await call('/api/v2/ranking/class',{token:changed.session})
  expect(legacyClasses.status).toBe(200)
  expect((await legacyClasses.json()).rankings).toEqual([{total_points:151,rank:1,is_me:true}])

  const ranking=await (await call('/api/v3/rankings/points',{token:changed.session})).json()
  expect(ranking).toEqual({rankings:[{rank:1,value:81,isMe:true,nickname:'清荷_12'},{rank:2,value:70,isMe:false}]})
  expect((await call('/api/v3/rankings/points?grade=7',{token:changed.session})).status).toBe(403)
  expect((await call('/api/v2/wallet',{token:changed.session,secure:false})).status).toBe(401)
  const currentPassword='Fixture-forest-1209',newPassword='Fixture-ocean-3372',body={currentPassword,newPassword}
  const passwordPath='/api/auth/student/password'
  const sibling=(await (await call('/api/auth/student/sign-in',{body:{studentNo:'0001',proof:currentPassword}})).json()).session
  for(const opts of [{token:'teacher-token',status:401},{token:step.activation,status:401},{token:changed.session,secure:false,status:403},{token:changed.session,origin:'https://other.invalid',status:403}])
    expect((await call(passwordPath,{body,...opts})).status).toBe(opts.status)
  expect((await call(passwordPath,{token:changed.session,body:{...body,userId:'fake-b'}})).status).toBe(400)
  expect((await call(passwordPath,{token:changed.session,body:{...body,currentPassword:'Fixture-wrong-2000'}})).status).toBe(401)
  const rotation=await call(passwordPath,{token:changed.session,body})
  expect(rotation.status).toBe(204)
  expect(rotation.headers.get('Cache-Control')).toBe('private, no-store')
  expect((await call('/api/auth/me',{token:sibling})).status).toBe(401)
  expect((await call('/api/auth/student/sign-in',{body:{studentNo:'0001',proof:currentPassword}})).status).toBe(401)
  const fresh=(await (await call('/api/auth/student/sign-in',{body:{studentNo:'0001',proof:newPassword}})).json()).session
  expect(await (await call('/api/auth/me',{token:fresh})).json()).toEqual(await (await call('/api/v2/auth/me',{token:fresh})).json())
  expect((await call('/api/auth/me',{token:fresh})).status).toBe(200)
  expect((await call('/api/auth/student/logout',{token:changed.session,body:{}})).status).toBe(204)
  expect((await call('/api/v2/wallet',{token:changed.session})).status).toBe(401)
  expect(db.prepare("SELECT game_points FROM users WHERE id='fake-a'").pluck().get()).toBe(81)
 }finally{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  db.close()
 }
})

it('does not advertise a disabled cutover or trust forwarding headers by default',async()=>{
 const app=express(), db=new Database(':memory:')
 const path='/api/auth/student/capability'
 let server
 try{
  server=app.listen(0,'127.0.0.1');await once(server,'listening')
  const call=()=>fetch('http://127.0.0.1:'+server.address().port+path,{
   headers:{Origin:domain,'X-Forwarded-Proto':'https'},signal:AbortSignal.timeout(4000)
  })
  expect(()=>installStudentCutover(app,db,{origin:domain})).toThrow()
  expect((await call()).status).toBe(404)
  db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,role TEXT,is_guest INTEGER,class_id_ref TEXT,grade INT,game_points INT); CREATE TABLE students(student_no TEXT,class_id TEXT,name TEXT,name_en TEXT); CREATE TABLE classes(id TEXT PRIMARY KEY);')
  installStudentCutover(app,db,{approved:true,origin:domain})
  const insecure=await call()
  expect(insecure.status).toBe(403)
  expect(await insecure.json()).toEqual({code:'SECURE_CONNECTION_REQUIRED'})
 }finally{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  db.close()
 }
})
