import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

assert.equal(process.platform,'win32','Windows candidate rehearsal only')
const flags=new Set(process.argv.slice(2))
assert([...flags].every(flag=>flag==='--full'||flag==='--list'),'Usage: node scripts/qa/verify-mojing-windows-candidate.mjs [--full|--list]')
const root=fileURLToPath(new URL('../../',import.meta.url))
const qa='scripts/qa/'
const lesson=qa+'study-coins/'
const full=flags.has('--full')
const quick=[
 ['ranked/friendly lobby and earned skill freeze',qa+'verify-six-pvp-qa-lobby.mjs','--support-loadout'],
 ['ranked queue countdown, cancel, expiry and AI transition',qa+'verify-six-pvp-qa-lobby.mjs','--queue-wait'],
 ['AI fallback clock early wake keeps the original target',qa+'six-human-match-timer.check.mjs'],
 ['ranked/friendly resume after gateway restart',qa+'verify-six-pvp-qa-lobby-resume.mjs'],
 ['New cloister arena survives same-device ranked and friendly cold resume',qa+'verify-six-pvp-qa-lobby-resume.mjs','--cloister'],
 ['Opt-in single-map arena payload, page refresh and second-room transition',qa+'verify-six-pvp-qa-lobby-resume.mjs','--cloister','--single-map','--cross-room'],
 ['unranked student: free starter roster to a friendly match',qa+'verify-six-pvp-starter-friendly.mjs'],
 ['Synthetic zero-balance starter in the actual application schema',qa+'verify-starter-real-schema.mjs','--run-qa'],
 ['Synthetic signed account and owned pets to cold friendly room',qa+'verify-friendly-account-cold-seam.mjs','--run-qa'],
 ['Synthetic signed ranked admission across real deadline and cold replay',qa+'verify-ranked-account-deadline-seam.mjs','--run-qa'],
 ['Shared battle clicks and chapter scroll',qa+'verify-mojing-battle-scroll.edge.mjs'],
 ['Kunlun boss difficulty and unchanged receipts',qa+'pve-story-difficulty.edge.mjs'],
 ['Zhange boss tactics and no default-roster basic-only win',qa+'verify-pve-late-tactics.mjs'],
 ['Server-owned PvP stage rotation',qa+'six-human-pvp-map.check.mjs'],
 ['Ranked mirror deadline and durable single admission',qa+'six-human-ranked-mirror.check.mjs'],
 ['Actual ranked mirror and test Rank in Windows Edge',qa+'verify-six-human-ranked-mirror.edge.mjs'],
 ['Concurrent ranked lifecycle and cold resume',qa+'verify-six-pvp-capacity.mjs','--battles'],
 ['PvE story battle, first-clear rewards and tower unlock',qa+'pve-story-slice.edge.mjs'],
 ['PvE authoritative heal, claw and shield animation/accessibility',qa+'pve-story-fx.edge.mjs'],
 ['PvE chapter two voice-independent tactics, lore and first clears',qa+'pve-story-zhange.edge.mjs'],
 ['PvE ten-floor Tower tactics, failure and first-clear rewards',qa+'pve-story-tower.edge.mjs'],
 ['PvE evidence-based Tower loss reason',qa+'verify-pve-tower-loss-hint.mjs'],
 ['PvE Tower loss hint keyboard, refresh and retry',qa+'verify-pve-tower-loss-hint.edge.mjs'],
 ['PvE platform trial opt-in and forced production isolation',qa+'verify-pve-trial-profile.edge.mjs'],
 ['PvE first-clear progress across Windows processes',qa+'pve-story-save.check.mjs'],
 ['PvE admission, full first-clear and single-spend collectible fixture',qa+'pve-story-admission.check.mjs'],
 ['Signed synthetic PvE first-clear in a loopback browser',qa+'pve-story-admission-pilot.edge.mjs'],
 ['authoritative rank review and isolated scoring',qa+'six-human-ranked-review.check.mjs'],
 ['AI Rank receipt and next match with updated score',qa+'verify-six-ranked-settlement-lobby.edge.mjs'],
 ['signed study coin balance across processes',lesson+'study-signed-wallet-cold.check.mjs'],
 ['weekly perfect-score review rules',lesson+'study-perfect-review.check.mjs'],
 ['signed perfect-score review and separate wallet in Edge',lesson+'study-signed-wallet.edge.mjs'],
 ['teacher monthly permissions and review',lesson+'study-teacher-monthly.edge.mjs'],
 ['restricted teacher weekly perfect-score totals',lesson+'study-teacher-perfect.edge.mjs'],
 ['Unmounted teacher class grant lifecycle',qa+'verify-class-status-grants.mjs'],
 ['Loopback signed teacher read-only status and clearing on revoke',qa+'verify-class-status-ux.edge.mjs','--run-qa'],
 ['production artifact guard canaries',qa+'verify-six-human-release-isolation.mjs','--self-test'],
]
const extra=[
 ['original six-pet arena on two screen widths',qa+'verify-six-human-pvp-arena.mjs'],
 ['deadline and packet loss',qa+'verify-six-human-pvp-network.mjs'],
 ['cold restart and recovered battle',qa+'six-human-cold-restart.check.mjs'],
 ['synthetic subprocess crash near commit',qa+'six-human-cold-restart.check.mjs','--crash'],
 ['full project unit regression','node_modules/vitest/vitest.mjs','run'],
 ['type check','node_modules/vue-tsc/bin/vue-tsc.js','--noEmit'],
 ['production frontend build','node_modules/vite/bin/vite.js','build'],
 ['production static assets and launcher outfits','scripts/verify-build.mjs'],
]
const checks=[...quick,...(full?extra:[])]
if(flags.has('--list')){
 for(const [label,...args] of checks)console.log(label+': node '+args.join(' '))
}else{
 // Deliberately no real DB paths, tokens, app environment, or deployment credentials.
 const need=['PATH','Path','SYSTEMROOT','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)','MOJING_PLAYWRIGHT_ROOT','MOJING_EDGE_EXE']
 const env=Object.fromEntries(need.filter(key=>process.env[key]).map(key=>[key,process.env[key]]))
 env.PET_GARDEN_DB=':memory:'
 env.NODE_ENV='development'
 const git=args=>{
  const child=spawnSync('git',args,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:10000})
  assert.equal(child.status,0,child.error?.message||child.stderr.trim())
  return child.stdout.trim()
 }
 const commit=git(['rev-parse','HEAD'])
 const clean=git(['status','--porcelain'])===''
 console.log(JSON.stringify({commit,clean,mode:full?'full':'quick',data:'synthetic/loopback only',deploy:false}))
 for(const [label,...args] of checks){
  console.log('\nCHECK '+label)
  const child=spawnSync(process.execPath,args,{cwd:root,env:label==='production frontend build'?{...env,NODE_ENV:'production'}:env,stdio:'inherit',windowsHide:true,timeout:180000})
  if(child.error)throw child.error
  assert.equal(child.status,0,'Failed: '+label+' ('+(child.signal??child.status)+')')
 }
 if(full){
  const dist=join(root,'dist')
  const deny=/HUMAN_PVP_QA_ONLY|six[-_]human|six[-_]friendly|six-pvp-qa|pve-story-slice|round_commits|\/friendly\/invite|\/pvp\/queue|\/api\/dev\/study-preview/
  for(const path of readdirSync(dist,{recursive:true})){
   if(/\.(?:js|css|html|map)$/.test(path))assert(!deny.test(readFileSync(join(dist,path),'utf8')),'QA marker in production output: '+path)
  }
  console.log('PASS production frontend output does not contain known battle or study QA markers.')
 }
 if(!clean||git(['rev-parse','HEAD'])!==commit||git(['status','--porcelain'])!=='')
  console.log('Passes apply to this working copy only; do not treat as a clean pinned release.')
 console.log('PASS Windows candidate rehearsal: '+checks.length+'/'+checks.length)
}
