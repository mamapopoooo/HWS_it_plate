const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const payload=fs.readFileSync(path.join(__dirname,'payload-path.txt'),'utf8').trim();assert(path.basename(payload).startsWith('mojing-six-spirits-'));
const run=()=>cp.spawnSync(process.execPath,[path.join(__dirname,'verify-package.cjs'),payload],{encoding:'utf8'});assert.equal(run().status,0);
const extra=path.join(payload,'unexpected.txt');assert(!fs.existsSync(extra));try{fs.writeFileSync(extra,'unexpected');assert.notEqual(run().status,0)}finally{fs.unlinkSync(extra)}
const image=path.join(payload,'gacha/cards/yinyu-subject.webp'),original=fs.readFileSync(image);try{fs.writeFileSync(image,Buffer.from('wrong'));assert.notEqual(run().status,0)}finally{fs.writeFileSync(image,original)}assert.equal(run().status,0);console.log('PASS reject extra file / reject altered asset / restore valid package');
