/**
 * 数据对接层（adapter）
 *
 * 页面只调这里的函数，不直接摸 axios、也不自己写 DEMO_*。
 * 只读接口可回落占位；正式消费、名单修改/删除失败必须上抛，禁止本地伪造成功。
 * 所以 Qoder 的 /api/v2 就绪后，前端不需要改任何页面，刷新即生效。
 *
 * 端点前缀：/api + /v2/*（见 00-总纲 §12），与 src/api/v3.ts 的 /api/v3 同源。
 */
import { reactive } from 'vue'
// 名单写请求保持失败上抛；供页面通过统一 adapter 入口接入。
export * from './roster'
import { useAuth } from '@/composables/useAuth'
import { EVENTS } from '@/config/contentConfig'
import type { EventDef } from '@/config/contentConfig'
import {
  DEMO_ACHIEVEMENTS,
  DEMO_CHARACTER,
  DEMO_CLASSES,
  DEMO_EVALUATIONS,
  DEMO_OPPONENT,
  DEMO_OWNED,
  DEMO_PROFILE,
  DEMO_QUESTS,
  DEMO_RANK,
  DEMO_STUDENTS,
  DEMO_SUBMISSIONS,
} from './demo'
import type {
  AchievementState,
  BattleReport,
  CharacterState,
  ClassRow,
  CustomPetSubmission,
  EvaluationRow,
  GachaDrawn,
  GachaReceipt,
  Gender,
  ImportRow,
  Opponent,
  OwnedMap,
  PointsRecord,
  Profile,
  QuestProgress,
  RankRow,
  TeacherStudent,
  Wallet,
} from './types'

const { api } = useAuth()

/** 接口超时：课堂网络差时别让页面卡住，1.5s 内没响应就走占位 */
const TIMEOUT = 1500

/** 统计「这一屏数据有多少来自真接口」，方便在界面上做数据来源标识 */
export const dataStats = reactive({ live: 0, mock: 0 })

function ok<T>(value: T): T {
  dataStats.live += 1
  return value
}

function mock<T>(value: T): T {
  dataStats.mock += 1
  return value
}

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null

const asArray = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : null)

const num = (v: unknown, def = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : def)
const str = (v: unknown, def = ''): string => (typeof v === 'string' ? v : def)

async function tryGet<T>(url: string, pick: (data: unknown) => T | null, fallback: T): Promise<T> {
  try {
    const res = await api.get(url, { timeout: TIMEOUT })
    const value = pick(res.data)
    if (value !== null) return ok(value)
  } catch (err) {
    // 回落是设计，但静默回落会长期掩盖前缀/路由错误（曾因此全站跑占位数据）。
    console.warn(`[adapter] GET ${url} 未取到真实数据，回落占位：`, err)
  }
  return mock(fallback)
}

async function trySend<T>(
  method: 'post' | 'put',
  url: string,
  body: unknown,
  pick: (data: unknown) => T | null,
  fallback: T
): Promise<T> {
  try {
    const res = method === 'put'
      ? await api.put(url, body, { timeout: TIMEOUT })
      : await api.post(url, body, { timeout: TIMEOUT })
    const value = pick(res.data)
    if (value !== null) return ok(value)
  } catch (err) {
    console.warn(`[adapter] ${method.toUpperCase()} ${url} 未取到真实数据，回落占位：`, err)
  }
  return mock(fallback)
}

async function tryPost<T>(url: string, body: unknown, pick: (data: unknown) => T | null, fallback: T): Promise<T> {
  return trySend('post', url, body, pick, fallback)
}

/* ---------------- 档案与钱包 ---------------- */

