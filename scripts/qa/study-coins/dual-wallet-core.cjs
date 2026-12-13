'use strict';

const { randomUUID } = require('node:crypto');

// 前置：调用方已 BEGIN IMMEDIATE；本函数不 BEGIN / COMMIT / ROLLBACK。
const RIBBON_SKU = 'demo-ribbon';
const REDEEM_XP = 10;

const RULES = Object.freeze({
  daily:    Object.freeze({ currency: 'coin',      delta:  10 }),
  purchase: Object.freeze({ currency: 'coin',      delta: -20 }),
  redeem:   Object.freeze({ currency: 'classroom', delta:  -5 }),
});

const RE_DAY  = /^\d{4}-\d{2}-\d{2}$/;
const RE_WEEK = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;

const fail = (code, kind, eventId) => ({
  ok: false, code, kind: kind ?? null, eventId: eventId ?? null,
});

const stableId = (v) =>
  typeof v === 'string' && v.length > 0 && v.length <= 128;

/**
 * 返回：
 *   成功 { ok:true, replayed:boolean, kind, eventId, currency, delta,
 *          balance, receipt, sku?, xp? }
 *   失败 { ok:false, code, kind, eventId }
 * code: BAD_INPUT | BAD_KIND | NO_TARGET_WALLET | EVENT_CONFLICT | ALREADY_OWNED |
 *       WEEKLY_LIMIT | INSUFFICIENT_FUNDS | CORRUPT_STATE
 * 预期失败不写任何表；意外 SQL 异常直接抛出，由调用方 ROLLBACK 外部事务。
 */
