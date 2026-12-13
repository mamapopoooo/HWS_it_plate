import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const launcher=fileURLToPath(new URL('./study-coins-demo.mjs',import.meta.url)), flags=[];
if(!launcher)throw Error('Usage: node run-study-quiz-edge-qa.mjs <loopback-fixture-runner> [...runner flags]');
const launcherPath=resolve(launcher), browserTest=fileURLToPath(new URL('./study-quiz-edge-qa.mjs',import.meta.url));
const foreground={windowsHide:true};
const waitExit=p=>new Promise((resolve,reject)=>{p.once('error',reject);p.once('exit',(code,signal)=>resolve({code,signal}));});
const loopback=/(http:\/\/127\.0\.0\.1:\d{2,5}(?:\/[^\s"'<>]*)?)/;
for(const viewport of ['desktop','narrow']){
 const instance=spawn(process.execPath,[launcherPath,...flags],{...foreground,cwd:dirname(launcherPath),stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';
 instance.stdout.setEncoding('utf8');instance.stderr.setEncoding('utf8');instance.stderr.on('data',x=>{stderr+=x;});
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Loopback fixture launcher did not announce HTTP port in 12 seconds: '+stdout+' '+stderr)),12000);
  instance.once('error',e=>{clearTimeout(timer);reject(e);});
  instance.once('exit',code=>{clearTimeout(timer);reject(Error('Loopback launcher exited '+code+': '+stderr));});
  instance.stdout.on('data',x=>{stdout+=x;const m=stdout.match(loopback);if(m){clearTimeout(timer);resolve(m[1]);}});
 }).catch(e=>{instance.kill();throw e;});
 try{
  const run=spawn(process.execPath,[browserTest,url,viewport],{...foreground,stdio:'inherit'});
  const code=await waitExit(run);
  assert.equal(code.code,0,viewport+' contract failed');
 }finally{
  if(instance.exitCode===null&&instance.signalCode===null){const out=waitExit(instance);instance.kill();await out;}
 }
}
