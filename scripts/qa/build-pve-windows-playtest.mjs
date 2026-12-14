import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { copyFileSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname,join } from 'node:path'
import { fileURLToPath } from 'node:url'

assert.equal(process.platform,'win32','Windows packaging only')
assert(process.argv.length===2||(process.argv.length===3&&process.argv[2]==='--check'))
const root=fileURLToPath(new URL('../../',import.meta.url))
const qa='scripts/qa/'
const files=[
 ...['pve-story-slice.mjs','pve-story-slice.html','pve-story-save.mjs','pve-story-enemy.mjs',
  'pve-story-chapter-zhange.mjs','pve-story-tower.mjs','pve-packaged-launcher.mjs','mojing-battle-picker.js','mojing-battle-picker.css'].map(f=>qa+f),
 ...['kunlun-gate','kunlun-seal-wind-pass','tower-battle','guanshan-mid-cloister','zhange-battle','pet-chiru-form1','zhujiajiao-huitangzong','stonefoe','windfoe','bossfoe'].map(f=>qa+'pve-art/'+f+'.webp'),
 'shared/six/round.mjs','public/pets/zheng/form1.webp','public/pets/luwu/form1.webp','docs/mojing-pve-story-slice.md',
]
function git(args){
 const t=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:15000})
 assert.equal(t.status,0,t.error?.message??t.stderr);return t.stdout.trim()
}
const commit=git(['rev-parse','HEAD'])
assert.equal(git(['status','--porcelain']),'','Build only from a clean candidate')
assert.equal(git(['ls-files','--',...files]).split(/\r?\n/).length,files.length)
const output=mkdtempSync(join(tmpdir(),'mojing-pve-win-playtest-'))
const launcher=['@echo off','setlocal','cd /d "%~dp0"','if not defined MOJING_NODE_EXE set "MOJING_NODE_EXE=node.exe"',
 '"%MOJING_NODE_EXE%" "scripts\\qa\\pve-packaged-launcher.mjs" %*','set "MOJING_EXIT=%errorlevel%"','if "%MOJING_EXIT%"=="0" exit /b 0',
 'if /i "%~1"=="--check" exit /b %MOJING_EXIT%','echo.','echo Could not start MoJing. See the error above.',
 'echo Windows Node 22.13 or newer is required. Extract the ZIP before starting.','pause','exit /b %MOJING_EXIT%',''].join('\r\n')
try{
 for(const file of files){
  const source=join(root,file), destination=join(output,file), stat=lstatSync(source)
  assert(stat.isFile()&&!stat.isSymbolicLink(),file)
  mkdirSync(dirname(destination),{recursive:true})
  copyFileSync(source,destination)
 }
 writeFileSync(join(output,'Launch-PvE.cmd'),launcher)
 const manifest={commit,scope:'Windows localhost PvE playtest; synthetic only',files:[...files,'Launch-PvE.cmd'].sort().map(path=>{
  const data=readFileSync(join(output,path))
  return {path,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}
 })}
 writeFileSync(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
 if(process.argv[2]==='--check'){
  const keys=['PATH','Path','SYSTEMROOT','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA']
  const env=Object.fromEntries(keys.filter(key=>process.env[key]).map(key=>[key,process.env[key]]))
  const t=spawnSync('cmd.exe',['/d','/c','Launch-PvE.cmd','--check'],{cwd:output,encoding:'utf8',windowsHide:true,
   env:{...env,MOJING_NODE_EXE:process.execPath},timeout:45000})
  assert.equal(t.status,0,(t.error?.message??'')+' '+t.stderr+' '+t.stdout)
  assert.match(t.stdout,/PASS Windows standalone PvE/)
  console.log(t.stdout.trim())
  console.log('PASS physical Windows PvE copy: '+manifest.files.length+' files, '+manifest.files.reduce((s,f)=>s+f.bytes,0)+' bytes, commit '+commit)
 }else console.log('Windows 本机试玩包：'+output)
}finally{
 if(process.argv[2]==='--check'){
  // Only the exact directory that was just created by this disposable rehearsal.
  const resolved=realpathSync(output), parent=realpathSync(tmpdir())
  assert.equal(dirname(resolved).toLowerCase(),parent.toLowerCase())
  assert(!lstatSync(output).isSymbolicLink())
  rmSync(resolved,{recursive:true})
 }
}
