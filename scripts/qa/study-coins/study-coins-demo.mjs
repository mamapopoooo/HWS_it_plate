import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
import { createStudyQuizFixture } from './study-quiz-fixture.mjs'
import { createHash } from 'node:crypto'
import { createVersionedStudyFixture } from './versioned-study-fixture.mjs'
import fixtures from './dual-wallet.check.cjs'
import wallet from './quiz-wallet-service.cjs'

if (process.platform !== 'win32' || process.env.MOJING_STUDY_DEMO !== '1' || process.env.NODE_ENV === 'production') {
  throw new Error('Windows loopback QA only; set MOJING_STUDY_DEMO=1 (never production)')
}

const db = new DatabaseSync(':memory:')
fixtures.setup(db)
const account = 'coin-only'
const profile = { account, allowedUnits: ['current','review'] }
const versionMode = process.env.MOJING_STUDY_VERSION_DEMO === '1'
let now = versionMode ? Date.parse('2026-12-13T14:00:00Z') : Date.now()
function versionFixture() {
  const grade = 'G7', unitId = 'demo-multiply'
  const versionProfile = { account, grade, allowedUnits:[unitId] }
  let activeVersion = 'v1'
  const questionIds = Array.from({ length:12 },(_,i)=>'demo-ui-'+(i+1))
  const digest=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex')
  const firstOf=(day)=>[...questionIds].sort((a,b)=>digest(account,day,1,a).localeCompare(digest(account,day,1,b))).slice(0,5)
  const oldFirst=firstOf('2026-12-13'), nextDayFirst=firstOf('2026-12-14')
  const target=oldFirst.find(id=>nextDayFirst.includes(id))
  if(!target)throw Error('Fixture needs one shared question across different days')
  const makeRevision = version => ({ synthetic:true, groups:[{ grade, unit:unitId, unitVersion:version,
   questions:questionIds.map((questionId,i)=>({
    questionId, version, type:'short',
    stem:questionId===target?'联调专用：请输入测试脚本的版本校验口令。':(i+8)+' × 4 = ?',
    answers:[questionId===target?(version==='v1'?'5000':'6000'):String((i+8)*4)]
   })) }] })
  const quiz=createVersionedStudyFixture({clock:()=>now})
  const v1=quiz.stageDraft(makeRevision('v1')),v2=quiz.stageDraft(makeRevision('v2'))
  if(!v1.ok||!v2.ok||!quiz.simulateApproval({grade,unit:unitId,version:'v1',digest:v1.digest,expectedCurrent:null,checked:true}).ok)throw Error('Cannot initialize synthetic version demo')
  return {
    quiz, profile:versionProfile, unitId, get active(){return activeVersion},
    approve(){
      const r=quiz.simulateApproval({grade,unit:unitId,version:'v2',digest:v2.digest,expectedCurrent:activeVersion,checked:true})
      if(r.ok)activeVersion='v2'
      return r.ok?{ok:true,stage:r.stage,version:r.version,replayed:r.replayed,published:false,grants:false}:{ok:false,code:r.code}
    }
  }
}
const demo = versionMode ? versionFixture() : null
const bank = Object.fromEntries(profile.allowedUnits.map(unit => [unit, Array.from({ length: 52 }, (_, i) => {
  const a = 8 + i, b = 2 + i % 7, isReview = unit === 'review'
  const result = isReview ? a - b : a * b
  return { id: unit+'-'+i, version:'demo-v1', prompt: a+' '+(isReview?'−':'×')+' '+b+' = ?',
    ...(i % 3 === 0 ? {} : { choices: [result, result+1, result+2, result-1].sort((x,y) => ((x*7+i)%11)-((y*7+i)%11)).map(String) }),
    accepted: [String(result)], explanation: a+' '+(isReview?'−':'×')+' '+b+' = '+result }
})]))
const quiz = demo?.quiz ?? createStudyQuizFixture({ bank, clock: () => now })
const getState = () => ({ ok: true, ...(demo?{activeVersion:demo.active}:{}), day: wallet.periodAt(now).day, coins: db.prepare('SELECT balance FROM wallet WHERE account=? AND currency=?').get(account,'coin').balance,
  classroom: db.prepare('SELECT balance FROM wallet WHERE account=? AND currency=?').get(account,'classroom').balance,
  owned: Boolean(db.prepare('SELECT sku FROM owns WHERE account=?').get(account)) })
const verified = (expected, id) => {
  const r = quiz.settlement(expected, id)
  if (!r?.snapshotVerified) return null
  return { account:r.account, attemptId:r.attemptId, settlement:'verified', snapshotVerified:r.snapshotVerified,
    attemptStartDay:r.day, eligibleToday:r.eligibleToday, settledAt:r.settledAt, questionCount:r.total,
    correctCount:r.correct, attemptNumber:r.ordinal }
}
const assets = new Map([
  ['/', ['text/html; charset=utf-8', await readFile(new URL('./study-coins-demo.html', import.meta.url))]],
  ['/study-coins-demo.js', ['text/javascript; charset=utf-8', await readFile(new URL('./study-coins-demo.js', import.meta.url))]],
])
async function payload(req) {
  const chunks = []; let len = 0
  for await (const chunk of req) {
    len += chunk.length
    if (len > 12000) throw Error('Oversized payload')
    chunks.push(chunk)
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Object required')
  return body
}
const server = createServer(async (req,res) => {
  const json = (status, data) => res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data))
  const host = '127.0.0.1:'+server.address().port
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://'+host)) return json(403, {ok:false,code:'LOCAL_ONLY'})
  try {
    if (req.method === 'GET' && assets.has(req.url)) {
      const [type,content] = assets.get(req.url)
      return res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'"}).end(content)
    }
    if (req.method === 'GET' && req.url === '/api/state') return json(200, getState())
    if (req.method !== 'POST' || !/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')) return json(404, {ok:false,code:'NOT_FOUND'})
    const body = await payload(req); let data
    switch (req.url) {
      case '/api/start':
        data = demo ? (body.unit==='current'?quiz.start(demo.profile,demo.unitId):{ok:false,code:'UNIT_NOT_AVAILABLE'}) : quiz.start(profile,body.unit)
        break
      case '/api/simulate-v2':
        if(!demo) return json(404,{ok:false,code:'NOT_FOUND'})
        if(Object.keys(body).length!==1||body.checked!==true) return json(400,{ok:false,code:'EXPLICIT_APPROVAL_REQUIRED'})
        data = demo.approve()
        break
      case '/api/submit': {
        const r = quiz.submit(profile, body.id, body.answers)
        if (r.ok) { const { account:_, snapshotVerified:__, settledAt:___, ...publicResult } = r; data = publicResult }
        else data = r
        break
      }
      case '/api/claim': data = wallet.claimQuiz(db,account,body,now,verified); break
      case '/api/buy': {
        if (Object.keys(body).length) return json(400, {ok:false,code:'INVALID_INPUT'})
        data = wallet.transact(db,{ account,kind:'purchase',eventId:'fixture-ribbon-order-v1' },now); break
      }
      case '/api/next-day':
        if (Object.keys(body).length) return json(400, {ok:false,code:'INVALID_INPUT'})
        now += 86400000; return json(200, getState())
      default: return json(404, {ok:false,code:'NOT_FOUND'})
    }
    return json(data.ok ? 200 : 400, {...data, state:getState()})
  } catch {
    return json(400, {ok:false,code:'INVALID_INPUT'})
  }
})
server.listen(0,'127.0.0.1',() => console.log('http://127.0.0.1:'+server.address().port+'/'))
