import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const studentId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(v)
const setupProof = v => typeof v === 'string' && /^[A-Za-z0-9_-]{22}$/.test(v)
const ticketShape = v => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v)
const minutes = n => n * 60_000
const safePassword = v => typeof v === 'string' && [...v].length >= 12 && Buffer.byteLength(v) <= 128 &&
  !/^\s*$/.test(v) && !/^([\s\S])\1+$/.test(v) &&
  !/^(?:123456|password|qwerty|admin|letmein)[0-9!@#$%^&*]*$/i.test(v)
const keyFor = v => String(v ?? '').normalize('NFKC').replace(/\s+/g,'').toLowerCase()
const nicknameValue = v => typeof v === 'string' && v.length <= 48 ? v.normalize('NFKC').trim() : ''
const nicknameOk = v => /^[\p{L}][\p{L}\p{N}_-]{1,15}$/u.test(v)
const tokenHash = v => createHash('sha256').update(v).digest('hex')
const kdf = (value, salt) => scryptSync(value, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
const makeHash = value => {
  const salt = randomBytes(32)
  return 'scrypt1$' + salt.toString('hex') + '$' + kdf(value,salt).toString('hex')
}
function compare(value, encoded) {
  const m = /^scrypt1\$([a-f0-9]{64})\$([a-f0-9]{128})$/.exec(encoded ?? '')
  const salt = Buffer.from(m?.[1] ?? '0'.repeat(64), 'hex')
  const key = kdf(value,salt)
  return !!m && timingSafeEqual(key,Buffer.from(m[2],'hex'))
}
const invalid = () => ({ status: 401, code: 'INVALID_SIGN_IN' })

// Candidate only; no HTTP route or schema mount in the release app.
export function openStudentActivation(db, { enabled = false, clock = Date.now, initializeProfiles = () => {}, authorizeReissue = () => false, appendReissueAudit, findGradeIdentity } = {}) {
  if (enabled !== true) throw Error('Student activation candidate disabled')
  if (!db || typeof clock !== 'function' || typeof initializeProfiles !== 'function') throw Error('Student activation configuration required')
  db.exec(`CREATE TABLE IF NOT EXISTS student_login_credentials (
    user_id TEXT PRIMARY KEY REFERENCES users(id), password_verifier TEXT, setup_verifier TEXT,
    setup_expires INTEGER, ticket_hash TEXT UNIQUE, ticket_expires INTEGER,
    failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
    nickname TEXT, nickname_key TEXT UNIQUE,
    CHECK ((password_verifier IS NULL AND nickname IS NULL AND nickname_key IS NULL) OR
           (password_verifier IS NOT NULL AND nickname IS NOT NULL AND nickname_key IS NOT NULL)),
    CONSTRAINT verifier_state CHECK (
      (password_verifier IS NULL AND setup_verifier IS NOT NULL AND setup_expires IS NOT NULL)
      OR (password_verifier IS NOT NULL AND setup_verifier IS NULL AND setup_expires IS NULL)
    )
  )`)
  if(findGradeIdentity!==undefined && typeof findGradeIdentity!=='function') throw Error('Trusted grade lookup required')
  const identity = findGradeIdentity ? null : db.prepare(`SELECT u.id FROM users u
    JOIN students s ON s.student_no=u.username JOIN classes c ON c.id=s.class_id
    WHERE u.username=? AND u.role='student' AND COALESCE(u.is_guest,0)=0 AND u.class_id_ref=c.id LIMIT 2`)
  const secret = db.prepare('SELECT * FROM student_login_credentials WHERE user_id=?')
  const enroll = db.prepare('INSERT INTO student_login_credentials (user_id,setup_verifier,setup_expires) VALUES (?,?,?)')
  const rotatePending = db.prepare(`UPDATE student_login_credentials SET setup_verifier=?,setup_expires=?,ticket_hash=NULL,ticket_expires=NULL
    WHERE user_id=? AND password_verifier IS NULL AND setup_verifier IS NOT NULL`)
  const disable = db.prepare('SELECT 1 FROM users WHERE username=?')
  const failed = db.prepare('UPDATE student_login_credentials SET failures=?,locked_until=? WHERE user_id=?')
  const ticket = db.prepare('UPDATE student_login_credentials SET ticket_hash=?,ticket_expires=?,failures=0,locked_until=0 WHERE user_id=?')
  const byTicket = db.prepare('SELECT * FROM student_login_credentials WHERE ticket_hash=? AND ticket_expires>? AND password_verifier IS NULL')
  const nicknameTaken = db.prepare('SELECT 1 FROM student_login_credentials WHERE nickname_key=?')
  const rosterNames = db.prepare('SELECT name,name_en FROM students')
  const username = db.prepare('SELECT username FROM users WHERE id=?').pluck()
  const finish = db.prepare(`UPDATE student_login_credentials SET password_verifier=?,nickname=?,nickname_key=?,setup_verifier=NULL,
    setup_expires=NULL,ticket_hash=NULL,ticket_expires=NULL,failures=0,locked_until=0
    WHERE user_id=? AND ticket_hash=?`)
  function match(no) {
    const rows = findGradeIdentity ? findGradeIdentity(no) : identity.all(no)
    return rows.length === 1 && !disable.get('stu_'+no) &&
      (!no.startsWith('stu_') || !disable.get(no.slice(4))) ? rows[0].id : null
  }
  const now = () => {
    const value = clock()
    if (!Number.isSafeInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER - minutes(1500)) throw Error('Invalid activation time')
    return value
  }
  const prepare = db.transaction((numbers, preview) => {
    if (!Array.isArray(numbers) || !numbers.length || numbers.length > 500 || !numbers.every(studentId)) throw Error('Invalid roster input')
    const ids = [...new Set(numbers)]
    const create = []
    const counts = { provided: numbers.length, distinct: ids.length, repeats: numbers.length - ids.length,
      matched:0, unmatched:0, alreadyEnrolled:0, ready:0 }
    for (const no of ids) {
      const user = match(no)
      if (!user) { counts.unmatched++; continue }
      counts.matched++
      if (secret.get(user)) { counts.alreadyEnrolled++; continue }
      create.push({ studentNo:no, user })
    }
    counts.ready = create.length
    if (preview || counts.unmatched || counts.repeats) return { counts, issued:[] }
    const stamp = now()
    return {
      counts,
      issued: create.map(({studentNo,user}) => {
        const code = randomBytes(16).toString('base64url')
        enroll.run(user,makeHash(code),stamp+minutes(1440))
        // Return once to the approved local handout caller. Never persist the plaintext.
        return { studentNo, code, expiresAt:stamp+minutes(1440) }
      }),
    }
  })
  // No caller is authorized unless a trusted synchronous staff-scope checker is supplied.
  if (appendReissueAudit !== undefined && typeof appendReissueAudit !== 'function') throw Error('Invalid reissue audit writer')
  const reissue = db.transaction((staffId, no) => {
    if (typeof staffId !== 'string' || !staffId || !studentId(no)) return invalid()
    const user = match(no)
    if (!user) return invalid()
    const stamp = now()
    const record = outcome => {
      if (appendReissueAudit && appendReissueAudit({ staffId, subjectId: user, atUtcMs: stamp, outcome }) !== true)
        throw Error('Reissue audit unavailable')
    }
    const denied = () => { record('denied'); return invalid() }
    if (authorizeReissue(staffId, user) !== true) return denied()
    const row = secret.get(user)
    if (!row || row.password_verifier !== null || !row.setup_verifier) return denied()
    const code = randomBytes(16).toString('base64url')
    const expiresAt = stamp + minutes(1440)
    if (rotatePending.run(makeHash(code), expiresAt, user).changes !== 1) return invalid()
    record('issued')
    return { status: 200, code: 'CODE_REISSUED', setupCode: code, expiresAt }
  })
  const signIn = db.transaction((no, proof) => {
    if (!studentId(no) || typeof proof !== 'string' || !proof || Buffer.byteLength(proof)>128) return invalid()
    const stamp = now()
    const user = match(no)
    const row = user && secret.get(user)
    if (row?.locked_until > stamp) return invalid()
    const valid = compare(proof,row?.password_verifier ?? row?.setup_verifier)
    if (!row || !valid || (!row.password_verifier && (!setupProof(proof) || row.setup_expires <= stamp))) {
      if (row) {
        const count = row.locked_until !== 0 ? 1 : row.failures + 1
        failed.run(count,count >= 5 ? stamp+minutes(10) : 0,user)
      }
      return invalid()
    }
    if (row.password_verifier) {
      failed.run(0,0,user)
      return { status:200, code:'SIGNED_IN', userId:user, nickname:row.nickname }
    }
    const activation = randomBytes(32).toString('base64url')
    ticket.run(tokenHash(activation),Math.min(stamp+minutes(10),row.setup_expires),user)
    // No identity or regular session token is issued at this stage.
    return { status:200, code:'PASSWORD_CHANGE_REQUIRED', activation }
  })
  const rotate = db.prepare('UPDATE student_login_credentials SET password_verifier=?,failures=0,locked_until=0 WHERE user_id=? AND password_verifier IS NOT NULL')
  const changePassword = (id, current, next) => {
    const no=username.get(id)
    if (!no || match(no)!==id || typeof current!=='string' || !current || Buffer.byteLength(current)>128) return invalid()
    const row=secret.get(id), stamp=now()
    if (!row?.password_verifier || row.locked_until>stamp) return invalid()
    if (!compare(current,row.password_verifier)) {
      const count=row.locked_until!==0 ? 1 : row.failures+1
      failed.run(count,count>=5 ? stamp+minutes(10) : 0,id)
      return invalid()
    }
    if (!safePassword(next) || next===no || next===current) return {status:400,code:'WEAK_PASSWORD'}
    if (rotate.run(makeHash(next),id).changes!==1) return invalid()
    return {status:204}
  }
  const change = db.transaction((activation, password, chosenNickname) => {
    if (!ticketShape(activation)) return invalid()
    const digest = tokenHash(activation)
    const stamp = now()
    const row = byTicket.get(digest,stamp)
    if (!row || match(username.get(row.user_id)) !== row.user_id) return invalid()
    if (!safePassword(password)) return { status:400, code:'WEAK_PASSWORD' }
    if (password === username.get(row.user_id) || compare(password,row.setup_verifier)) return { status:400, code:'WEAK_PASSWORD' }
    const nickname=nicknameValue(chosenNickname), key=keyFor(nickname)
    if(!nicknameOk(nickname)) return {status:400,code:'INVALID_NICKNAME'}
    if(nicknameTaken.get(key)||rosterNames.all().some(r=>[r.name,r.name_en].some(real=>real&&keyFor(real)===key)))
      return {status:409,code:'NICKNAME_UNAVAILABLE'}
    const result = finish.run(makeHash(password),nickname,key,row.user_id,digest)
    if (result.changes !== 1) return invalid()
    initializeProfiles(row.user_id, stamp)
    return { status:200, code:'SIGNED_IN',userId:row.user_id,nickname }
  })
  return { prepare: (numbers,{ preview = true } = {}) => prepare.immediate(numbers,preview),
    changePassword,
    reissue:(staffId,no)=>reissue.immediate(staffId,no),
    signIn:(no,proof)=>signIn.immediate(no,proof), change:(activation,password,nickname)=>change.immediate(activation,password,nickname),
    publicName:(id)=>{const no=username.get(id);const name=no&&match(no)===id?secret.get(id)?.nickname:null;return name?{nickname:name}:null} }
}
