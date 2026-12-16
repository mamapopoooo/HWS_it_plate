import { randomUUID } from 'node:crypto'
import { HUMAN_PVP_MAP_V3 } from './six-human-pvp-map.mjs'
import { selectDeadlineMirror } from './six-human-ranked-mirror.mjs'

const id = v => typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v
const roster = a => Array.isArray(a) && a.length === 3 && new Set(a).size === 3 && a.every(id)
const error = code => ({ ok: false, code })
const expiredNoticeMs = 120000 // Keep a short reason across refresh or a gateway restart, not a waiting ticket.
const bands = new Set(['BRONZE','SILVER','GOLD','PLATINUM','DIAMOND','MASTER'])

// The host supplies an authenticated account and a current server-owned admission lookup.
// Nothing from this internal queue is an HTTP route or an award.
export function createHumanPvpQueue(db, { lookup, clock = Date.now, scoreWindow = 80, fallback = null, deadlineMirror = null, maxWaitMs = deadlineMirror?.waitMs ?? (deadlineMirror ? 30000 : 120000) } = {}) {
  if (typeof lookup !== 'function' || !Number.isSafeInteger(scoreWindow) || scoreWindow < 0 || scoreWindow > 200 ||
      !Number.isSafeInteger(maxWaitMs) || maxWaitMs < 1000 || maxWaitMs > 600000) throw Error('Invalid queue settings')
  if(deadlineMirror&&(fallback||![20000,30000].includes(maxWaitMs)||typeof deadlineMirror.select!=='function'))
    throw Error('Invalid deadline mirror settings')
  if(fallback&&(!Number.isSafeInteger(fallback.afterMs)||fallback.afterMs<500||fallback.afterMs>=maxWaitMs||typeof fallback.select!=='function'))
    throw Error('Invalid fallback settings')
  db.exec(`
    CREATE TABLE IF NOT EXISTS six_human_queue (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      account TEXT NOT NULL UNIQUE, team TEXT NOT NULL, expires INTEGER NOT NULL,
      battle TEXT, side TEXT
    );
    CREATE TABLE IF NOT EXISTS six_human_admission (
      battle TEXT PRIMARY KEY, started INTEGER NOT NULL, room TEXT NOT NULL
    );
  `)
  db.transaction(() => {
    if (!db.prepare('PRAGMA table_info(six_human_queue)').all().some(c=>c.name==='season'))
      db.exec('ALTER TABLE six_human_queue ADD COLUMN season TEXT')
  }).immediate()
  const get = db.prepare('SELECT * FROM six_human_queue WHERE account=?')
  const put = db.prepare('INSERT INTO six_human_queue(account,team,expires,side,season) VALUES(?,?,?,?,?)')
  const remove = db.prepare('DELETE FROM six_human_queue WHERE account=? AND battle IS NULL')
  const update = db.prepare('UPDATE six_human_queue SET battle=?,side=? WHERE account=? AND battle IS NULL')
  const candidates = db.prepare('SELECT * FROM six_human_queue WHERE battle IS NULL AND account<>? AND expires>? ORDER BY sequence')
  const prune = db.prepare("DELETE FROM six_human_queue WHERE battle IS NULL AND expires<=? AND (side IS NULL OR side!='mirror-pending')")
  const markNoMirror = db.prepare("UPDATE six_human_queue SET side='mirror-no-match' WHERE account=? AND battle IS NULL AND side='mirror-pending'")
  const putAdmission = db.prepare('INSERT INTO six_human_admission VALUES(?,?,?)')
  const find = db.prepare('SELECT room FROM six_human_admission WHERE battle=?')
  const active = db.prepare('SELECT DISTINCT battle FROM six_human_queue WHERE battle IS NOT NULL ORDER BY battle')
  const finish = db.prepare('DELETE FROM six_human_queue WHERE battle=?')
  const finishActor = db.prepare('DELETE FROM six_human_queue WHERE account=? AND battle=?')
  const safeNow = () => {
    const now = clock()
    if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(now + maxWaitMs)) throw Error('Invalid queue clock')
    return now
  }
  const live = (account, team) => {
    const p = lookup(account, team)
    if (!p || !id(p.season) || !id(p.ruleVersion) || !bands.has(p.band) || !Number.isSafeInteger(p.rank) || p.rank < 0 ||
        !Array.isArray(p.pets) || p.pets.length !== 3 ||
        !p.pets.every((pet,i) => pet?.id === team[i] && id(pet.template) && id(pet.profileVersion))) return null
    // Copy at intake; one player's later configuration cannot mutate a recorded match.
    return { season:p.season, ruleVersion:p.ruleVersion, band:p.band, rank:p.rank, pets:JSON.parse(JSON.stringify(p.pets)) }
  }
  const view = row => {
    if (!row.battle) return {ok:true,status:'waiting',expiresAt:row.expires}
    const room=JSON.parse(find.get(row.battle).room)
    return {ok:true,status:'matched',battleId:row.battle,side:row.side,
      ...(room.opponentKind==='ranked-ai'?{opponentKind:'ranked-ai'}:{})}
  }
  const matchHuman = (account,profile,now) => {
    for (const other of candidates.all(account,now)) {
      const opponent = live(other.account, JSON.parse(other.team))
      if (!opponent || other.season!==opponent.season) { remove.run(other.account); continue }
      if (profile.season !== opponent.season || profile.ruleVersion !== opponent.ruleVersion ||
          profile.band !== opponent.band || Math.abs(profile.rank - opponent.rank) > scoreWindow ||
          new Set([...profile.pets,...opponent.pets].map(p=>p.id)).size !== 6) continue
      const battleId = randomUUID()
      const pick = (account, p) => ({ account, pets:p.pets, role:'human', rank:p.rank })
      const room = { battleId, season:profile.season, band:profile.band, ruleVersion:profile.ruleVersion,
        player:pick(other.account, opponent), enemy:pick(account, profile) }
      putAdmission.run(battleId, now, JSON.stringify({...room,mapVersion:HUMAN_PVP_MAP_V3}))
      update.run(battleId,'player',other.account)
      update.run(battleId,'enemy',account)
      return view(get.get(account))
    }
    return null
  }
  const enqueue = db.transaction((account, team) => {
    const now=safeNow()
    prune.run(now-expiredNoticeMs)
    let current = get.get(account)
    if (current&&!current.battle&&current.expires<=now) {
      if (current.side==='mirror-pending'&&deadlineMirror) return settleLocked(account,now)
      remove.run(account);current=null
    }
    if (current?.battle) return view(current)
    const profile = live(account, team)
    if (!profile) { remove.run(account); return error('ADMISSION_UNAVAILABLE') }
    if (current && current.season!==profile.season) { remove.run(account); return error('SEASON_CHANGED') }
    const serialized = JSON.stringify(team)
    if (current && current.team !== serialized) return error('CANCEL_BEFORE_CHANGING_TEAM')
    if (!current) {
      put.run(account, serialized, now + maxWaitMs,deadlineMirror?'mirror-pending':null, profile.season)
      current = get.get(account)
    }
    return matchHuman(account,profile,now) || view(current)
  })
  // Trusted scheduler shares the IMMEDIATE write lock with join and cancel.
  const settleLocked = (account,now) => {
    const current=get.get(account)
    if(!current)return {ok:true,status:'idle'}
    if(current.battle)return view(current)
    const atMirror = !!deadlineMirror && current.side==='mirror-pending' && current.expires<=now
    if(current.side==='mirror-no-match')return {ok:true,status:'no-match',reason:'NO_EQUIVALENT_AI'}
    if(current.expires<=now&&!atMirror)return {ok:true,status:'no-match',reason:'QUEUE_EXPIRED'}
    const profile=live(account,JSON.parse(current.team))
    if(!profile){remove.run(account);return error('ADMISSION_UNAVAILABLE')}
    if(current.season!==profile.season){remove.run(account);return error('SEASON_CHANGED')}
    const human=atMirror?null:matchHuman(account,profile,now)
    if(human)return human
    if(!atMirror&&(!fallback||now<=current.expires-maxWaitMs+fallback.afterMs))return view(current)
    if(!atMirror&&fallback.eligible&&!fallback.eligible(profile,scoreWindow))return view(current)
    const bot=atMirror?selectDeadlineMirror(deadlineMirror.select,profile,scoreWindow):fallback.select(profile,scoreWindow)
    if(!bot||bot.kind!=='ranked-ai'||!id(bot.profileId)||bot.season!==profile.season||
       bot.ruleVersion!==profile.ruleVersion||bot.band!==profile.band||
       !Number.isSafeInteger(bot.rank)||bot.rank<0||Math.abs(bot.rank-profile.rank)>scoreWindow||
       !Array.isArray(bot.pets)||bot.pets.length!==3||!bot.pets.every(p=>id(p?.id)&&id(p.template)&&id(p.profileVersion))||
       new Set([...bot.pets,...profile.pets].map(p=>p.id)).size!==6) {
      if(atMirror){markNoMirror.run(account);return {ok:true,status:'no-match',reason:'NO_EQUIVALENT_AI'}}
      return {ok:true,status:'no-match',reason:'NO_EQUIVALENT_AI',expiresAt:current.expires}
    }
    const battleId=randomUUID()
    const room={battleId,season:profile.season,band:profile.band,ruleVersion:profile.ruleVersion,
      opponentKind:'ranked-ai',...(atMirror?{mirror:true}:{}),settlement:'disabled',rewardEnabled:false,
      player:{account,pets:profile.pets,role:'human',rank:profile.rank},enemy:{role:'ranked-ai',profileId:bot.profileId,pets:bot.pets,rank:bot.rank}}
    putAdmission.run(battleId,now,JSON.stringify({...room,mapVersion:HUMAN_PVP_MAP_V3}))
    update.run(battleId,'player',account)
    return view(get.get(account))
  }
  const settle=db.transaction(account=>settleLocked(account,safeNow()))

  const cancel = db.transaction(account => {
    if (get.get(account)?.battle) return error('MATCH_ALREADY_STARTED')
    remove.run(account)
    return { ok:true, status:'idle' }
  })
  return {
    join(account, message) {
      if (!id(account)) return error('LOGIN_REQUIRED')
      if (!message || typeof message !== 'object' || Array.isArray(message) ||
          Object.keys(message).length !== 1 || !Object.hasOwn(message,'teamPetIds') || !roster(message.teamPetIds))
        return error('INVALID_TEAM')
      return enqueue.immediate(account, message.teamPetIds)
    },
    status(account) {
      if (!id(account)) return error('LOGIN_REQUIRED')
      const row = get.get(account)
      if (!row) return { ok:true, status:'idle' }
      const now=safeNow()
      if(row.battle)return view(row)
      const profile=live(account,JSON.parse(row.team))
      if(!profile)return {ok:true,status:'idle',reason:'ADMISSION_UNAVAILABLE'}
      if(row.season!==profile.season)return {ok:true,status:'idle',reason:'SEASON_CHANGED'}
      if(row.expires>now||(deadlineMirror&&row.side==='mirror-pending'))return view(row)
      if(deadlineMirror&&row.side==='mirror-no-match'&&now-row.expires<expiredNoticeMs)
        return {ok:true,status:'idle',reason:'NO_EQUIVALENT_AI'}
      return {ok:true,status:'idle',...(now-row.expires<expiredNoticeMs?{reason:'QUEUE_EXPIRED'}:{})}
    },
    cancel(account) {
      if (!id(account)) return error('LOGIN_REQUIRED')
      return cancel.immediate(account)
    },
    ...((fallback||deadlineMirror)?{settle(account){return id(account)?settle.immediate(account):error('LOGIN_REQUIRED')}}:{}),
    activeBattles() { return active.pluck().all() },
    waitingEntries() { return db.prepare("SELECT account,expires AS expiresAt FROM six_human_queue WHERE battle IS NULL AND (expires>? OR (? AND side='mirror-pending'))").all(safeNow(),Number(!!deadlineMirror)) },
    // Only trusted round hosting may load admissions; never return this through a client route.
    loadAdmission(battleId) { const row = find.get(battleId); return row ? JSON.parse(row.room) : null },
    // Trusted terminal callback only, releases both queues without deleting the admission evidence.
    release(battleId) { return finish.run(battleId).changes },
    // Trusted host supplies an already finished room; release only the caller's binding.
    releaseActor(account,battleId) {
      return id(account)&&id(battleId) ? finishActor.run(account,battleId).changes : 0
    },
  }
}
