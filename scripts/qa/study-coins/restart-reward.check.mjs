import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,existsSync,statSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
if(process.platform!=='win32')throw Error('Dedicated Windows synthetic SQLite test');
const dir=mkdtempSync(join(tmpdir(),'mojing-synthetic-version-restart-'));
const file=join(dir,'synthetic-restart.sqlite'),nonce=randomUUID();
writeFileSync(join(dir,'.fixture-nonce'),nonce,{flag:'wx'});
const worker=fileURLToPath(new URL('./restart-reward-worker.mjs',import.meta.url));
const env={SystemRoot:process.env.SystemRoot,windir:process.env.windir,TEMP:tmpdir(),TMP:tmpdir(),NODE_ENV:'development',MOJING_STUDY_DEMO:'1',MOJING_STUDY_VERSION_DEMO:'1',
 MOJING_SYNTHETIC_DB_RESTART:'1',MOJING_SYNTHETIC_FIXTURE_NONCE:nonce};
function child(phase,extras={}){
 return spawnSync(process.execPath,[worker,phase,file],{env:{...env,...extras},windowsHide:true,timeout:10000,encoding:'utf8'});
}
for(const off of [{MOJING_SYNTHETIC_DB_RESTART:'0'},{NODE_ENV:'production'},{MOJING_STUDY_VERSION_DEMO:'0'}]){
 const r=child('seed',off);assert.equal(r.status,1);assert.match(r.stderr,/fixture is disabled/);assert(!existsSync(file));
}
const tampered=child('seed',{MOJING_SYNTHETIC_FIXTURE_NONCE:randomUUID()});assert.equal(tampered.status,1);assert.match(tampered.stderr,/marker mismatch/);assert(!existsSync(file));
const one=child('seed');assert.equal(one.status,0,one.stderr);assert(statSync(file).size>0);
const two=child('resume');assert.equal(two.status,0,two.stderr);
const three=child('audit');assert.equal(three.status,0,three.stderr);
const a=JSON.parse(one.stdout),b=JSON.parse(two.stdout),c=JSON.parse(three.stdout);
assert.equal(new Set([a.pid,b.pid,c.pid]).size,3);assert.equal(b.priorPid,a.pid);assert.equal(c.priorPid,b.pid);
assert.equal(b.restoredDay,a.day);assert.equal(c.restoredDay,a.day);
assert.deepEqual({old:b.old,new:b.new,oneDailyRow:b.ledger,late:c.oldLateCoins,newDay:c.newDayCoins},{old:'v1',new:'v2',oneDailyRow:1,late:0,newDay:10});
console.log(JSON.stringify({ok:true,first:a,second:b,third:c,fixtureOnly:true,db:file}));
