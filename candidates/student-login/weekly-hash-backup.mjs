import assert from 'node:assert/strict';
import { randomBytes, createCipheriv, createDecipheriv, publicEncrypt, privateDecrypt, generateKeyPairSync, constants, scryptSync } from 'node:crypto';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const context = Buffer.from('mojing-student-credential-backup-v1');
const keys = (row, expected) => row && Object.keys(row).sort().join(',') === expected;
function verifyRows(rows) {
  assert(Array.isArray(rows) && rows.length <= 5000, 'Invalid snapshot size');
  const ids = new Set();
  for (const row of rows) {
    assert(keys(row, 'credentialHash,userId') && typeof row.userId==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(row.userId), 'Invalid row');
    assert(typeof row.credentialHash==='string' && /^scrypt1\$[a-f0-9]{64}\$[a-f0-9]{128}$/.test(row.credentialHash), 'Expected salted credential hash');
    assert(!ids.has(row.userId),'Duplicate ID'); ids.add(row.userId);
  }
}
const rsa = key => ({key, padding:constants.RSA_PKCS1_OAEP_PADDING, oaepHash:'sha256', oaepLabel:context});
const b64 = x => Buffer.from(x).toString('base64');
export function seal(rows, publicKey, createdAt=new Date().toISOString()) {
  verifyRows(rows); assert.equal(new Date(createdAt).toISOString(),createdAt);
  const key=randomBytes(32), nonce=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(context);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify({createdAt,rows}),'utf8'),cipher.final()]);
  return JSON.stringify({v:1,k:b64(publicEncrypt(rsa(publicKey),key)),n:b64(nonce),t:b64(cipher.getAuthTag()),c:b64(ciphertext)});
}
export function restore(raw,privateKey) {
  assert(typeof raw==='string' && raw.length<=16_000_000);
  const input=JSON.parse(raw);
  assert(keys(input,'c,k,n,t,v') && input.v===1);
  for(const k of ['c','k','n','t']) assert(typeof input[k]==='string' && /^[a-zA-Z0-9+/]+={0,2}$/.test(input[k]));
  const nonce=Buffer.from(input.n,'base64'),tag=Buffer.from(input.t,'base64');
  assert.equal(nonce.length,12);assert.equal(tag.length,16);
  const decoder=createDecipheriv('aes-256-gcm',privateDecrypt(rsa(privateKey),Buffer.from(input.k,'base64')),nonce);
  decoder.setAAD(context);decoder.setAuthTag(tag);
  const snapshot=JSON.parse(Buffer.concat([decoder.update(Buffer.from(input.c,'base64')),decoder.final()]).toString('utf8'));
  assert(keys(snapshot,'createdAt,rows'));assert.equal(new Date(snapshot.createdAt).toISOString(),snapshot.createdAt);verifyRows(snapshot.rows);
  return snapshot;
}
if(process.argv.includes('--self-test')) {
  const kp=generateKeyPairSync('rsa',{modulusLength:3072});
  const wrong=generateKeyPairSync('rsa',{modulusLength:3072});
  const options={N:32768,r:8,p:1,maxmem:64*1024*1024}; const salt=randomBytes(32), password='fixture random only';
  const rows=[{userId:'synthetic-001',credentialHash:'scrypt1$'+salt.toString('hex')+'$'+scryptSync(password,salt,64,options).toString('hex')}];
  const staging=await mkdtemp(join(tmpdir(),'mojing-hash-proof-'));
  const path=join(staging,'weekly.mjenc'), local=join(staging,'local.mjenc');
  await writeFile(path,seal(rows,kp.publicKey),{flag:'wx'});
  const encrypted=await readFile(path,'utf8');
  for (const clear of [password,rows[0].credentialHash,rows[0].userId]) assert(!encrypted.includes(clear));
  await writeFile(local,encrypted,{flag:'wx'});
  await assert.rejects(writeFile(local,encrypted,{flag:'wx'}),{code:'EEXIST'});
  const restored=restore(await readFile(local,'utf8'),kp.privateKey);
  assert.deepEqual(restored.rows,rows);
  const actual=restored.rows[0].credentialHash.split('$');
  assert.equal(scryptSync(password,Buffer.from(actual[1],'hex'),64,options).toString('hex'),actual[2]);
  const broken=JSON.parse(encrypted); broken.c=(broken.c[0]==='A'?'B':'A')+broken.c.slice(1);
  assert.throws(()=>restore(JSON.stringify(broken),kp.privateKey)); assert.throws(()=>restore(encrypted,wrong.privateKey));
  assert.throws(()=>seal([{...rows[0],password}],kp.publicKey));assert.throws(()=>seal([...rows,...rows],kp.publicKey));
  console.log('PASS 1 synthetic row: ciphertext transfer, independent restore, digest verify, tamper/wrong-key denial, plaintext/duplicate rejection and no overwrite.');
}
