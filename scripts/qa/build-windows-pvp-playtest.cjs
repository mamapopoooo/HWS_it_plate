const fs=require('fs'),p=require('path'),{createHash}=require('crypto'),{execFileSync}=require('child_process');
const cli=process.argv.slice(2), sha=b=>createHash('sha256').update(b).digest('hex');
const checkCommit=v=>{if(!/^[a-f0-9]{40}$/.test(v??''))throw Error('Expected full reviewed commit')};
function verify(dir,expected){
 checkCommit(expected);
 const raw=fs.readFileSync(p.join(dir,'manifest.json')),m=JSON.parse(raw);
 if(m.commit!==expected||!Array.isArray(m.files))throw Error('Invalid manifest or commit');
 const found=new Set();
 function scan(base,prefix=''){
  for(const name of fs.readdirSync(base)){
   const file=p.join(base,name),rel=prefix+name,stat=fs.lstatSync(file);
   if(stat.isSymbolicLink()||(!stat.isFile()&&!stat.isDirectory()))throw Error('Unexpected file type');
   if(stat.isDirectory())scan(file,rel+'/');else if(rel!=='manifest.json')found.add(rel);
  }
 }
 scan(dir);
 for(const row of m.files){
  if(!found.delete(row.path))throw Error('Unexpected or duplicate manifest path');
  const bytes=fs.readFileSync(p.join(dir,row.path));
  if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw Error('Hash or byte count mismatch: '+row.path);
 }
 if(found.size)throw Error('Unlisted package files');
 console.log('Verified '+m.files.length+' files; manifest SHA256 '+sha(raw));
}
if(cli[0]==='--verify'){
 if(cli.length!==3)throw Error('Usage: node build-windows-pvp-playtest.cjs --verify <output> <commit>');
 verify(p.resolve(cli[1]),cli[2]);process.exit(0)
}
if(process.platform!=='win32'||Number(process.versions.node.split('.')[0])!==22)throw Error('Windows Node 22 required');
if(cli.length!==6)throw Error('Usage: node build-windows-pvp-playtest.cjs <source> <commit> <output> <reviewed-node_modules> <playwright-core-directory> <playwright-version>');
const [source,exact,target,dependencySource,playwrightSource,expectedPlaywright]=cli;
checkCommit(exact);
const root=fs.realpathSync(source), cache=fs.realpathSync(dependencySource), pw=fs.realpathSync(playwrightSource);
const requested=p.resolve(target),parent=fs.realpathSync(p.dirname(requested)),destination=p.join(parent,p.basename(requested));
if(fs.existsSync(destination)||destination.toLowerCase().startsWith(root.toLowerCase()+p.sep)||destination.toLowerCase()===root.toLowerCase())throw Error('Choose a new output outside source');
let dest;
const git=(...a)=>execFileSync('git',a,{cwd:root,encoding:'utf8'}).trim();
if(git('rev-parse','HEAD')!==exact||git('status','--porcelain'))throw Error('source must be exact and clean, output must be new');
dest=fs.mkdtempSync(p.join(parent,'.mojing-pvp-build-'));
const entries=[],tracked=new Set(git('ls-files').split(/\r?\n/)), seen=new Set();
function copy(full,rel,kind){
 const st=fs.lstatSync(full);if(st.isSymbolicLink())throw Error('link '+rel);
 if(st.isDirectory()){for(const x of fs.readdirSync(full))copy(p.join(full,x),p.join(rel,x),kind);return}
 if(!st.isFile())throw Error('not file');
 const to=p.join(dest,rel);fs.mkdirSync(p.dirname(to),{recursive:true});fs.copyFileSync(full,to,fs.constants.COPYFILE_EXCL);
 entries.push({rel,kind});
}
function repo(r){if(!tracked.has(r))throw Error('not tracked '+r);copy(p.join(root,r),r,'repository')}
function trace(r){
 if(seen.has(r))return; if(!modulePaths.has(r))throw Error('Unreviewed module: '+r); seen.add(r);repo(r);
 for(const m of fs.readFileSync(p.join(root,r),'utf8').matchAll(/^import[\s\S]*?from\s+['"]([^'"]+)['"]/gm)){
  const x=m[1];if(x.startsWith('.'))trace(p.posix.normalize(p.posix.join(p.posix.dirname(r),x)));
  else if(!x.startsWith('node:')&&x!=='better-sqlite3')throw Error('unexpected dependency '+x);
 }
}
const modulePaths=new Set([
 ...['start-six-human-demo','verify-six-human-pvp-arena','six-human-pvp','six-replay-fixture','six-dev-ties','six-human-match-host','six-human-queue','six-human-pvp-map','six-human-ranked-mirror','six-human-ranked-room','six-dev-ai','six-human-ranked-fallback','six-friendly-invites','six-human-pvp-arena'].map(f=>'scripts/qa/'+f+'.mjs'),
 'shared/six/round.mjs','shared/six/round-offline-source.mjs','server/utils/rankedAiMatch.js',
])
for(const target of ['scripts/qa/start-six-human-demo.mjs','scripts/qa/verify-six-human-pvp-arena.mjs'])trace(target);
if(seen.size!==modulePaths.size||[...seen].some(f=>!modulePaths.has(f)))throw Error('Code closure changed; review the allowlist');
for(const r of ['docs/mojing-human-pvp-playtest.md','docs/previews/mojing-six-tactics-v8.html',
 ...['mojing-battle-picker.css','mojing-battle-picker.js','six-human-arena-bridge.js','six-human-pvp-action-cards.js','six-human-pvp.html','six-friendly-lobby.html'].map(x=>'scripts/qa/'+x),
 ...['kunlun-gate','zhange-battle','tower-battle','kunlun-seal-wind-pass','guanshan-mid-cloister'].map(x=>'scripts/qa/pve-art/'+x+'.webp')])repo(r);
