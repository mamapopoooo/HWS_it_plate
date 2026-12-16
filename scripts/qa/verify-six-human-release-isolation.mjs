import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readdir,readFile,lstat} from 'node:fs/promises'
import {join,resolve} from 'node:path'

const sha256=b=>createHash('sha256').update(b).digest('hex')
const qaName=/(?:^|\/)scripts\/qa\/|six[-_. ]?human|six[-_. ]?friendly|human[-_. ]?pvp[-_. ]?qa|\/qa\/|(?:DuelTraining|RankedPractice)-/i
const qaBody=/six[-_/ ]human|six[-_/ ]friendly|human[-_ ]pvp[-_ ]qa|friendly_admissions|\/friendly\/invite|createHumanPvpQueue|createHumanAdmissionLookup|\/api\/dev\/(?:pvp|six|duel)|\/qa\/(?:pvp|six|duel)/i
const localTrialName=/(?:^|\/)pve-art\/|(?:^|\/)(?:pve-story-|pve-packaged-launcher|PveLocalTrial-)|(?:stonefoe|windfoe|bossfoe|zhange-battle|zhujiajiao-huitangzong)\.webp$/i
const localTrialBody=/PVE_PILOT_DISABLED|MOJING_PVE_ADMISSION_PILOT|mojing-pve-first-clear-synthetic|qa_pve_receipts|synthetic-capacity-|pve-story-slice|\/pilot\/(?:state|start|turn|redeem|art)|\/api\/dev\/study-preview|teacher-perfect-review|qa_perfect_review|剧情与观山塔试玩|进入本机试玩/i
const friendlyPilotPath=/(?:^|\/)candidates\/friendly-pvp\/|(?:^|\/)(?:friendly-approved-term|approved-contact|contact-reader|confirmed-class-scope|friendly-http-router)\.[mc]?js$/i
const friendlyPilotBody=/school_friendly_(?:release_terms|release_classes|contact_codes|contact_pairs)|openFriendlyApproved(?:Term|Contact)|createFriendlyContactReader|openConfirmedFriendlyClassScope/i
const checkName=p=>assert(!qaName.test(p)&&!localTrialName.test(p)&&!friendlyPilotPath.test(p),'QA path in release: '+p)
const checkBody=(text,p)=>assert(!qaBody.test(text)&&!localTrialBody.test(text)&&!friendlyPilotBody.test(text),'QA marker in compiled/runtime release: '+p)
const serverExt=/\.(?:[mc]?js|[mc]?ts|json|html)$/i
const webExt=/\.(?:[mc]?js|json|html|css|map)$/i
const expectedRoutes=['/duel','/teacher','student-shop','student-ranking']
const expectedChunks=['Duel','TeacherDesk','Shop','Ranking']

// These are regression canaries, not a claim that scanning can prove an arbitrary renamed port is unreachable.
function selfcheck(){
 for(const marker of ['six-human-room.html','scripts/qa/pvp.html','six-friendly-lobby.html','dist/assets/RankedPractice-HASH.js','dist/assets/PveLocalTrial-stub.js','dist/pve-art/stonefoe.webp','server/pve-story-admission-pilot.mjs','server/utils/friendly-approved-term.mjs','embedded/approved-contact.mjs','candidates/friendly-pvp/example.mjs'])assert.throws(()=>checkName(marker))
 for(const marker of ['six_human_admission','const tag="HUMAN_PVP_QA_ONLY"','/api/dev/six-human/action','createHumanPvpQueue','friendly_admissions','PVE_PILOT_DISABLED','/pilot/turn','/pilot/redeem','/pilot/art/bookmark.webp','qa_pve_receipts','synthetic-capacity-25','teacher-perfect-review','剧情与观山塔试玩','school_friendly_contact_pairs','openFriendlyApprovedTerm','createFriendlyContactReader'])assert.throws(()=>checkBody(marker,'selfcheck'))
 for(const marker of ['dist/assets/Duel-Legacy123.js','server/routes/game-v2.js'])checkName(marker)
 checkBody('modes: { ranked: "closed", friendly: "closed" }','selfcheck')
 checkBody('router.get("/pve/campaign"); // reserved formal name, not local QA','selfcheck')
 checkBody('router.get("/duel"); res.status(501).json({code:"AUTHORITATIVE_BATTLE_REQUIRED"})','selfcheck')
}

