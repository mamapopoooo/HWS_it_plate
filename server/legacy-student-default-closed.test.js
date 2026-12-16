// @vitest-environment node
import { once } from 'node:events'
import Database from 'better-sqlite3'
import express from 'express'
import { expect, it, vi } from 'vitest'
import { hashPassword } from './utils/password.js'

const fixture=vi.hoisted(()=>({db:null,sign:vi.fn(id=>'qa-'+id)}))
vi.mock('./db.js',()=>({get db(){return fixture.db}}))
vi.mock('./utils/token.js',()=>({
 verifyToken:value=>typeof value==='string'&&value.startsWith('qa-')?{userId:value.slice(3)}:null,
 generateToken:fixture.sign,
}))

it('retains staff and guest policy without issuing or accepting old student sessions',async()=>{
 const db=fixture.db=new Database(':memory:')
 db.exec(`
  CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,role TEXT,is_guest INTEGER,password_hash TEXT,last_login_at INTEGER,class_id_ref TEXT,grade INTEGER,game_points INTEGER);
  CREATE TABLE player_fragments(user_id TEXT,count INTEGER);
  CREATE TABLE economy_config(key TEXT,value_json TEXT);
 `)
 const hash=hashPassword('Fixture-staff-1209')
 for(const [id,role,isGuest] of [['teacher','teacher',0],['admin','admin',0],['student','student',0],['undefined-role',null,0],['guest','student',1]]){
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,0,NULL,6,17)').run(id,id,role,isGuest,hash)
 }
 const app=express()
 app.use(express.json())
 app.use('/api/auth',(await import('./routes/auth.js')).default)
 app.use('/api/v2',(await import('./routes/game-v2.js')).default)
 const {privateSchoolMiddleware}=await import('./middleware/auth.js')
 app.get('/qa-private',privateSchoolMiddleware,(_req,res)=>res.sendStatus(204))
 const server=app.listen(0,'127.0.0.1');await once(server,'listening')
 const call=(path,{body,token}={})=>fetch('http://127.0.0.1:'+server.address().port+path,{
  method:body===undefined?'GET':'POST',
  headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(3500),
 })
 const credentials=username=>({body:{username,password:'Fixture-staff-1209'}})
 try{
  expect((await call('/api/auth/student/capability')).status).toBe(404)
  expect((await call('/api/auth/student/sign-in',{body:{}})).status).toBe(404)
  const before=db.prepare('SELECT total_changes()').pluck().get()
  const usersBefore=db.prepare('SELECT * FROM users ORDER BY id').all()
  const register=await call('/api/auth/register',{body:{}})
  expect(register.status).toBe(404)
  expect(register.headers.get('Cache-Control')).toBe('private, no-store')
  expect(await register.json()).toEqual({code:'RETIRED_LOGIN'})
  expect(fixture.sign).not.toHaveBeenCalled()
  expect(db.prepare('SELECT * FROM users ORDER BY id').all()).toEqual(usersBefore)
  for(const path of ['/api/auth/student/login','/api/v2/auth/student/login']){
   const retired=await call(path,{body:{}})
   expect(retired.status).toBe(404)
   expect(retired.headers.get('Cache-Control')).toBe('private, no-store')
   expect(await retired.json()).toEqual({code:'RETIRED_LOGIN'})
  }
  for(const actor of ['student','undefined-role','guest','deleted']){
   expect((await call('/api/auth/login',credentials(actor))).status).toBe(401)
   expect((await call('/api/v2/wallet',{token:'qa-'+actor})).status).toBe(401)
  }
  expect(db.prepare('SELECT total_changes()').pluck().get()).toBe(before)
  for(const [path,actor] of [['/api/auth/login','teacher'],['/api/auth/login','admin'],['/api/auth/admin/login','admin'],['/api/v2/auth/admin/login','admin']]){
   const login=await call(path,credentials(actor))
   expect(login.status).toBe(200)
   const {token}=await login.json()
   expect((await call('/api/auth/me',{token})).status).toBe(200)
   expect((await (await call('/api/v2/wallet',{token})).json()).points).toBe(17)
  }
  expect((await call('/api/v2/wallet',{token:'guest'})).status).toBe(200)
  expect((await call('/qa-private',{token:'guest'})).status).toBe(401)
 }finally{
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve))
  db.close()
 }
})