function applyWallet(tx, { account, kind, eventId, period } = {}) {
  if (typeof account !== 'string' || account.length === 0 || account.length > 64) {
    return fail('BAD_INPUT', kind, eventId);
  }

  const rule =
    typeof kind === 'string' && Object.hasOwn(RULES, kind) ? RULES[kind] : null;
  if (!rule) return fail('BAD_KIND', kind, eventId);

  let effectiveEventId;
  let ledgerPeriod;

  if (kind === 'daily') {
    // 只信服务端日历传入的 period；入参 eventId 完全忽略。
    if (typeof period !== 'string' || !RE_DAY.test(period)) {
      return fail('BAD_INPUT', kind, null);
    }
    effectiveEventId = period;
    ledgerPeriod = period;
  } else if (kind === 'purchase') {
    if (!stableId(eventId)) return fail('BAD_INPUT', kind, eventId ?? null);
    if (typeof period !== 'string' || !RE_DAY.test(period)) {
      return fail('BAD_INPUT', kind, eventId);
    }
    effectiveEventId = eventId;
    ledgerPeriod = period;
  } else {
    // redeem：稳定 event_id + 服务端 ISO week。
    if (!stableId(eventId) || typeof period !== 'string' || !RE_WEEK.test(period)) {
      return fail('BAD_INPUT', kind, eventId ?? null);
    }
    effectiveEventId = eventId;
    ledgerPeriod = period;
  }

  const { currency, delta } = rule;

  // 1) 精确重放优先：命中 ledger 主键且载荷一致即返回，绝不再扣。
  const prev = tx.prepare(
    `SELECT delta, period, receipt
       FROM ledger
      WHERE account = ? AND kind = ? AND event_id = ? AND currency = ?`
  ).get(account, kind, effectiveEventId, currency);

  if (prev !== undefined) {
    if (prev.delta !== delta || typeof prev.receipt !== 'string') {
      return fail('EVENT_CONFLICT', kind, effectiveEventId);
    }
    // The business ID determines idempotency. Server week rollover is not a payload change.
    let original;
    try { original = JSON.parse(prev.receipt); }
    catch { return fail('CORRUPT_STATE', kind, effectiveEventId); }
    if (original?.ok !== true || original.kind !== kind || original.eventId !== effectiveEventId
        || original.currency !== currency || original.delta !== delta || original.period !== prev.period
        || !Number.isSafeInteger(original.balance) || original.balance < 0) {
      return fail('CORRUPT_STATE', kind, effectiveEventId);
    }
    return { ...original, replayed: true };
  }

  // 3) 结构性冲突先于余额判断。
  if (kind === 'purchase') {
    const owned = tx.prepare(
      'SELECT 1 FROM owns WHERE account = ? AND sku = ?'
    ).get(account, RIBBON_SKU);
    if (owned !== undefined) {
      return fail('ALREADY_OWNED', kind, effectiveEventId);
    }
  } else if (kind === 'redeem') {
    // 只数本周已成功（有 receipt）的兑换；同一 event_id 已在上面重放返回。
    const { n } = tx.prepare(
      `SELECT COUNT(*) AS n
         FROM ledger
        WHERE account = ? AND kind = 'redeem'
          AND currency = 'classroom' AND period = ? AND receipt IS NOT NULL`
    ).get(account, ledgerPeriod);
    if (Number(n) >= 2) {
      return fail('WEEKLY_LIMIT', kind, effectiveEventId);
    }
  }

  // 4) 仅看已经预置的目标币种，从不读取或创建另一账。
  const w = tx.prepare(
    'SELECT balance FROM wallet WHERE account = ? AND currency = ?'
  ).get(account, currency);

  if (w === undefined) return fail('NO_TARGET_WALLET', kind, effectiveEventId);
  if (!Number.isSafeInteger(w.balance) || w.balance < 0) {
    return fail('CORRUPT_STATE', kind, effectiveEventId);
  }

  const before = w.balance;
  const after = before + delta;

  if (!Number.isSafeInteger(after)) {
    return fail('CORRUPT_STATE', kind, effectiveEventId);
  }
  if (after < 0) {
    return fail('INSUFFICIENT_FUNDS', kind, effectiveEventId);
  }

  // 5) redeem 的 XP 先校验；只写 character_progress，不碰战宠/排位/境界。
  let xpAfter = null;
  if (kind === 'redeem') {
    const cp = tx.prepare(
      'SELECT xp FROM character_progress WHERE account = ?'
    ).get(account);

    if (cp !== undefined && (!Number.isSafeInteger(cp.xp) || cp.xp < 0)) {
      return fail('CORRUPT_STATE', kind, effectiveEventId);
    }

    xpAfter = (cp === undefined ? 0 : cp.xp) + REDEEM_XP;
    if (!Number.isSafeInteger(xpAfter)) {
      return fail('CORRUPT_STATE', kind, effectiveEventId);
    }
  }

  // 6) 所有预期失败点已过，才开始写；与调用方外部事务同生共死。
  const receipt = randomUUID();

  const changed = tx.prepare(
    'UPDATE wallet SET balance = ? WHERE account = ? AND currency = ? AND balance = ?'
  ).run(after, account, currency, before);
  if (changed.changes !== 1) throw new Error('Wallet update did not affect exactly one row');

  if (kind === 'purchase') {
    tx.prepare('INSERT INTO owns(account, sku) VALUES (?, ?)')
      .run(account, RIBBON_SKU);
  } else if (kind === 'redeem') {
    tx.prepare(
      `INSERT INTO character_progress(account, xp) VALUES (?, ?)
       ON CONFLICT(account) DO UPDATE
       SET xp = character_progress.xp + excluded.xp`
    ).run(account, REDEEM_XP);
  }

  const out = {
    ok: true, replayed: false, kind, eventId: effectiveEventId,
    currency, delta, balance: after, period: ledgerPeriod, receipt,
  };
  if (kind === 'purchase') out.sku = RIBBON_SKU;
  if (kind === 'redeem') out.xp = xpAfter;

  tx.prepare(
    `INSERT INTO ledger(account, kind, event_id, currency, delta, period, receipt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(account, kind, effectiveEventId, currency, delta, ledgerPeriod, JSON.stringify(out));

  return out;
}

module.exports = { applyWallet };