async function collect(root,part,result){
 const folder=join(root,part)
 assert((await lstat(folder)).isDirectory(),'expected release directory: '+part)
 for(const item of await readdir(folder,{withFileTypes:true})){
  const rel=part+'/'+item.name
  assert(!item.isSymbolicLink(),'links forbidden in served trees: '+rel)
  if(item.isDirectory())await collect(root,rel,result)
  else {assert(item.isFile(),'nonfile in served trees: '+rel);result.add(rel)}
 }
}
async function check(root,expectedHash){
 const rawManifest=await readFile(join(root,'release-manifest.json'))
 const manifest=sha256(rawManifest)
 if(expectedHash)assert.equal(manifest,expectedHash.toLowerCase(),'manifest must be exact')
 const doc=JSON.parse(rawManifest), recorded=new Map()
 assert(Array.isArray(doc.files)&&doc.files.length,'release manifest files required')
 for(const row of doc.files){
  assert.match(row.path,/^[a-z0-9_.\/@-]+$/i, 'untrusted manifest path')
  assert(!row.path.split('/').some(x=>x===''||x==='..'||x==='.'),'unsafe relative path')
  assert(!recorded.has(row.path),'duplicate manifest path')
  checkName(row.path);recorded.set(row.path,row)
 }
 const actual=new Set()
 await collect(root,'dist',actual);await collect(root,'server',actual)
 assert.deepEqual([...actual].sort(),[...recorded.keys()].filter(x=>x.startsWith('dist/')||x.startsWith('server/')).sort(),'dist/server manifest inventory drift')
 assert.deepEqual([...actual].filter(x=>x.startsWith('dist/')&&x.endsWith('.html')).sort(),['dist/index.html'],'only the production shell can ship')
 for(const chunk of expectedChunks)assert([...actual].some(p=>p.startsWith('dist/assets/'+chunk+'-')&&p.endsWith('.js')),'missing release entry '+chunk)
 const routes=new Set(expectedRoutes), entry=new Map()
 for(const p of actual){
  // This private proof deliberately never opens the audited replacement signer or any environment.
  if(p==='server/utils/token.js')continue
  const data=await readFile(join(root,p)), met=recorded.get(p)
  assert.equal(data.length,met.size,'release size drift: '+p)
  assert.equal(sha256(data),met.sha256.toLowerCase(),'release hash drift: '+p)
  if(p.startsWith('dist/')?webExt.test(p):serverExt.test(p)){
   const text=data.toString('utf8')
   checkBody(text,p)
   if(p.startsWith('dist/')&&p.endsWith('.js')){
    for(const route of routes)if(text.includes('"'+route+'"')||text.includes("'"+route+"'"))routes.delete(route)
   }
   if(p==='server/routes/game-v2.js')entry.set(p,text)
  }
 }
 assert.equal(routes.size,0,'missing core production route markers: '+[...routes].join(', '))
 assert.match(entry.get('server/routes/game-v2.js')??'',/status\(\s*501\s*\)[\s\S]{0,210}AUTHORITATIVE_BATTLE_REQUIRED/,'legacy settlement must remain blocked separately from duel UI')
 console.log(JSON.stringify({ok:true,manifest:manifest.toUpperCase(),physicalCompared:actual.size-1,coreRoutes:[...expectedRoutes],legacySettlement501:true,humanPvPQAAbsent:true,friendlyConsentPilotAbsent:true,localPveAndStudyQAAbsent:true,readOnly:true}))
}
selfcheck()
if(process.argv[2]==='--self-test'){console.log('PASS release gate canaries')}
else{
 assert(process.argv[2]&&process.platform==='win32','usage on Windows: node check.mjs RELEASE_DIRECTORY [MANIFEST_SHA256]')
 await check(resolve(process.argv[2]),process.argv[3])
}
