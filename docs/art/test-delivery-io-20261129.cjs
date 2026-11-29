const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {hash,preflight,publish}=require('./delivery-io-20261129.cjs');
function fixture(fn){const root=fs.mkdtempSync(path.join(os.tmpdir(),'mojing-io-test-'));try{const stage=path.join(root,'stage');fs.mkdirSync(stage);for(const f of ['a','b']){fs.writeFileSync(path.join(root,f),'old-'+f);fs.writeFileSync(path.join(stage,f),'new-'+f)}fn(root,stage)}finally{if(path.dirname(root)!==os.tmpdir()||!path.basename(root).startsWith('mojing-io-test-'))throw Error('异常测试目录');fs.rmSync(root,{recursive:true,force:true})}}
test('末项源图缺失时不写任何已有目标',()=>fixture(root=>{const before=hash(path.join(root,'a'));assert.throws(()=>preflight(root,[{path:'a',sha256:before},{path:'missing',sha256:'x'}],[],{replace:true}),/源文件缺失/);assert.equal(hash(path.join(root,'a')),before)}));
test('覆盖参数不能绕过他人目标的哈希保护',()=>fixture(root=>{assert.throws(()=>preflight(root,[],[{path:'a',sha256:'not-owned'}],{replace:true}),/其他批次修改/);assert.equal(fs.readFileSync(path.join(root,'a'),'utf8'),'old-a')}));
test('verify-only全批比较，不写正式文件',()=>fixture((root,stage)=>{for(const f of ['a','b'])fs.copyFileSync(path.join(root,f),path.join(stage,f));const outputs=['a','b'].map(f=>({path:f,sha256:hash(path.join(root,f))}));publish(root,stage,outputs,{verify:true});assert.equal(fs.readFileSync(path.join(root,'b'),'utf8'),'old-b');fs.writeFileSync(path.join(stage,'b'),'bad');assert.throws(()=>publish(root,stage,outputs,{verify:true}),/隔离复跑结果/);assert.equal(fs.readFileSync(path.join(root,'a'),'utf8'),'old-a')}));
test('后项暂存文件异常时正式文件完全不动',()=>fixture((root,stage)=>{const outputs=['a','b'].map(f=>({path:f,sha256:hash(path.join(root,f))}));fs.copyFileSync(path.join(root,'a'),path.join(stage,'a'));assert.throws(()=>publish(root,stage,outputs),/隔离复跑结果/);assert.equal(fs.readFileSync(path.join(root,'a'),'utf8'),'old-a')}));
test('I/O中断时回滚本批已经开始的写入',()=>fixture((root,stage)=>{for(const f of ['a','b'])fs.copyFileSync(path.join(root,f),path.join(stage,f));const outputs=['a','b'].map(f=>({path:f,sha256:hash(path.join(root,f))}));const original=fs.copyFileSync;let n=0;fs.copyFileSync=(src,dst)=>{if(++n===2)throw Error('模拟写入失败');return original(src,dst)};try{assert.throws(()=>publish(root,stage,outputs),/模拟写入失败/)}finally{fs.copyFileSync=original}assert.equal(fs.readFileSync(path.join(root,'a'),'utf8'),'old-a');assert.equal(fs.readFileSync(path.join(root,'b'),'utf8'),'old-b')}));
test('单项恢复失败后继续恢复其他文件并保留原错误',()=>fixture((root,stage)=>{
 fs.unlinkSync(path.join(root,'a'));fs.copyFileSync(path.join(root,'b'),path.join(stage,'b'));
 const outputs=['a','b'].map(f=>({path:f,sha256:hash(path.join(stage,f))}));
 const originalCopy=fs.copyFileSync,originalWrite=fs.writeFileSync;let copies=0,caught;
 fs.copyFileSync=(src,dst)=>{if(++copies===2)throw Error('原始复制权限错误');return originalCopy(src,dst)};
 fs.writeFileSync=(file,...args)=>{if(file===path.join(root,'b'))throw Error('恢复B权限错误');return originalWrite(file,...args)};
 try{publish(root,stage,outputs)}catch(error){caught=error}finally{fs.copyFileSync=originalCopy;fs.writeFileSync=originalWrite}
 assert(caught instanceof AggregateError);assert.match(caught.message,/恢复B权限错误/);assert.match(caught.cause.message,/原始复制权限错误/);assert.equal(caught.errors.length,2);
 assert.equal(fs.existsSync(path.join(root,'a')),false);assert.equal(fs.readFileSync(path.join(root,'b'),'utf8'),'old-b');
}));
