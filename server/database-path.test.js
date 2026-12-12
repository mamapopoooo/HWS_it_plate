// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../', import.meta.url))
const probe = `
  const {db,initDb} = await import('./server/db.js');
  initDb();
  const result = {name:db.name, count:db.prepare('SELECT COUNT(*) AS n FROM students').get().n};
  db.close(); console.log(JSON.stringify(result));
`
function run(dbPath) {
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probe], {
    cwd: repo, env: { ...process.env, PET_GARDEN_DB: dbPath }, encoding: 'utf8',
  }).trim().split('\n').at(-1))
}
describe('测试数据库路径隔离', () => {
  it('显式临时路径只创建临时库，不触碰工作区默认库', () => {
    const directory = mkdtempSync(join(tmpdir(), 'codex-db-isolation-'))
    const target = join(directory, 'sandbox.db')
    const defaultPath = join(repo, 'server', 'pet-garden.db')
    const existed = existsSync(defaultPath)
    try {
      expect(run(target)).toEqual({ name: resolve(target), count: 0 })
      expect(existsSync(target)).toBe(true)
      expect(existsSync(defaultPath)).toBe(existed)
    } finally {
      // 只清理由本用例创建、且确认为系统临时目录直属子目录的沙箱。
      if (dirname(directory) !== resolve(tmpdir())) throw new Error('临时目录越界')
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it('支持明确的内存库配置', () => {
    expect(run(':memory:')).toEqual({ name: ':memory:', count: 0 })
  })
  it('可从活跃 WAL 库的完整快照恢复积分、档案与皮肤，不碰源库', () => {
    const directory = mkdtempSync(join(tmpdir(), 'mojing-db-recovery-'))
    const target = join(directory, 'synthetic.db')
    const snapshot = join(directory, 'snapshot.db')
    const restore = join(directory, 'restored.db')
    const exercise = `
      import Database from 'better-sqlite3';
      import { copyFileSync, constants } from 'node:fs';
      const [snapshot, restore] = process.argv.slice(1);
      const {db,initDb} = await import('./server/db.js');
      const {migrateV2} = await import('./server/game/migrate-v2.js');
      const {migrateV3} = await import('./server/game/migrate-v3.js');
      const {migrateRoster} = await import('./server/game/migrate-roster.js');
      initDb(); migrateV2(); migrateV3(); migrateRoster();
      const journal = db.pragma('journal_mode = WAL', {simple:true});
      db.pragma('wal_autocheckpoint = 0');
      const points = conn => conn.prepare("SELECT game_points FROM users WHERE id='qa-user'").pluck().get();
      db.transaction(() => {
        db.exec("INSERT INTO users(id,username,password_hash,role,game_points) VALUES('qa-user','qa-test-user','', 'student',300)");
        db.exec("INSERT INTO game_points_records(id,user_id,amount) VALUES('qa-points','qa-user',300)");
        db.exec("INSERT INTO character_skins(id,name,theme,gender) VALUES('qa-skin','Test skin','test','male')");
        db.exec("INSERT INTO characters(id,user_id,current_skin_id,title) VALUES('qa-character','qa-user','qa-skin','Test title')");
        db.exec("INSERT INTO player_character_skins(id,user_id,skin_id) VALUES('qa-owned','qa-user','qa-skin')");
      })();
      const count = db.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get();
      await db.backup(snapshot);
      db.transaction(() => {
        db.exec("UPDATE users SET game_points=515 WHERE id='qa-user'");
        db.exec("INSERT INTO game_points_records(id,user_id,amount) VALUES('qa-later','qa-user',215)");
      })();
      copyFileSync(snapshot,restore,constants.COPYFILE_EXCL);
      const check = new Database(restore,{fileMustExist:true});
      const restored = {
        integrity: check.pragma('integrity_check', {simple:true}),
        foreignKeys: check.pragma('foreign_key_check'),
        points: points(check),
        ledger: check.prepare('SELECT SUM(amount) FROM game_points_records').pluck().get(),
        appearance: check.prepare("SELECT current_skin_id AS skin,title FROM characters WHERE user_id='qa-user'").get(),
        skinOwned: check.prepare('SELECT skin_id FROM player_character_skins').pluck().get(),
        migrations: check.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get(),
      };
      check.close(); db.close();
      console.log(JSON.stringify({ journal, count, sourcePoints:points(new Database(process.env.PET_GARDEN_DB,{readonly:true})), restored }));
    `
    try {
      const output = execFileSync(process.execPath, ['--input-type=module', '-e', exercise, snapshot, restore], {
        cwd: repo, env: { ...process.env, PET_GARDEN_DB: target }, encoding: 'utf8', timeout: 15000,
      })
      const result = JSON.parse(output.trim().split('\n').at(-1))
      expect(result.count).toBeGreaterThan(0)
      expect(result).toMatchObject({
        journal: 'wal', sourcePoints: 515,
        restored: { integrity: 'ok', foreignKeys: [], points: 300, ledger: 300,
          appearance: { skin: 'qa-skin', title: 'Test title' }, skinOwned: 'qa-skin', migrations: result.count },
      })
    } finally {
      if (dirname(resolve(directory)) !== resolve(tmpdir())) throw new Error('临时目录越界')
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