function pickProfile(data: unknown): Profile | null {
  const t = asRecord(asRecord(data)?.trainer)
  if (!t) return null
  const realName = str(t.real_name, '')
  // 角色昵称来自 characters；没建角色时只显示真名，不能再拿真名顶两个位置（曾渲染成「张三 · 张三」）
  const nickname = str(t.character_nickname, '')
  const rosterGender = str(t.roster_gender, '')
  return {
    userId: str(t.user_id),
    displayName: nickname && nickname !== realName ? `${nickname} · ${realName}` : realName || nickname || '同学们',
    nickname: nickname || realName || '同学们',
    realName,
    grade: num(t.grade, 6) === 7 ? 7 : 6,
    className: str(t.class_name, ''),
    realm: str(t.title, '练气'),
    title: str(t.title, ''),
    trainerLevel: num(t.level, 1),
    points: num(t.game_points),
    // 只认服务端累计积分；缺失时置 -1 表示"未接入"，绝不拿余额顶替（消费会降境界）
    lifetimePoints: num(t.lifetime_points, num(t.total_points, -1)),
    todayPoints: num(t.today_points),
    duelsToday: num(t.today_battles),
    shards: num(t.fragment_total, num(t.fragments)),
    gender: (rosterGender ? rosterGender === '男' : str(t.gender, '') === 'male') ? 'male' : 'female',
  }
}

export async function fetchProfile(): Promise<Profile> {
  return tryGet('/v2/trainer/me', pickProfile, DEMO_PROFILE)
}

export async function fetchWallet(): Promise<Wallet> {
  const profile = await fetchProfile()
  return { points: profile.points, shards: profile.shards }
}

/** 消费页的钱包与价格必须来自实际账号，失败上抛，禁止演示回落。 */
export async function fetchGachaWallet(): Promise<Wallet & { prices: { single: number; ten: number } }> {
  const data = asRecord((await api.get('/v2/wallet', { timeout: TIMEOUT })).data)
  const prices = asRecord(data?.prices)
  const valid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
  if (!data || !prices || !valid(data.points) || !valid(data.shards) || !valid(prices.single) || !valid(prices.ten)) {
    throw new Error('钱包或价目未确认，请刷新后重试')
  }
  return { points: data.points, shards: data.shards, prices: { single: prices.single, ten: prices.ten } }
}

/* ---------------- 宠物与图鉴 ---------------- */

function pickOwned(data: unknown): OwnedMap | null {
  const pets = asArray(asRecord(data)?.pets)
  if (!pets) return null
  const map: OwnedMap = {}
  for (const raw of pets) {
    const p = asRecord(raw)
    if (!p) continue
    const id = str(p.templateId, str(p.template_id, str(p.id)))
    if (id) map[id] = num(p.level, 1)
  }
  return map
}

export async function fetchOwned(): Promise<OwnedMap> {
  return tryGet('/v2/pets/my', pickOwned, DEMO_OWNED)
}

export interface TitleStatus {
  titles: Array<{ id: string; name: string; source: string; require: string | number; desc: string; unlocked: boolean }>
  unlocked: string[]
  current: string
  level: number
  realmKey: string
  lifetimePoints: number
  gacha: { pulls: number; firstTier3At: number; tier3Count: number }
}

/** 称号状态（服务端权威：成就类解锁、防刷校验都以服务端为准） */
export async function fetchTitleStatus(): Promise<TitleStatus | null> {
  try {
    const { data } = await api.get('/v2/trainer/titles', { timeout: TIMEOUT })
    const row = asRecord(data)
    const list = asArray(row?.titles)
    if (!row || !list) return null
    return {
      titles: list.map((raw) => {
        const t = asRecord(raw) ?? {}
        return {
          id: str(t.id),
          name: str(t.name),
          source: str(t.source),
          require: (t.require as string | number) ?? '',
          desc: str(t.desc),
          unlocked: t.unlocked === true,
        }
      }),
      unlocked: (asArray(row.unlocked) ?? []).map((x) => str(x)),
      current: str(row.current, ''),
      level: num(row.level, 1),
      realmKey: str(row.realmKey, 'lianqi'),
      lifetimePoints: num(row.lifetimePoints),
      gacha: {
        pulls: num(asRecord(row.gacha)?.pulls),
        firstTier3At: num(asRecord(row.gacha)?.firstTier3At),
        tier3Count: num(asRecord(row.gacha)?.tier3Count),
      },
    }
  } catch {
    return null
  }
}

