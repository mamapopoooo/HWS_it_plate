import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'

const exact=(x,keys)=>x && typeof x==='object' && !Array.isArray(x) &&
 Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k))
const digestOf=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const n=x=>Number.isSafeInteger(x)&&x>=0
function trustedSyntheticPlan(plan){
 if(!exact(plan,['month','grades','budget','canGrant','fixtureOnly','digest'])||
    plan.canGrant!==false||plan.fixtureOnly!==true||!/^\d{4}-(0[1-9]|1[0-2])$/.test(plan.month)||
    !Array.isArray(plan.grades)||!n(plan.budget))return null
 const {digest,...frozen}=plan
 if(digest!==digestOf(frozen)||!plan.grades.every(g=>
   exact(g,['grade','budget','cutoffTieBudgetReview','rows'])&&['G6','G7'].includes(g.grade)&&n(g.budget)
   &&typeof g.cutoffTieBudgetReview==='boolean'&&Array.isArray(g.rows)
   &&g.rows.every(r=>exact(r,['label','rank','amount'])&&/^Demo-(0[1-9]|1[0-9]|20)$/.test(r.label)
     &&n(r.rank)&&r.rank>=1&&r.rank<=10&&n(r.amount)&&r.amount<=3)))return null
 return plan
}

export async function buildFrozenTeacherHtml(frozenPlan){
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||process.env.MOJING_STUDY_MONTHLY_QA!=='1')
  throw Error('Windows offline demo only')
 let html=await readFile(new URL('./teacher-study-preview.html',import.meta.url),'utf8')
 const cut=pattern=>{
  if(!pattern.test(html))throw Error('Teacher preview template mismatch')
  html=html.replace(pattern,'')
 }
 // Reuse the only teacher page/layout, but do not ship its simulated scores, selectors or buttons in this export.
 cut(/<fieldset id="preview-scope">[\s\S]*?<\/fieldset>/)
 cut(/<div id="preview-actions"[\s\S]*?<\/div>/)
 cut(/<section id="weekly-pane"[\s\S]*?<\/section>/)
 for(const id of ['MODEL','RENDER','EVENTS'])
  cut(new RegExp('/\\* OFFLINE_SIMULATION_'+id+'_START \\*/[\\s\\S]*?/\\* OFFLINE_SIMULATION_'+id+'_END \\*/'))
 if(!html.includes('<html lang="zh-CN">')||!html.includes('<script>'))throw Error('Offline export anchors missing')
 const data=JSON.stringify(trustedSyntheticPlan(frozenPlan)).replaceAll('<','\\u003c')
 return html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-preview-mode="server-frozen">')
  .replace('const fixture=frozenMonthly?null:makePreviewFixture(),','const fixture=null,')
  .replace('<script>','<script type="application/json" id="frozen-monthly-data">'+data+'</script>\n<script>')
}