const locked=JSON.parse(fs.readFileSync(p.join(root,'package-lock.json'),'utf8')).packages,deps={};
for(const [n,files] of Object.entries({
 'better-sqlite3':['package.json','LICENSE','lib','build/Release/better_sqlite3.node'],
 bindings:['package.json','LICENSE.md','bindings.js'],
 'file-uri-to-path':['package.json','LICENSE','index.js'],
 'playwright-core':['package.json','LICENSE','NOTICE','ThirdPartyNotices.txt','browsers.json','index.js','index.mjs','lib'],
})){
 const from=n==='playwright-core'?pw:p.join(cache,n),v=JSON.parse(fs.readFileSync(p.join(from,'package.json'),'utf8')).version;
 if(n==='playwright-core'?v!==expectedPlaywright:v!==locked['node_modules/'+n]?.version)throw Error('unlocked '+n);
 deps[n]=v;for(const f of files)copy(p.join(from,f),p.join('node_modules',n,f),'dependency');
}
function out(rel,data){fs.writeFileSync(p.join(dest,rel),data,{flag:'wx'});entries.push({rel,kind:'launcher/docs'})}
out('package.json','{"private":true,"type":"module"}\n');
out('Launch-PvP.cmd',['@echo off','setlocal','cd /d "%~dp0"','if /i "%~1"=="--check-headless" goto check',
 'powershell.exe -NoProfile -File "%~dp0Launch-PvP.ps1"','set "LAUNCH_EXIT=%errorlevel%"','if not "%LAUNCH_EXIT%"=="0" pause','exit /b %LAUNCH_EXIT%',
 ':check','powershell.exe -NoProfile -File "%~dp0Launch-PvP.ps1" -Check','exit /b %errorlevel%',''].join('\r\n'));
out('Launch-PvP.ps1','\ufeff'+`param([switch]$Check)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$node=$env:MOJING_NODE_EXE
if(!$node){$node=(Get-Command node.exe -ErrorAction Stop).Source}
if((& $node -p "process.platform+'-'+process.arch+'-'+process.versions.modules") -ne 'WIN_NODE_ABI') { throw 'This package requires matching Windows Node 22 ABI.' }
Remove-Item Env:MOJING_PLAYWRIGHT_ROOT -ErrorAction SilentlyContinue
$env:NODE_ENV='development'
$env:PET_GARDEN_DB=':memory:'
$mode=if($Check){'--check-headless'}else{'--open-edge'}
& $node 'scripts/qa/start-six-human-demo.mjs' $mode 'human'
exit $LASTEXITCODE
`.replace('WIN_NODE_ABI',[process.platform,process.arch,process.versions.modules].join('-')));
out('试玩说明.txt',`墨境｜Windows 双窗对战试玩
双击 Launch-PvP.cmd。两个虚构账号各在一个窗口操作。两窗都点「开始真人匹配」，各给三只灵宠选招，同一回合每边确认一次。
这是本机合成真人排位试玩，不是友谊邀请，不计 Rank、不发奖励。不需要登录或安装 npm 依赖。
原进程还运行时，刷新可续同一局。关闭任一窗口或按 Ctrl+C 会结束整个本机测试；不联网匹配、不保留排行。
需要本机 Edge 和匹配的 Windows Node 22。自检：Launch-PvP.cmd --check-headless（不弹窗）。
来源：${exact}
`);
const manifest={commit:exact,scope:'Windows loopback synthetic PvP human mode, no Rank or rewards',node:{version:process.version,arch:process.arch,abi:process.versions.modules},dependencies:deps,files:entries.map(({rel,kind})=>{const bytes=fs.readFileSync(p.join(dest,rel));return {path:rel.replace(/\\/g,'/'),kind,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}}).sort((a,b)=>a.path.localeCompare(b.path))};
fs.writeFileSync(p.join(dest,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
execFileSync(process.execPath,['-e',"const Db=require('better-sqlite3'); const db=new Db(':memory:'); db.close(); require('playwright-core')"],{cwd:dest,windowsHide:true,timeout:10000});
verify(dest,exact);
if(fs.existsSync(destination))throw Error('Output already exists; refusing replacement');
fs.renameSync(dest,destination);
console.log('Created '+destination);