/** 保存佩戴称号；空串表示回到默认称号 */
export async function saveTitle(title: string): Promise<boolean> {
  try {
    const { data } = await api.post('/v2/trainer/update-title', { title }, { timeout: TIMEOUT })
    return data?.success === true
  } catch {
    return false
  }
}

/* ---------------- 任务 / 成就 ---------------- */

function pickQuests(data: unknown): QuestProgress[] | null {
  const rows = asArray(asRecord(data)?.progress)
  if (!rows) return null
  return rows.map((raw) => {
    const q = asRecord(raw) ?? {}
    return {
      questId: str(q.quest_id, str(q.questId)),
      progress: num(q.progress),
      claimed: Boolean(q.claimed),
    }
  })
}

export async function fetchQuests(): Promise<QuestProgress[]> {
  return tryGet('/v2/quests/daily', pickQuests, DEMO_QUESTS)
}

export async function claimQuest(questId: string): Promise<{ ok: boolean; points: number }> {
  return tryPost(
    `/v2/quests/${questId}/claim`,
    {},
    (data) => {
      const t = asRecord(data)
      if (!t) return null
      return { ok: Boolean(t.success ?? true), points: num(t.reward_points) }
    },
    { ok: false, points: 0 },
  )
}

function pickAchievements(data: unknown): AchievementState[] | null {
  const rows = asArray(asRecord(data)?.achievements)
  if (!rows) return null
  return rows.map((raw) => {
    const a = asRecord(raw) ?? {}
    return {
      achievementId: str(a.id, str(a.achievement_id)),
      unlocked: Boolean(a.unlocked),
      progress: num(a.progress),
    }
  })
}

export async function fetchAchievements(): Promise<AchievementState[]> {
  return tryGet('/v2/achievements/my', pickAchievements, DEMO_ACHIEVEMENTS)
}

/* ---------------- 排行榜 ---------------- */

function pickRank(data: unknown): RankRow[] | null {
  const rows = asArray(asRecord(data)?.rankings)
  if (!rows) return null
  return rows.map((raw) => {
    const r = asRecord(raw) ?? {}
    const nickname = str(r.nickname)
    const realName = str(r.real_name)
    return {
      userId: str(r.user_id),
      nickname,
      realName,
      gender: (str(r.gender, 'female') === 'male' ? 'male' : 'female') as Gender,
      points: num(r.points),
      power: num(r.power),
      collection: num(r.collection),
      rate: num(r.rate),
      me: Boolean(r.is_me),
    }
  })
}

export async function fetchRanking(metric: 'points' | 'power' | 'collection', grade: number): Promise<RankRow[]> {
  const path =
    metric === 'points' ? '/v2/ranking/points' : metric === 'power' ? '/v2/ranking/pvp' : '/v2/ranking/class'
  return tryGet(`${path}?grade=${grade}`, pickRank, DEMO_RANK)
}

/* ---------------- 角色 ---------------- */

function pickCharacter(data: unknown): CharacterState | null {
  const t = asRecord(asRecord(data)?.character)
  if (!t) return null
  return {
    nickname: str(t.nickname, '同学们'),
    realName: str(t.real_name, ''),
    gender: (str(t.gender, 'female') === 'male' ? 'male' : 'female') as Gender,
    skinId: str(t.skin_id, 'skin_base_f'),
    ownedSkinIds: asArray(t.owned_skin_ids)?.map((x) => str(x)) ?? [],
  }
}

export async function fetchCharacter(): Promise<CharacterState> {
  return tryGet('/v2/character/me', pickCharacter, DEMO_CHARACTER)
}

export async function saveSkin(skinId: string): Promise<boolean> {
  return tryPost(`/v2/character/skin`, { skinId }, (d) => Boolean(asRecord(d)?.success), false)
}

/* ---------------- 造物与审核 ---------------- */

