import express from 'express';
import walletService from './quiz-wallet-service.cjs';
const {claimQuiz,transact}=walletService;
import { fileURLToPath } from 'node:url';
import { authMiddleware } from '../../../server/middleware/auth.js';
import { db } from '../../../server/db.js';

export const previewPath = '/api/dev/study-preview';

// QA-only: never imported by the normal server or bound to a real roster.
export function mountStudyPreview(app, { env, quiz, approvedByClass, reviewByClass = new Map(), walletDb = null, walletClock = Date.now, perfectReview = null }) {
  if (process.platform !== 'win32' || env.NODE_ENV !== 'development' ||
      env.MOJING_STUDY_SESSION_QA !== '1' || env.PET_GARDEN_DB !== ':memory:' ||
      db.prepare('PRAGMA database_list').all().some(entry => entry.file)) return false;

  // This opt-in never reaches the formal application or even this preview's default scoring-only mode.
  const coins = env.MOJING_STUDY_WALLET_QA === '1' && walletDb &&
    walletDb.prepare('PRAGMA database_list').all().length === 1 &&
    walletDb.prepare('PRAGMA database_list').all().every(x=>!x.file) ? walletDb : null;
  const router = express.Router();
  if(!coins) router.all(['/wallet','/claim','/test-purchase'], (_req,res)=>res.status(404).end());
  router.get('/ui', (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.sendFile(fileURLToPath(new URL('./study-signed-student.html', import.meta.url)));
  });

  // The bridge is in-memory only; bind the existing scorer's attempt to its class opening.
  const attemptGrants = new Map();
  const select = db.prepare(`
    SELECT u.id, s.grade, s.class_id AS classId
      FROM users u
      JOIN students s ON s.student_no = u.username
      JOIN classes c ON c.id = s.class_id
     WHERE u.id = ? AND u.role = 'student' AND COALESCE(u.is_guest, 0) = 0
       AND u.class_id_ref = s.class_id AND u.grade = s.grade`);
  const fail = (res, status, code) => res.status(status).json({ ok: false, code });
  const fields = (body, keys) => body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).length === keys.length && keys.every(key => Object.hasOwn(body, key));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    // The normal auth helper also supports the legacy guest token; not part of this trial.
    if (!/^Bearer \S+$/.test(req.get('authorization') || '') || req.get('authorization') === 'Bearer guest')
      return fail(res, 401, 'SESSION_REQUIRED');
    return authMiddleware(req, res, next);
  });
  router.use(express.json({ limit: '8kb' }));
  router.use((req, res, next) => {
    const actor = select.all(req.userId);
    if (actor.length !== 1) return fail(res, 403, 'STUDENT_ROSTER_REQUIRED');
    const { id, grade, classId } = actor[0];
    const gate = approvedByClass.get(classId);
    if (!gate || gate.grade !== 'G' + grade) return fail(res, 403, 'CLASS_NOT_OPEN');
    req.studyGrant = { ...gate, classId };
    req.studyProfile = { account: id, grade: gate.grade, allowedUnits: [gate.unit] };
    next();
  });
  const sameGrant = (a, b) => ['classId','grade','unit','version','digest','openingId','reviewGrantId'].every(k => a[k] === b[k]);
  const approvedGrants = (current) => {
    if (!quiz.hasApproval(current)) return [];
    const grants = [current];
    const history = reviewByClass.get(current.classId);
    if (history && history.grade === current.grade && history.unit !== current.unit &&
        Number.isSafeInteger(current.openingId) && current.openingId > 0 &&
        history.openingId === current.openingId && Number.isSafeInteger(history.reviewGrantId) && history.reviewGrantId > 0 && quiz.hasApproval(history)) grants.push({ ...history, classId: current.classId });
    return grants;
  };
  router.get('/units', (req, res) => {
    if (Object.keys(req.query).length || Number(req.get('Content-Length') || 0) > 0 || req.get('Transfer-Encoding'))
      return fail(res, 400, 'INVALID_INPUT');
    const grants = approvedGrants(req.studyGrant);
    if (!grants.length) return fail(res, 403, 'CLASS_VERSION_NOT_OPEN');
    return res.json({ ok: true, ...(coins?{walletQa:true}:{}), units: grants.map(({ unit }, i) => ({ unit, kind: i === 0 ? 'current' : 'review' })) });
  });

  router.get('/attempts/:attemptId/availability', (req, res) => {
    const binding = attemptGrants.get(req.params.attemptId);
    if (!binding || binding.account !== req.studyProfile.account ||
        binding.grant.classId !== req.studyGrant.classId) return fail(res, 404, 'ATTEMPT_NOT_FOUND');
    if (!approvedGrants(req.studyGrant).some(g => sameGrant(binding.grant, g)))
      return fail(res, 403, 'ATTEMPT_GRANT_CHANGED');
    return res.json({ ok: true });
  });

  router.post('/start', (req, res) => {
    if (Object.keys(req.query).length ||
        (!fields(req.body, []) && !(fields(req.body, ['unit']) && typeof req.body.unit === 'string')))
      return fail(res, 400, 'INVALID_INPUT');
    const grants = approvedGrants(req.studyGrant);
    if (!grants.length) return fail(res, 403, 'CLASS_VERSION_NOT_OPEN');
    const selected = Object.hasOwn(req.body, 'unit') ? grants.find(g => g.unit === req.body.unit) : grants[0];
    if (!selected) return fail(res, 403, 'UNIT_NOT_AVAILABLE');
    const profile = { ...req.studyProfile, allowedUnits: [selected.unit] };
    const r = quiz.startApproved(profile, selected);
    if (!r.ok) return fail(res, r.code === 'UNIT_NOT_AVAILABLE' ? 409 : 400, r.code);

    const previous = attemptGrants.get(r.id);
    // A QA remount may retain quiz rows without their in-memory binding. Never rebind a resumed row.
    if (r.resumed && !previous) return fail(res, 403, 'ATTEMPT_BINDING_REQUIRED');
    if (previous && (previous.account !== req.studyProfile.account || !sameGrant(previous.grant, selected)))
      return fail(res, 403, 'ATTEMPT_GRANT_CHANGED');
    if (!previous) attemptGrants.set(r.id, { account: req.studyProfile.account, grant: selected });
    return res.json({ ok: true, attemptId: r.id, attemptNumber: r.ordinal, questions: r.questions.map(q => ({
      id: q.id, prompt: q.prompt, ...(Array.isArray(q.choices) ? { choices: q.choices } : {})
    })) });
  });
  router.post('/abandon', (req, res) => {
    if (!fields(req.body, ['attemptId']) || typeof req.body.attemptId !== 'string')
      return fail(res, 400, 'INVALID_INPUT');
    const binding = attemptGrants.get(req.body.attemptId);
    if (!binding || binding.account !== req.studyProfile.account) return fail(res, 404, 'ATTEMPT_NOT_FOUND');
    const old = binding.grant, current = req.studyGrant;
    if (old.classId !== current.classId || !quiz.hasApproval(current))
      return fail(res, 403, 'CLASS_VERSION_NOT_OPEN');
    const sameOpeningReviewInvalidated = Number.isSafeInteger(old.reviewGrantId) && old.reviewGrantId > 0 &&
      Number.isSafeInteger(old.openingId) && old.openingId > 0 && old.openingId === current.openingId &&
      !approvedGrants(current).some(grant => sameGrant(old, grant));
    if (!sameOpeningReviewInvalidated &&
        (!Number.isSafeInteger(old.openingId) || !Number.isSafeInteger(current.openingId) ||
         current.openingId <= old.openingId))
      return fail(res, 409, 'ATTEMPT_STILL_CURRENT');
    const r = quiz.abandon(req.studyProfile, req.body.attemptId);
    if (!r.ok) return fail(res, r.code === 'ATTEMPT_NOT_FOUND' ? 404 : 409, r.code);
    return res.json(r);
  });
  router.get('/attempts/:attemptId/abandonment', (req, res) => {
    const id = req.params.attemptId;
    const binding = attemptGrants.get(id);
    if (!binding || binding.account !== req.studyProfile.account ||
        binding.grant.classId !== req.studyGrant.classId) return fail(res, 404, 'ATTEMPT_NOT_FOUND');
    const status = quiz.abandonment(req.studyProfile.account, id);
    return status ? res.json(status) : fail(res, 404, 'ATTEMPT_NOT_FOUND');
  });
  router.post('/submit', (req, res) => {
    if (!fields(req.body, ['attemptId', 'answers']) || typeof req.body.attemptId !== 'string'
       || !req.body.answers || typeof req.body.answers !== 'object' || Array.isArray(req.body.answers))
      return fail(res, 400, 'INVALID_INPUT');
    const binding = attemptGrants.get(req.body.attemptId);
    if (!binding || binding.account !== req.studyProfile.account) return fail(res, 404, 'ATTEMPT_NOT_FOUND');
    const selected = approvedGrants(req.studyGrant).find(g => sameGrant(binding.grant, g));
    if (!selected)
      return fail(res, 403, 'ATTEMPT_GRANT_CHANGED');
    const r = quiz.submit({ ...req.studyProfile, allowedUnits: [selected.unit] }, req.body.attemptId, req.body.answers);
    if (!r.ok) return fail(res, r.code === 'ATTEMPT_NOT_FOUND' ? 404 : 400, r.code);
    const perfect=env.MOJING_STUDY_PERFECT_QA==='1' && typeof perfectReview==='function'
      ? perfectReview(req.studyProfile.account,req.body.attemptId,req.studyGrant.classId) : null;
    return res.json({ ok: true, correct: r.correct, total: r.total, pass: r.pass,
      ...(coins?{coinEligible:r.eligibleToday===true}:{}), ...(perfect?{perfectReview:perfect}:{}),
      version: r.results[0]?.version });
  });
  if (coins) {
    router.get('/wallet', (req,res)=>{
      if(Object.keys(req.query).length) return fail(res,400,'INVALID_INPUT');
      if(!approvedGrants(req.studyGrant).length) return fail(res,403,'CLASS_VERSION_NOT_OPEN');
      const account=req.studyProfile.account;
      const row=coins.prepare("SELECT balance FROM wallet WHERE account=? AND currency='coin'").get(account);
      if(!row) return fail(res,404,'QA_WALLET_UNAVAILABLE');
      const sku='demo-ribbon';
      return res.json({ok:true,balance:row.balance,sku,price:20,owned:Boolean(coins.prepare('SELECT 1 FROM owns WHERE account=? AND sku=?').get(account,sku))});
    });
    router.post('/claim',(req,res)=>{
      if(Object.keys(req.query).length||!fields(req.body,['attemptId'])||typeof req.body.attemptId!=='string'||
         !/^[A-Za-z0-9_.:-]{1,80}$/.test(req.body.attemptId))return fail(res,400,'INVALID_INPUT');
      const account=req.studyProfile.account, id=req.body.attemptId, binding=attemptGrants.get(id);
      if(!binding||binding.account!==account||binding.grant.classId!==req.studyGrant.classId) return fail(res,404,'ATTEMPT_NOT_FOUND');
      if(!approvedGrants(req.studyGrant).some(g=>sameGrant(binding.grant,g)))return fail(res,403,'ATTEMPT_GRANT_CHANGED');
      const credited=claimQuiz(coins,account,{attemptId:id},walletClock(),(owner,attempt)=>{
        const x=quiz.settlement(owner,attempt);
        if(!x||x.ok!==true||x.snapshotVerified!==true||x.account!==owner||x.attemptId!==attempt)return null;
        return {account:owner,attemptId:attempt,settlement:'verified',snapshotVerified:true,attemptStartDay:x.day,
          eligibleToday:x.eligibleToday,settledAt:x.settledAt,questionCount:x.total,correctCount:x.correct,attemptNumber:x.ordinal};
      });
      if(!credited.ok)return fail(res,409,credited.code);
      return res.json({ok:true,receipt:credited.receipt,replayed:credited.replayed,credited:credited.replayed?0:credited.delta});
    });
    router.post('/test-purchase',(req,res)=>{
      if(Object.keys(req.query).length||!fields(req.body,['sku'])||req.body.sku!=='demo-ribbon')return fail(res,400,'INVALID_INPUT');
      if(!approvedGrants(req.studyGrant).length)return fail(res,403,'CLASS_VERSION_NOT_OPEN');
      const paid=transact(coins,{account:req.studyProfile.account,kind:'purchase',eventId:'qa-demo-ribbon'},walletClock());
      if(!paid.ok)return fail(res,409,paid.code);
      return res.json({ok:true,receipt:paid.receipt,replayed:paid.replayed});
    });
  }

  router.use((error, _req, res, _next) => {
    if (error.type === 'entity.too.large') return fail(res, 413, 'INVALID_INPUT');
    if (error.type === 'entity.parse.failed') return fail(res, 400, 'INVALID_INPUT');
    return fail(res, 500, 'PREVIEW_FAILED');
  });
  app.use(previewPath, router);
  return true;
}
