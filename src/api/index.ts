// API 封装层
//
// 静态站点基路径与API前缀分开：vite代理、nginx和deploy.sh均使用根路径/api。
export const API_ROOT = '/api'

/** v2 业务接口（训练师/宠物/战斗/商城…）挂在 /api/v2 下 */
const V2 = `${API_ROOT}/v2`

export function getToken(): string | null {
  return localStorage.getItem('token')
}

export async function request<T = any>(
  url: string,
  options: RequestInit = {},
  loginCall = false,
  token = getToken(),
  expectedStatus?: number
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>)
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(url, { ...options, headers })

  // 后端没起来 / 被代理转成 HTML 时，不要直接 res.json()，否则报 "Unexpected token"
  const text = await res.text()
  let data: any = {}
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      if (res.status === 401 && !loginCall) {
        localStorage.removeItem('token')
        localStorage.removeItem('user')
        window.location.href = `${import.meta.env.BASE_URL}login`
      }
      throw new Error(
        res.ok
          ? '接口返回的不是 JSON，确认后端已在 3002 启动'
          : `接口异常（HTTP ${res.status}），确认后端已在 3002 启动`
      )
    }
  }

  if (!res.ok) {
    // 401 有两种含义：登录本身失败（账号名单不对）和 token 过期。
    // 前者必须把服务端的文案交给登录页显示，不能当过期处理强刷页面。
    if (res.status === 401 && !loginCall) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = `${import.meta.env.BASE_URL}login`
    }
    throw Object.assign(new Error(data.error || '请求失败'), { code: data.code, status: res.status })
  }

  if (expectedStatus !== undefined && res.status !== expectedStatus) throw new Error('Unexpected response status')
  return data as T
}

/** 认证类接口挂在 /api 下（不是 /api/v2） */
const auth = {
  get: <T = any>(path: string) => request<T>(`${API_ROOT}${path}`, { method: 'GET' }),
  post: <T = any>(path: string, body?: any) =>
    request<T>(`${API_ROOT}${path}`, { method: 'POST', body: JSON.stringify(body) }, path.endsWith('/login')),
}

export type StudentSignInResult =
  | { code: 'PASSWORD_CHANGE_REQUIRED'; activation: string }
  | { code: 'SIGNED_IN'; session: string; nickname: string; expiresAt: number }

const studentAuthCall = <T>(path: string, body?: object) =>
  request<T>(`${API_ROOT}/auth/student/${path}`, {
    method: body ? 'POST' : 'GET',
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  }, true, null)

export const api = {
  get: <T = any>(path: string) => request<T>(`${V2}${path}`, { method: 'GET' }),
  post: <T = any>(path: string, body?: any) =>
    request<T>(`${V2}${path}`, { method: 'POST', body: JSON.stringify(body) }),

  // 认证（/api/auth/*）
  studentCapability: () => studentAuthCall<{ mode: string; passwordChange?: boolean }>('capability'),
  studentChangePassword: (session: string, currentPassword: string, newPassword: string) =>
    request<void>(`${API_ROOT}/auth/student/password`, { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }), cache: 'no-store', signal: AbortSignal.timeout(10000), redirect: 'error', mode: 'same-origin' }, true, session, 204),
  studentSignIn: (studentNo: string, proof: string) =>
    studentAuthCall<StudentSignInResult>('sign-in', { studentNo, proof }),
  studentActivate: (activation: string, password: string, nickname: string) =>
    studentAuthCall<StudentSignInResult>('activate', { activation, password, nickname }),
  getStudentMe: (session: string) =>
    request(`${API_ROOT}/auth/me`, { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(10000) }, true, session),
  studentLogout: (session: string) =>
    request(`${API_ROOT}/auth/student/logout`, { method: 'POST', signal: AbortSignal.timeout(10000) }, true, session),
  adminLogin: (username: string, password: string) =>
    auth.post('/auth/admin/login', { username, password }),
  getMe: () => auth.get('/auth/me'),

  // 训练师
  getTrainer: () => api.get('/trainer/me'),
  levelUp: () => api.post('/trainer/level-up'),
  updateTitle: (title: string) => api.post('/trainer/update-title', { title }),

  // 宠物
  getPetTemplates: () => api.get('/pets/templates'),
  getMyPets: () => api.get('/pets/my'),
  obtainPet: (templateId: string) => api.post('/pets/obtain', { templateId }),
  awakenPet: (petId: string) => api.post(`/pets/${petId}/awaken`),
  equipSkin: (petId: string, skinId: string) =>
    api.post(`/pets/${petId}/equip-skin`, { skinId }),
  getPetSkills: (petId: string) => api.get(`/pets/${petId}/skills`),
  learnSkill: (petId: string, skillId: string) =>
    api.post(`/pets/${petId}/learn-skill`, { skillId }),
  getCollection: () => api.get('/pets/collection'),

  // 战斗
  startPVE: (teamPetIds: string[]) =>
    api.post('/battle/pve/start', { teamPetIds }),
  matchPVP: () => api.post('/battle/pvp/match'),
  getClassBattleInfo: () => api.get('/battle/class/info'),

  // 商城
  getItems: () => api.get('/shop/items'),
  getPurchaseCatalog: () => api.get('/shop/catalog'),
  buyItem: (itemId: string, orderId: string, expectedPrice: number, quantity = 1) =>
    request(V2 + '/shop/buy', { method: 'POST', body: JSON.stringify({ itemId, quantity, orderId, expectedPrice }), signal: AbortSignal.timeout(12000) }),
  getSkins: () => api.get('/shop/skins'),
  buySkin: (skinId: string) => api.post('/shop/skins/buy', { skinId }),

  // 抽卡
  draw: (eggType: string, count = 1) =>
    api.post('/gacha/draw', { eggType, count }),
  getGachaRecords: () => api.get('/gacha/records'),
  getGachaRates: () => api.get('/gacha/rates'),

  // 任务
  getDailyQuests: () => api.get('/quests/daily'),
  getWeeklyQuests: () => api.get('/quests/weekly'),
  claimQuest: (questId: string) => api.post(`/quests/${questId}/claim`),

  // 成就
  getAchievements: () => api.get('/achievements'),
  getMyAchievements: () => api.get('/achievements/my'),
  claimAchievement: (id: string) => api.post(`/achievements/${id}/claim`),

  // 排行榜
  getPointsRanking: () => api.get('/ranking/points'),
  getPVPRanking: () => api.get('/ranking/pvp'),
  getClassRanking: () => api.get('/ranking/class'),

  // 教师端
  syncPoints: (records: any[]) => api.post('/teacher/sync-points', { records }),
  getStudents: () => api.get('/teacher/students'),
  startClassBattle: (classAId: string, classBId: string, duration = 5) =>
    api.post('/teacher/class-battle/start', { classAId, classBId, duration }),

  // 管理端
  getStats: () => api.get('/admin/stats'),
  createPet: (data: any) => api.post('/admin/pets/create', data),
  createSkin: (data: any) => api.post('/admin/skins/create', data),
  createQuest: (data: any) => api.post('/admin/quests/create', data),
  createAchievement: (data: any) => api.post('/admin/achievements/create', data),
}