function pickSubmissions(data: unknown): CustomPetSubmission[] | null {
  const rows = asArray(asRecord(data)?.items)
  if (!rows) return null
  return rows.map((raw) => {
    const s = asRecord(raw) ?? {}
    return {
      id: str(s.id),
      student: str(s.student_name),
      nickname: str(s.nickname),
      petName: str(s.pet_name),
      pinyin: str(s.pinyin),
      desc: str(s.description),
      skills: asArray(s.skills)?.map((x) => str(x)) ?? [],
      submittedAt: str(s.submitted_at_display, '—'),
      status: (str(s.status, 'pending') as CustomPetSubmission['status']) ?? 'pending',
      note: str(s.review_note) || undefined,
    }
  })
}

export async function fetchSubmissions(): Promise<CustomPetSubmission[]> {
  return tryGet('/v2/admin/custom-pets/pending', pickSubmissions, DEMO_SUBMISSIONS)
}

export async function reviewSubmission(id: string, action: 'approve' | 'reject', note: string): Promise<boolean> {
  return tryPost(
    `/v2/admin/custom-pets/${id}/review`,
    { action, note },
    (d) => Boolean(asRecord(d)?.success),
    false,
  )
}

/* ---------------- 求签：仅接受服务端已提交回执 ---------------- */

export async function drawWithReceipt(kind: 'single' | 'ten'): Promise<GachaReceipt> {
  // 写请求不做本地回落或自动重试；超时后需刷新核对已提交结果。
  const res = await api.post('/v2/gacha/draw', { kind }, { timeout: 10000 })
  const data = asRecord(res.data)
  const rows = asArray(data?.results)
  const validInteger = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
  if (!data || !rows || rows.length !== (kind === 'ten' ? 10 : 1) ||
      ![data.newPoints, data.pityCount, data.cost].every(validInteger)) {
    throw new Error('求签回执不完整，请刷新核对结果，不要重复提交')
  }
  const results = rows.map(raw => {
    const row = asRecord(raw)
    if (!row || typeof row.pet_id !== 'string' || !row.pet_id || typeof row.is_new !== 'boolean' ||
        !validInteger(row.tier) || Number(row.tier) < 1 || !validInteger(row.fragments)) {
      throw new Error('求签结果格式错误，请刷新核对结果，不要重复提交')
    }
    return { tier: Number(row.tier), petId: row.pet_id, isNew: row.is_new, fragments: Number(row.fragments) }
  })
  return { results, points: Number(data.newPoints), pulls: Number(data.pityCount), cost: Number(data.cost) }
}

export async function drawOnServer(kind: 'single' | 'ten'): Promise<GachaDrawn[]> {
  return (await drawWithReceipt(kind)).results
}

/* ---------------- 斗法：匹配与结算 ---------------- */

function pickOpponent(data: unknown): Opponent | null {
  const t = asRecord(asRecord(data)?.opponent)
  if (!t) return null
  const petId = str(t.templateId, str(t.template_id, str(t.pet_id)))
  if (!petId) return null
  return {
    petId,
    level: num(t.level, 5),
    awakenLevel: num(t.awakenLevel, num(t.awaken_level, 0)),
    nickname: str(t.nickname) || undefined,
  }
}

/** 按玩家战力匹配对手；接口未就绪时返回固定的占位对手 */
export async function fetchOpponent(power: number): Promise<Opponent> {
  return tryPost('/v2/battle/pvp/match', { power }, pickOpponent, DEMO_OPPONENT)
}

/** 结算上报（失败不影响本地显示，仅记账） */
export async function reportBattle(report: BattleReport): Promise<boolean> {
  return tryPost('/v2/battle/pve/result', report, (d) => Boolean(asRecord(d)?.success), false)
}

/* ---------------- 活动 ---------------- */

function pickEvents(data: unknown): EventDef[] | null {
  const rows = asArray(asRecord(data)?.events)
  if (!rows) return null
  return rows.map((raw, i) => {
    const e = asRecord(raw) ?? {}
    return {
      id: str(e.id),
      name: str(e.name),
      type: str(e.type, 'festival'),
      startDate: str(e.startDate, str(e.start_date, '')),
      endDate: str(e.endDate, str(e.end_date, '')),
      desc: str(e.description, ''),
      reward: [],
      banner: str(e.banner_image) || undefined,
      sortOrder: num(e.sort_order, i + 1),
    }
  })
}

