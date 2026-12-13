'use strict';
// DSH-PVE-TRANSACTION-FIXTURE: synthetic isolated OS-TEMP SQLite admission/idempotency probe.
// Run: node scripts/qa/verify-pve-xp-transaction.cjs; children use a newly generated temporary DB.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const FIX = 'DSH-PVE-TRANSACTION-FIXTURE';
const EV1 = { key: 'evt-pve-fixed-0001', pet: 'pet-alpha', delta: 7 };
const EV2 = { key: 'evt-pve-fixed-0002', pet: 'pet-beta', delta: 7 };
const SEED = [['pet-alpha', 10, 3], ['pet-beta', 10, 2], ['pet-gamma', 50, 4]];
const SCHEMA = 'CREATE TABLE IF NOT EXISTS events(event_key TEXT PRIMARY KEY, pet_id TEXT NOT NULL, delta INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT NOT NULL UNIQUE, pet_id TEXT NOT NULL, delta INTEGER NOT NULL);' +
  'CREATE TABLE IF NOT EXISTS balances(pet_id TEXT PRIMARY KEY, xp INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS ranks(pet_id TEXT PRIMARY KEY, rank INTEGER NOT NULL);';
function openDb(mod, file, seed) {
  const db = new (require(mod))(file, { timeout: 5000 });
  db.pragma('busy_timeout = 5000'); db.exec(SCHEMA);
  if (seed) { const b = db.prepare('INSERT OR IGNORE INTO balances(pet_id, xp) VALUES (?, ?)'), r = db.prepare('INSERT OR IGNORE INTO ranks(pet_id, rank) VALUES (?, ?)'); for (const [p, xp, rank] of SEED) { b.run(p, xp); r.run(p, rank); } }
  return db;
}
function transact(db, ev, fail) {
  let admitted = false;
  const tx = db.transaction(() => {
    admitted = true;
    try { db.prepare('INSERT INTO events(event_key, pet_id, delta) VALUES (?, ?, ?)').run(ev.key, ev.pet, ev.delta); }
    catch (e) { if (!String(e.code || '').startsWith('SQLITE_CONSTRAINT')) throw e; const d = new Error('DUPLICATE_EVENT'); d.dup = true; throw d; }
    db.prepare('INSERT INTO ledger(event_key, pet_id, delta) VALUES (?, ?, ?)').run(ev.key, ev.pet, ev.delta);
    if (db.prepare('UPDATE balances SET xp = xp + ? WHERE pet_id = ?').run(ev.delta, ev.pet).changes !== 1) throw new Error('MISSING_BALANCE');
    if (fail) throw new Error('INJECTED_AFTER_BOTH_TABLES');
  });
  try { tx.immediate(); return { status: 'NEW', admitted }; }
  catch (e) { return (e && e.dup) ? { status: 'DUP', admitted } : { status: 'FAIL', admitted, error: String(e.message) }; }
}
function childMain(a) {
  const [mod, dir, canary, dbFile] = a, token = String(process.env.DSH_FIXTURE_TOKEN || '');
  if (token.length < 32) throw new Error('NO_TOKEN');
  const tmp = fs.realpathSync(os.tmpdir()), ds = fs.lstatSync(dir), up = fs.realpathSync(path.dirname(path.resolve(dir)));
  if (!ds.isDirectory() || ds.isSymbolicLink() || up !== tmp) throw new Error('DIR_UNSAFE');
  const cs = fs.lstatSync(canary);
  if (!cs.isFile() || cs.isSymbolicLink() || path.dirname(path.resolve(canary)) !== path.resolve(dir) || fs.readFileSync(canary, 'utf8') !== token) throw new Error('CANARY_INVALID');
  const dbPath = path.resolve(dbFile);
  if (path.dirname(dbPath) !== path.resolve(dir)) throw new Error('DB_OUTSIDE_DIR');
  if (fs.existsSync(dbPath)) { const s = fs.lstatSync(dbPath); if (!s.isFile() || s.isSymbolicLink()) throw new Error('DB_UNSAFE'); }
  const db = openDb(mod, dbPath, false), send = (m, cb) => process.send({ ...m, token }, cb);
  process.on('message', (m) => {
    if (!m || m.token !== token || m.kind !== 'dispatch') return;
    const out = transact(db, m.ev, !!m.fail); db.close();
    send({ kind: 'result', ...out }, () => process.exit(0));
  });
  send({ kind: 'ready' });
}
function spawnChild(env) {
  const c = spawn(process.execPath, [__filename, 'child', env.mod, env.dir, env.canary, env.db], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { SystemRoot: process.env.SystemRoot, windir: process.env.windir, PATH: process.env.PATH, TEMP: os.tmpdir(), TMP: os.tmpdir(), DSH_FIXTURE_TOKEN: env.token }, windowsHide: true });
  const h = { c, q: [], w: [], dead: null, err: '' }, fail = (e) => { h.dead = e; for (const x of h.w.splice(0)) { clearTimeout(x.t); x.j(e); } };
  c.stderr.on('data', (b) => { h.err = String(b).slice(0, 500); });
  c.on('message', (m) => {
    if (!m || m.token !== env.token) return;
    const i = h.w.findIndex((x) => x.kind === m.kind);
    if (i >= 0) { const x = h.w.splice(i, 1)[0]; clearTimeout(x.t); x.r(m); } else h.q.push(m);
  });
  c.on('exit', (code, sig) => fail(new Error(`CHILD_EXIT_${code}_${sig} ${h.err.trim()}`)));
  c.on('error', fail);
  h.send = (m) => { if (c.connected) c.send({ ...m, token: env.token }); };
  h.next = (kind, ms) => new Promise((r, j) => {
    const i = h.q.findIndex((m) => m.kind === kind);
    if (i >= 0) r(h.q.splice(i, 1)[0]);
    else if (h.dead) j(h.dead);
    else { const x = { kind, r, j, t: 0 }; x.t = setTimeout(() => { h.w.splice(h.w.indexOf(x), 1); j(new Error(`TIMEOUT_${kind}`)); }, ms); h.w.push(x); }
  });
  return h;
}
const reap = (h) => (h.c.exitCode !== null || h.dead) ? Promise.resolve() : new Promise((r) => { const t = setTimeout(() => h.c.kill('SIGKILL'), 2000); h.c.once('exit', () => { clearTimeout(t); r(); }); });
async function parentMain(mod) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-pve-txn-')), dbFile = path.join(dir, 'fixture.sqlite'), canary = path.join(dir, 'canary.txt');
  const token = crypto.randomBytes(32).toString('hex'), kids = [], env = { mod, dir, canary, db: dbFile, token };
  fs.writeFileSync(canary, token, { mode: 0o600, flag: 'wx' });
  openDb(mod, dbFile, true).close();
  const boot = () => { const h = spawnChild(env); kids.push(h); return h; };
  const run = async (ev, fail, n) => {
    const hs = Array.from({ length: n }, boot);
    await Promise.all(hs.map((h) => h.next('ready', 10000)));
    for (const h of hs) h.send({ kind: 'dispatch', ev, fail });
    const out = await Promise.all(hs.map((h) => h.next('result', 10000)));
    await Promise.all(hs.map(reap));
    return out;
  };
  const snap = () => {
    const d = new (require(mod))(dbFile, { readonly: true, timeout: 5000 });
    const r = d.prepare('SELECT (SELECT COUNT(*) FROM events WHERE event_key=?) ev1,(SELECT COUNT(*) FROM events WHERE event_key=?) ev2,(SELECT COUNT(*) FROM ledger WHERE event_key=?) led1,(SELECT COUNT(*) FROM ledger WHERE event_key=?) led2,(SELECT COUNT(*) FROM events) evAll,(SELECT COUNT(*) FROM ledger) ledAll,(SELECT xp FROM balances WHERE pet_id=?) alpha,(SELECT xp FROM balances WHERE pet_id=?) beta,(SELECT xp FROM balances WHERE pet_id=?) gamma,(SELECT rank FROM ranks WHERE pet_id=?) rnk').get(EV1.key, EV2.key, EV1.key, EV2.key, 'pet-alpha', 'pet-beta', 'pet-gamma', 'pet-gamma');
    d.close(); return r;
  };
  try {
    const [o1, o2] = await run(EV1, false, 2), s1 = snap();
    if (!(o1.admitted && o2.admitted && [o1.status, o2.status].sort().join() === 'DUP,NEW')) throw new Error('CONCURRENT_ADMISSION');
    if (!(s1.ev1 === 1 && s1.led1 === 1 && s1.evAll === 1 && s1.ledAll === 1 && s1.alpha === 17)) throw new Error('CONCURRENT_PERSIST');
    const [f] = await run(EV2, true, 1), s2 = snap();
    if (!(f.status === 'FAIL' && f.admitted && f.error === 'INJECTED_AFTER_BOTH_TABLES' && s2.ev2 === 0 && s2.led2 === 0 && s2.evAll === 1 && s2.ledAll === 1 && s2.beta === 10)) throw new Error('ROLLBACK_FAILED');
    const [r1] = await run(EV2, false, 1), s3 = snap();
    if (!(r1.status === 'NEW' && s3.beta === 17 && s3.ev2 === 1 && s3.led2 === 1 && s3.evAll === 2 && s3.ledAll === 2)) throw new Error('RETRY_FAILED');
    const [r2] = await run(EV2, false, 1), s4 = snap();
    if (!(r2.status === 'DUP' && s4.beta === 17 && s4.ev2 === 1 && s4.led2 === 1 && s4.evAll === 2 && s4.ledAll === 2)) throw new Error('REPLAY_FAILED');
    if (!(s4.gamma === 50 && s4.rnk === 4 && s4.alpha === 17)) throw new Error('UNRELATED_SIDE_EFFECT');
    console.log(JSON.stringify({ fixture: FIX, ok: true,
      concurrent: { admitted: o1.admitted + o2.admitted, NEW: 1, DUP: 1, events: s1.ev1, ledger: s1.led1 },
      rollback: { injected: true, events: s2.ev2, ledger: s2.led2, balance: s2.beta },
      retry: { status: r1.status, replay: r2.status, events: s4.ev2, balance: s4.beta },
      untouched: { gammaXp: s4.gamma, gammaRank: s4.rnk, alphaXp: s4.alpha, betaXp: s4.beta },
      totals: { events: s4.evAll, ledger: s4.ledAll, children: kids.length, tempDir: dir } }));
  } catch (e) {
    console.log(JSON.stringify({ fixture: FIX, ok: false, error: String(e.message), tempDir: dir })); process.exitCode = 1;
  } finally {
    for (const h of kids) if (h.c.exitCode === null) h.c.kill('SIGKILL');
    await Promise.all(kids.map(reap));
  }
}
async function main() {
  if (process.platform !== 'win32') throw new Error('Windows-only isolated test');
  if (process.argv[2] === 'child') return childMain(process.argv.slice(3));
  if (process.argv.length !== 2) throw new Error('USAGE: node scripts/qa/verify-pve-xp-transaction.cjs');
  await parentMain(require.resolve('better-sqlite3'));
}
main().catch((e) => { const m = String(e && e.message); if (process.argv[2] === 'child') { process.stderr.write('CHILD_ERROR ' + m + '\n'); process.exit(1); } console.log(JSON.stringify({ fixture: FIX, ok: false, error: m })); process.exitCode = 1; });
