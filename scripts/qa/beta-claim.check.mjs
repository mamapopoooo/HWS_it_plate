import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planClaim} from '../../candidates/beta/beta-claim.mjs';
const owner={betaId:'beta_synthetic_0001',formalId:'formal_synthetic_0001'};
const snapshot={betaId:owner.betaId,petSpecies:['luwu','chiru','luwu'],skins:['ink'],nickname:'test',rank:999,coins:42,class:'G7',roster:['ignored'],level:20};
const catalog={petSpecies:new Set(['luwu','chiru']),skins:new Set(['ink'])};
const run = extras => planClaim({verifiedOwner:owner,snapshot,catalog,...extras});
test('allowlist, normalized deterministic digest',()=>{const p=run();assert.deepEqual(p.assets,{petSpecies:['chiru','luwu'],skins:['ink']});assert.deepEqual(p,run({snapshot:{...snapshot,petSpecies:['chiru','luwu'],coins:0,nickname:'different'}}));for(const field of ['rank','coins','class','roster','nickname','level'])assert.equal(JSON.stringify(p).includes('"'+field+'"'),false);});
test('same account replays, different account rejected, key stable across destinations',()=>{const p=run();const other={...owner,formalId:'formal_synthetic_0002'};assert.equal(run({verifiedOwner:other}).claimKey,p.claimKey);assert.equal(run({priorReceipt:p}).status,'already-claimed');assert.throws(()=>run({verifiedOwner:other,priorReceipt:p}),/CLAIM_ALREADY_BOUND/);});
test('nickname and cookie are not proof, mismatched or absent snapshot denied',()=>{assert.throws(()=>run({verifiedOwner:{nickname:'test',cookie:'beta_synthetic_0001'}}),/CLAIM_OWNER_REQUIRED/);assert.throws(()=>run({snapshot:{...snapshot,betaId:'beta_synthetic_0002'}}),/CLAIM_OWNER_REQUIRED/);assert.throws(()=>run({snapshot:null}),/CLAIM_OWNER_REQUIRED/);});
test('wrong or malformed collectibles fail closed',()=>{for(const petSpecies of [['unknown'],[{id:'luwu',level:12}],undefined])assert.throws(()=>run({snapshot:{...snapshot,petSpecies}}),/CLAIM_BAD/);});


import Database from 'better-sqlite3'
test('SQLite rollover: failed grant rolls back, retry commits once, and existing assets survive',()=>{
  const db=new Database(':memory:')
  try{
    db.exec('CREATE TABLE claims(claimKey TEXT PRIMARY KEY,formalId TEXT NOT NULL); CREATE TABLE assets(formalId TEXT NOT NULL,kind TEXT NOT NULL,asset TEXT NOT NULL,PRIMARY KEY(formalId,kind,asset))')
    const grant=db.prepare('INSERT OR IGNORE INTO assets VALUES (?,?,?)')
    grant.run(owner.formalId,'skins','existing')
    const key=run().claimKey
    const read=db.prepare('SELECT * FROM claims WHERE claimKey=?')
    const transact=db.transaction((verifiedOwner,fail=false)=>{
      const plan=planClaim({verifiedOwner,snapshot,catalog,priorReceipt:read.get(key)??null})
      if(plan.status==='already-claimed')return plan.status
      db.prepare('INSERT INTO claims VALUES (?,?)').run(plan.claimKey,plan.formalId)
      for(const [kind,items] of Object.entries(plan.assets))for(const asset of items)grant.run(plan.formalId,kind,asset)
      if(fail)throw new Error('fixture abort')
      return plan.status
    })
    assert.throws(()=>transact.immediate(owner,true),/fixture abort/)
    assert.equal(read.get(key),undefined)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM assets').get().n,1)
    assert.equal(transact.immediate(owner),'planned')
    assert.equal(transact.immediate(owner),'already-claimed')
    assert.throws(()=>transact.immediate({...owner,formalId:'formal_synthetic_0002'}),/CLAIM_ALREADY_BOUND/)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM claims').get().n,1)
    assert.deepEqual(db.prepare('SELECT asset FROM assets ORDER BY asset').pluck().all(),['chiru','existing','ink','luwu'])
  }finally{db.close()}
})
