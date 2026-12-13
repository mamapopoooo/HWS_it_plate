import assert from 'node:assert/strict'
import { test } from 'node:test'
import Database from 'better-sqlite3'
import { createHumanPvpQueue } from './six-human-queue.mjs'
import { createHumanAdmissionLookup } from './six-human-account-lookup.mjs'

test('trusted roster, season, ownership and approved stats are read again at the human match',()=>{
  const db=new Database(':memory:')
  try {
    db.exec(`
      CREATE TABLE users(id TEXT,username TEXT,role TEXT,is_guest INTEGER,is_active INTEGER,grade INTEGER,class_id_ref TEXT,game_points INTEGER);
      CREATE TABLE students(student_no TEXT,grade INTEGER,class_id TEXT);
      CREATE TABLE seasons(id TEXT,is_active INTEGER);
      CREATE TABLE pvp_rankings(user_id TEXT,season_id TEXT,points INTEGER,tier TEXT);
      CREATE TABLE pets_template(id TEXT,is_active INTEGER);
      CREATE TABLE player_pets(id TEXT,user_id TEXT,template_id TEXT,level INTEGER,awakening_level INTEGER);
      INSERT INTO seasons VALUES('first',1),('old',0);
      INSERT INTO pets_template VALUES('guard',1),('striker',1),('support',1);
    `)
    const ids=u=>['-1','-2','-3'].map(i=>u+i), request=u=>({teamPetIds:ids(u)})
    const add=(account,rank,lvl,role='student',guest=0,active=1)=>{
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?,7,?,?)').run(account,account+'-student',role,guest,active,'classA',500*lvl)
      db.prepare('INSERT INTO students VALUES (?,7,?)').run(account+'-student','classA')
      db.prepare('INSERT INTO pvp_rankings VALUES(?,?,?,?)').run(account,'first',rank,'silver')
      ids(account).forEach((id,i)=>db.prepare('INSERT INTO player_pets VALUES(?,?,?,?,?)')
        .run(id,account,['guard','striker','support'][i],lvl,lvl-1))
    }
    add('a',1120,8);add('b',1110,1);add('c',1100,1);add('teacher',1100,1,'teacher');add('guest',1100,1,'student',1)
    const profiles=new Map([
      ['guard',{approved:true,version:'v1',hp:37,speed:60,skills:['hit','ward']}],
      ['striker',{approved:true,version:'v1',hp:37,speed:59,skills:['hit']}],
      ['support',{approved:true,version:'v1',hp:37,speed:58,skills:['hit','heal']}],
    ])
    const policy={ruleVersion:'six-human-trial-v1',profiles}
    const lookup=createHumanAdmissionLookup(db,{policy}), q=createHumanPvpQueue(db,{lookup})
    const before=db.prepare('SELECT total_changes()').pluck().get()
    for(const user of ['teacher','guest','missing']) assert.equal(lookup(user,ids(user)),null)
    assert.equal(lookup('a',ids('b')),null)
    assert.equal(db.prepare('SELECT total_changes()').pluck().get(),before)
    assert.equal(q.join('a',request('a')).status,'waiting')
    db.prepare("UPDATE users SET class_id_ref='classB' WHERE id='a'").run()
    assert.equal(q.join('b',request('b')).status,'waiting')
    assert.equal(q.status('a').status,'idle')
    db.prepare("UPDATE users SET class_id_ref='classA' WHERE id='a'").run()
    profiles.get('support').approved=false
    assert.equal(q.join('c',request('c')).code,'ADMISSION_UNAVAILABLE')
    assert.equal(q.status('b').status,'waiting')
    profiles.get('support').approved=true
    const b=q.join('a',request('a'))
    assert.equal(b.status,'matched')
    const entry=q.loadAdmission(b.battleId)
    assert.equal(entry.player.account,'b'); assert.equal(entry.enemy.account,'a')
    const stats=person=>person.pets.map(({id,...fixed})=>fixed)
    assert.deepEqual(stats(entry.player),stats(entry.enemy))
    assert(!JSON.stringify(entry).includes('game_points'))
    assert(!JSON.stringify(entry).includes('awakening_level'))
    db.prepare("UPDATE pets_template SET is_active=0 WHERE id='guard'").run()
    assert.equal(lookup('c',ids('c')),null)
    db.prepare("UPDATE pets_template SET is_active=1 WHERE id='guard'").run()
    db.prepare("UPDATE seasons SET is_active=1 WHERE id='old'").run()
    assert.equal(lookup('c',ids('c')),null)
    assert.equal(q.loadAdmission(b.battleId).ruleVersion,'six-human-trial-v1')
  } finally {db.close()}
})
