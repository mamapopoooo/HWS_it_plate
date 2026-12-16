// @vitest-environment node
import { once } from 'node:events'
import Database from 'better-sqlite3'
import express from 'express'
import { it, expect } from 'vitest'
import { installStudentCutover } from '../candidates/student-login/install-cutover.mjs'

it('creates missing profiles only on verified activation, preserving existing assets and rolling back failures', async () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys=ON')
  db.exec(`
    CREATE TABLE classes(id TEXT PRIMARY KEY);
    CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT UNIQUE, role TEXT, is_guest INTEGER,
      class_id_ref TEXT REFERENCES classes(id), game_points INTEGER);
    CREATE TABLE students(student_no TEXT, class_id TEXT REFERENCES classes(id), name TEXT, name_en TEXT, gender TEXT);
    CREATE TABLE trainers(user_id TEXT PRIMARY KEY REFERENCES users(id), level INTEGER DEFAULT 1,
      exp INTEGER DEFAULT 0, title TEXT DEFAULT 'Default trainer');
    CREATE TABLE characters(id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      gender TEXT DEFAULT 'male', nickname TEXT DEFAULT '', title TEXT DEFAULT '', current_skin_id TEXT DEFAULT '',
      created_at INTEGER, updated_at INTEGER);
    CREATE TABLE player_character_skins(user_id TEXT REFERENCES users(id), skin_id TEXT, PRIMARY KEY(user_id,skin_id));
    INSERT INTO classes VALUES ('fixture-class');
    INSERT INTO users VALUES ('fixture-a','0101','student',0,'fixture-class',17),
      ('fixture-b','0102','student',0,'fixture-class',41),('fixture-c','0103','student',0,'fixture-class',13);
    INSERT INTO students VALUES ('0101','fixture-class','Fiction A','','female'),
      ('0102','fixture-class','Fiction B','','male'),('0103','fixture-class','Fiction C','','male');
    INSERT INTO trainers VALUES ('fixture-b',19,83,'Original title'),('fixture-c',8,10,'Partial profile');
    INSERT INTO characters VALUES ('original-id','fixture-b','female','Original look','Original title','owned-skin',11,13);
    INSERT INTO player_character_skins VALUES ('fixture-a','owned-skin'),('fixture-b','owned-skin');
    CREATE TRIGGER fixture_abort BEFORE INSERT ON characters WHEN NEW.user_id='fixture-a'
      BEGIN SELECT RAISE(ABORT,'fixture character store unavailable'); END;
  `)
  const snapshot = (table, id) => db.prepare('SELECT * FROM '+table+' WHERE user_id=?').get(id)
  const app = express()
  const origin = 'https://fixture.school.invalid'
  const cutover = installStudentCutover(app,db,{approved:true,origin,fixtureTransport:()=>true})
  app.use((_err,_req,res,_next) => res.sendStatus(503))
  const server = app.listen(0,'127.0.0.1')
  try {
    await once(server,'listening')
    const request = (path, body) => fetch('http://127.0.0.1:'+server.address().port+'/api/auth/student/'+path,{
      method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body),
    })
    expect(cutover.prepare(['9999'],{preview:false}).counts.ready).toBe(0)
    const {issued} = cutover.prepare(['0101','0102','0103'],{preview:false})
    const [a,b,c] = issued
    const ticket = async ({studentNo,code}) => (await (await request('sign-in',{studentNo,proof:code})).json()).activation
    const password = 'Fixture-forest-1209'
    const activate = (activation,nickname) => request('activate',{activation,password,nickname})
    const firstTicket = await ticket(a)
    expect(snapshot('trainers','fixture-a')).toBeUndefined()
    expect(snapshot('characters','fixture-a')).toBeUndefined()
    expect((await activate(firstTicket,'Lantern_A')).status).toBe(503)
    expect(snapshot('trainers','fixture-a')).toBeUndefined()
    expect(snapshot('characters','fixture-a')).toBeUndefined()
    const failed=snapshot('student_login_credentials','fixture-a')
    expect(failed).toMatchObject({password_verifier:null,nickname:null})
    expect(failed.ticket_hash).toBeTruthy()
    expect(db.prepare('SELECT COUNT(*) FROM student_login_sessions').pluck().get()).toBe(0)

    db.exec('DROP TRIGGER fixture_abort')
    expect((await (await activate(firstTicket,'Lantern_A')).json()).code).toBe('SIGNED_IN')
    expect(snapshot('trainers','fixture-a')).toMatchObject({level:1,exp:0})
    expect(snapshot('characters','fixture-a')).toMatchObject({gender:'female',nickname:'',current_skin_id:''})
    const newProfile=snapshot('characters','fixture-a')
    expect((await activate(firstTicket,'Lantern_A')).status).toBe(401)
    expect((await (await request('sign-in',{studentNo:a.studentNo,proof:password})).json()).code).toBe('SIGNED_IN')
    expect(snapshot('characters','fixture-a')).toEqual(newProfile)

    const priorTrainer=snapshot('trainers','fixture-b'),priorCharacter=snapshot('characters','fixture-b')
    expect((await activate(await ticket(b),'Lantern_B')).status).toBe(200)
    expect(snapshot('trainers','fixture-b')).toEqual(priorTrainer)
    expect(snapshot('characters','fixture-b')).toEqual(priorCharacter)

    expect((await activate(await ticket(c),'Lantern_C')).status).toBe(200)
    expect(snapshot('trainers','fixture-c')).toMatchObject({level:8,exp:10,title:'Partial profile'})
    expect(snapshot('characters','fixture-c')).toMatchObject({gender:'male',nickname:'',current_skin_id:''})
    expect(db.prepare('SELECT game_points FROM users ORDER BY id').pluck().all()).toEqual([17,41,13])
    expect(db.prepare('SELECT COUNT(*) FROM classes').pluck().get()).toBe(1)
    expect(db.prepare('SELECT COUNT(*) FROM player_character_skins').pluck().get()).toBe(2)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    db.close()
  }
})
