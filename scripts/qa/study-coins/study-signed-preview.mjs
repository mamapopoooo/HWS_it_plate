import express from 'express';
import { authMiddleware } from '../../../server/middleware/auth.js';
import { db } from '../../../server/db.js';

export const previewPath = '/api/dev/study-preview';

// QA-only: never imported by the normal server or bound to a real roster.
export function mountStudyPreview(app, { env, quiz, approvedByClass, reviewByClass = new Map() }) {
  if (process.platform !== 'win32' || env.NODE_ENV !== 'development' ||
      env.MOJING_STUDY_SESSION_QA !== '1' || env.PET_GARDEN_DB !== ':memory:' ||
      db.prepare('PRAGMA database_list').all().some(entry => entry.file)) return false;

  const router = express.Router();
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
  const sameGrant = (a, b) => ['classId','grade','unit','version','digest','openingId'].every(k => a[k] === b[k]);
  // Read-model only: history grants belong to the live class opening, not the global bank.
  router.get('/units', (req, res) => {
    if (Object.keys(req.query).length || Number(req.get('Content-Length') || 0) > 0 || req.get('Transfer-Encoding'))
      return fail(res, 400, 'INVALID_INPUT');
    const current = req.studyGrant;
    if (!quiz.hasApproval(current)) return fail(res, 403, 'CLASS_VERSION_NOT_OPEN');
    const units = [{ unit: current.unit, kind: 'current' }];
    const history = reviewByClass.get(current.classId);
    if (history && history.grade === current.grade && history.unit !== current.unit &&
        Number.isSafeInteger(current.openingId) && current.openingId > 0 &&
        history.openingId === current.openingId && quiz.hasApproval(history)) {
      units.push({ unit: history.unit, kind: 'review' });
    }
    return res.json({ ok: true, units });
  });

  router.post('/start', (req, res) => {
    if (!fields(req.body, [])) return fail(res, 400, 'INVALID_INPUT');
    if (!quiz.hasApproval(req.studyGrant)) return fail(res, 403, 'CLASS_VERSION_NOT_OPEN');
    const r = quiz.startApproved(req.studyProfile, req.studyGrant);
    if (!r.ok) return fail(res, 400, r.code);
    const previous = attemptGrants.get(r.id);
    // A QA remount may retain quiz rows without their in-memory binding. Never rebind a resumed row.
    if (r.resumed && !previous) return fail(res, 403, 'ATTEMPT_BINDING_REQUIRED');
    if (previous && (previous.account !== req.studyProfile.account || !sameGrant(previous.grant, req.studyGrant)))
      return fail(res, 403, 'ATTEMPT_GRANT_CHANGED');
    if (!previous) attemptGrants.set(r.id, { account: req.studyProfile.account, grant: req.studyGrant });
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
    if (!Number.isSafeInteger(old.openingId) || !Number.isSafeInteger(current.openingId) ||
        current.openingId <= old.openingId)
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
    if (!sameGrant(binding.grant, req.studyGrant) || !quiz.hasApproval(req.studyGrant))
      return fail(res, 403, 'ATTEMPT_GRANT_CHANGED');
    const r = quiz.submit(req.studyProfile, req.body.attemptId, req.body.answers);
    if (!r.ok) return fail(res, r.code === 'ATTEMPT_NOT_FOUND' ? 404 : 400, r.code);
    return res.json({ ok: true, correct: r.correct, total: r.total, pass: r.pass,
      version: r.results[0]?.version });
  });
  router.use((error, _req, res, _next) => {
    if (error.type === 'entity.too.large') return fail(res, 413, 'INVALID_INPUT');
    if (error.type === 'entity.parse.failed') return fail(res, 400, 'INVALID_INPUT');
    return fail(res, 500, 'PREVIEW_FAILED');
  });
  app.use(previewPath, router);
  return true;
}
