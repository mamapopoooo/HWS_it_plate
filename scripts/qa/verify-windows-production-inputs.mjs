import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

assert.equal(process.platform,'win32','Windows candidate input check only')
const commits=process.argv.slice(2)
assert.equal(commits.length,2,'Usage: node scripts/qa/verify-windows-production-inputs.mjs <validated-full-SHA> <candidate-full-SHA>')
const root=fileURLToPath(new URL('../../',import.meta.url))
function git(args){
 const result=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024})
 if(result.status!==0)throw Error(result.error?.message||result.stderr.trim()||'Git input check failed')
 return result.stdout
}
function tree(commit){
 assert.match(commit,/^[a-f0-9]{40}$/,'Use a full Git commit SHA')
 assert.equal(git(['rev-parse',commit+'^{commit}']).trim(),commit)
 const rows=git(['ls-tree','-r','-z',commit]).split('\0').filter(Boolean)
 return new Map(rows.map(row=>{
  const tab=row.indexOf('\t')
  assert(tab>0)
  return [row.slice(tab+1),row.slice(0,tab)]
 }))
}
const isQaOnly=p=>p.startsWith('scripts/qa/')||/^docs\/mojing-[a-z0-9-]+\.md$/.test(p)
// Compare the whole tracked tree except known QA-only files and internal project notes.
// Shared sources, seed data, packaging/runtime scripts, public assets and lockfiles are never exempt.
const [before,after]=commits.map(tree)
const changed=[...new Set([...before.keys(),...after.keys()])].filter(p=>before.get(p)!==after.get(p))
const other=changed.filter(p=>!isQaOnly(p))
const material=[...after].filter(([path])=>!isQaOnly(path)).sort(([a],[b])=>a<b?-1:a>b?1:0)
const digest=createHash('sha256').update(JSON.stringify(material)).digest('hex')
if(other.length){
 console.log(JSON.stringify({reusePriorInputEvidence:false,nonQaPathsChanged:other}))
 process.exitCode=2
}else console.log(JSON.stringify({reusePriorInputEvidence:true,trackedInputs:material.length,qaOnlyChanges:changed.length,sha256:digest,
 scope:'Tracked input equality only; not a build, production authorization, or signing verification.'}))