/** 进行中的活动；接口未就绪时用 seeds 里的活动表 */
export async function fetchEvents(): Promise<EventDef[]> {
  return tryGet('/v2/events/active', pickEvents, EVENTS)
}

/* ---------------- 教师端 ---------------- */

function pickStudents(data: unknown): TeacherStudent[] | null {
  const rows = asArray(asRecord(data)?.students)
  if (!rows) return null
  return rows.map((raw) => {
    const s = asRecord(raw) ?? {}
    return {
      id: str(s.id),
      name: str(s.name, str(s.real_name)),
      studentNo: str(s.student_no, str(s.username)),
        points: num(s.game_points, num(s.points, num(s.total_points))),
      petName: str(s.pet_name, '—'),
      petLevel: num(s.pet_level, 1),
    }
  })
}

/** 班级名单（含积分与宠物等级） */
export async function fetchTeacherStudents(): Promise<TeacherStudent[]> {
  return tryGet('/v2/teacher/students', pickStudents, DEMO_STUDENTS)
}

/** 批量同步积分（教师端加减分） */
export async function syncPoints(records: PointsRecord[], { duplicateOnly = false, expectedTeacherId = '' } = {}): Promise<boolean> {
  const capability = asRecord((await api.get('/v2/teacher/sync-points/capabilities', { timeout: TIMEOUT })).data)
  if (capability?.paused === true) throw new Error('积分提交已暂停，待提交队列保持原样')
  if (capability?.contractVersion !== 'teacher-points.v2' || capability.stableIdentity !== true || capability.atomicBatch !== true || capability.idempotent !== true) {
    throw new Error('积分接口版本尚未就绪，待提交队列保持原样')
  }
  const { data } = await api.post('/v2/teacher/sync-points', { records, expectedTeacherId }, { timeout: 10000 })
  const results = asArray(data?.results)
  return data?.success === true && results?.length === records.length &&
    records.every(r => results.some(raw => {
      const row = asRecord(raw)
      return row?.eventId === r.eventId && (duplicateOnly ? row.status === 'duplicate' : ['applied', 'duplicate'].includes(String(row.status)))
    })) === true
}

/* ---------------- 班级与学生（v2 接口，教师端在用） ---------------- */

function pickClasses(data: unknown): ClassRow[] | null {
  const rows = asArray(asRecord(data)?.classes)
  if (!rows) return null
  return rows.map((raw) => {
    const c = asRecord(raw) ?? {}
    return { id: str(c.id), name: str(c.name) }
  })
}

/** 班级列表；未登录/未就绪时回落占位两个班 */
export async function fetchClasses(): Promise<ClassRow[]> {
  return tryGet('/classes', pickClasses, DEMO_CLASSES)
}

function pickClassStudents(data: unknown): TeacherStudent[] | null {
  const rows = asArray(asRecord(data)?.students)
  if (!rows) return null
  return rows.map((raw) => {
    const s = asRecord(raw) ?? {}
    return {
      studentId: typeof s.studentId === 'string' && s.studentId ? s.studentId : undefined,
      userId: typeof s.userId === 'string' && s.userId ? s.userId : undefined,
      id: str(s.id),
      name: str(s.name),
      studentNo: str(s.student_no),
        points: num(s.game_points, num(s.total_points)),
      petName: str(s.pet_name, '—'),
      petLevel: num(s.pet_level, 1),
    }
  })
}

/** 某班学生名单 */
export async function fetchClassStudents(classId: string, { demoOnly = false } = {}): Promise<TeacherStudent[]> {
  if (import.meta.env.DEV && demoOnly) {
    const classIndex = DEMO_CLASSES.findIndex((item) => item.id === classId)
    return DEMO_STUDENTS.filter((_, index) => index % DEMO_CLASSES.length === classIndex)
  }
  return tryGet(`/classes/${classId}/students`, pickClassStudents, DEMO_STUDENTS)
}

/** 批量导入学生：body { classId, students: [{ name, studentNo }] } */
export async function importStudents(classId: string, rows: ImportRow[]): Promise<number> {
  const res = await api.post('/students/import', { classId, students: rows }, { timeout: TIMEOUT })
  const receipt = asRecord(res.data)
  const count = receipt?.imported
  if (receipt?.success !== true || typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > rows.length) {
    throw new Error('导入回执不完整，请先刷新核对名单，不要重复提交')
  }
  return ok(count)
}

/** 新建班级；失败返回 null（占位模式由调用方本地造一个） */
export async function createClass(name: string): Promise<ClassRow | null> {
  return tryPost(
    '/classes',
    { name },
    (d) => {
      const c = asRecord(d)
      if (!c || !c.id) return null
      return { id: str(c.id), name: str(c.name, name) }
    },
    null,
  )
}

/** 修改学生（改名 / 改学号）——服务端是 PUT，早先写成 POST 一直没生效 */
export async function updateStudent(id: string, patch: { name?: string; studentNo?: string }): Promise<boolean> {
  const res = await api.put(`/students/${id}`, patch, { timeout: TIMEOUT })
  if (!asRecord(res.data)?.success) throw new Error('修改未确认，请刷新核对后再操作')
  return ok(true)
}

/** 删除学生 */
export async function deleteStudent(id: string): Promise<boolean> {
  const res = await api.delete(`/students/${id}`, { timeout: TIMEOUT })
  if (!asRecord(res.data)?.success) throw new Error('删除未确认，请刷新核对后再操作')
  return ok(true)
}

function pickEvaluations(data: unknown): EvaluationRow[] | null {
  const rows = asArray(asRecord(data)?.records)
  if (!rows) return null
  return rows.map((raw) => {
    const r = asRecord(raw) ?? {}
    return {
      id: str(r.id),
      studentName: str(r.student_name, '—'),
      points: num(r.points),
      reason: str(r.reason),
      category: str(r.category),
      timestamp: num(r.timestamp),
    }
  })
}

/** 最近积分流水（按班级） */
export async function fetchEvaluations(classId: string, pageSize = 10): Promise<EvaluationRow[]> {
  return tryGet(`/evaluations?classId=${classId}&pageSize=${pageSize}`, pickEvaluations, DEMO_EVALUATIONS)
}

/** 称号/境界只展示服务端权威回执；缺失累计证据保留 null。 */
export interface TitleStatus {
  current: string
  realmKey: string | null
  lifetimePoints: number | null
  titles: Array<{ id: string; name: string; desc: string; unlocked: boolean; enabled?: boolean }>
}

export async function fetchTitleStatus(): Promise<TitleStatus> {
  const data = asRecord((await api.get('/v2/trainer/titles', { timeout: TIMEOUT })).data)
  const rows = asArray(data?.titles)
  const points = data?.lifetimePoints
  if (!data || !rows || typeof data.current !== 'string' ||
      !(data.realmKey === null || typeof data.realmKey === 'string') ||
      !(points === null || (typeof points === 'number' && Number.isSafeInteger(points) && points >= 0))) {
    throw new Error('称号状态未确认')
  }
  const titles = rows.map(raw => {
    const row = asRecord(raw)
    if (!row || typeof row.id !== 'string' || !row.id || typeof row.name !== 'string' || !row.name ||
        typeof row.desc !== 'string' || typeof row.unlocked !== 'boolean' ||
        (row.enabled !== undefined && typeof row.enabled !== 'boolean')) {
      throw new Error('称号条目未确认')
    }
    return { id: row.id, name: row.name, desc: row.desc, unlocked: row.unlocked && row.enabled !== false }
  })
  return { current: data.current, realmKey: data.realmKey as string | null, lifetimePoints: points as number | null, titles }
}

export async function saveTitle(title: string): Promise<void> {
  const data = asRecord((await api.post('/v2/trainer/update-title', { title }, { timeout: 10000 })).data)
  if (data?.success !== true || data.title !== title) throw new Error('称号回执未确认')
}
