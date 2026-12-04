// QD-18 前端复验（Qoder 原对话，第十二轮）：绑定生效后的教师端队列行为。
//
// 与第十一轮的区别：qd18-demo-queue-probe.vitest.ts 取证的是「占位名单也能入队、只带学号」，
// 那些缺口已由 b2db065（服务端 version:2）+ 24bcf5f（页面绑定硬闸/旧队列隔离）闭合。
// 本文件是更新后的**正向护栏**：占位/缺绑定名单必须拒绝记分，旧格式条目必须被隔离，
// 绑定条目必须带双实例 id 与 expectedTeacherId 发出，身份类 409 必须保留队列且不开放通用移除。
//
// 文件名 .vitest.ts 而非 .test.ts：不进 vitest 套件，也不在 DSH/Codex 的文件里钉行为；
// tsconfig 只 include src/**，vue-tsc 也不检查它。它是可复跑证据，不是产品代码。
//
// 复跑方式（仓库根目录，盘符必须大写 D:，PowerShell 用 ; 分隔）：
//   Copy-Item docs/handoffs/qd18-bound-queue-probe.vitest.ts docs/handoffs/qd18-bound-queue-probe.test.ts
//   node node_modules/vitest/vitest.mjs run docs/handoffs/qd18-bound-queue-probe.test.ts
//   Remove-Item docs/handoffs/qd18-bound-queue-probe.test.ts
// 跑完务必删掉临时副本，别把它提交进套件。
//
// 手法：只 mock axios 实例（useAuth().api），让**真实** adapter 与**真实** TeacherDesk 跑完整链路，
// 因此发出体里的 expectedTeacherId、能力探测顺序、回执校验都是产品代码的真实行为。
// 跨标签页 IndexedDB 锁（src/utils/teacherQueueReview.ts）按 DSH 自己的测试口径直通，
// 那是 DSH 的边界，本探针不重复验证锁本身。全部数据虚构，不读真实名单。
import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const post = vi.hoisted(() => vi.fn())
const get = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/utils/teacherQueueReview', () => ({
  withQueueReview: async (_teacher: string, run: () => unknown) => run(),
}))
vi.mock('@/composables/useAuth', () => ({
  useAuth: () => ({ api: { get, post, put: vi.fn(), delete: vi.fn() } })
}))

import TeacherDesk from '@/pages/TeacherDesk.vue'
import { DEMO_STUDENTS } from '@/api/demo'

const TEACHER = 'qd18-teacher'
const QUEUE_KEY = `mojing-teacher-points-${TEACHER}`
const ARCHIVE_KEY = `${QUEUE_KEY}-reviewed-legacy`
const CAPABILITY = {
  contractVersion: 'teacher-points.v2', stableIdentity: true, idempotent: true, atomicBatch: true, paused: false
}
/** 虚构名单行：服务端 classes.js:55-57 管理员口径（s.* + studentId + userId） */
const ROSTER = {
  students: [
    { id: 'stu-911', studentId: 'stu-911', userId: 'usr-911', name: '示例甲', student_no: '990000911', game_points: 10, pet_level: 1 },
    { id: 'stu-912', studentId: 'stu-912', userId: 'usr-912', name: '示例乙', student_no: '990000912', game_points: 0, pet_level: 1 }
  ]
}
/** 缺绑定的名单行：v1 导入建档就是这个形态（见 qd18-identity-v2-probe.mjs 第 9 节） */
const UNBOUND = { students: [{ id: 'stu-916', name: '示例己', student_no: '990000916', game_points: 0, pet_level: 1 }] }

function seedTeacher() {
  localStorage.clear()
  localStorage.setItem('user', JSON.stringify({ id: TEACHER, role: 'admin' }))
  localStorage.setItem('token', 'qd18-token')
  post.mockReset()
  get.mockReset()
}
/** 按 URL 分派的只读桩：能力探测与名单都返回真实形状 */
function serveRoster(payload: unknown) {
  get.mockImplementation((url: string) => {
    if (url.includes('/capabilities')) return Promise.resolve({ data: CAPABILITY })
    if (url === '/classes') return Promise.resolve({ data: { classes: [{ id: 'cls-a', name: '六年级A班' }] } })
    if (url.endsWith('/students')) return Promise.resolve({ data: payload })
    return Promise.reject(new Error('探针未桩的只读接口：' + url))
  })
}
const readQueue = () => JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]')
const btn = (w: ReturnType<typeof mount>, t: string) => w.findAll('button').find((b) => b.text() === t)!
const flushBtn = (w: ReturnType<typeof mount>) => w.get('.td__flush')
const bound = (eventId: string, studentNo = '990000911', amount = 5) =>
  ({ version: 2, studentId: 'stu-911', userId: 'usr-911', eventId, studentNo, amount, reason: '课堂表现' })
const legacy = (eventId: string, studentNo = '990000912', amount = 4) =>
  ({ eventId, studentNo, amount, reason: '课堂表现' })
const reject409 = (code: string, eventId: string, error: string) =>
  ({ response: { status: 409, data: { success: false, code, rejectedEventId: eventId, error } } })

it('占位回落名单不能记分：硬闸在前端，队列零条目', async () => {
  seedTeacher()
  get.mockRejectedValue(new Error('只读取数失败，走占位'))
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    const cards = wrapper.findAll('.stu')
    console.log('【实测】占位回落后的卡片数 =', cards.length, '（DEMO_STUDENTS 共', DEMO_STUDENTS.length, '行）')
    expect(cards.length).toBe(DEMO_STUDENTS.length)
    await cards[0].findAll('button').find((b) => b.text() === '+5')!.trigger('click')
    await flushPromises()
    console.log('【实测】教师端提示 =', wrapper.get('[role="alert"]').text())
    console.log('【实测】占位名单点击后队列条目 =', JSON.stringify(readQueue()))
    expect(wrapper.get('[role="alert"]').text()).toContain('演示或回退数据不能记分')
    expect(readQueue()).toEqual([])
    expect(post).not.toHaveBeenCalled()
  } finally { wrapper.unmount() }
})

it('v1 导入形态（缺 userId）在学生首次登录前不能记分，刷新补不出绑定', async () => {
  seedTeacher()
  serveRoster(UNBOUND)
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    expect(wrapper.findAll('.stu').length).toBe(1)
    await wrapper.findAll('.stu')[0].findAll('button').find((b) => b.text() === '+5')!.trigger('click')
    await flushPromises()
    console.log('【实测】缺绑定名单的提示 =', wrapper.get('[role="alert"]').text())
    expect(readQueue()).toEqual([])
    // 再读一次名单仍是同一形态：缺口在服务端建档，不是前端缓存
    await flushPromises()
    expect(wrapper.findAll('.stu')[0].text()).toContain('990000916')
    expect(post).not.toHaveBeenCalled()
  } finally { wrapper.unmount() }
})

it('绑定名单入队带 version:2 与双实例 id，提交带 expectedTeacherId 且先核能力', async () => {
  seedTeacher()
  serveRoster(ROSTER)
  post.mockResolvedValue({ data: { success: true, synced: 1, results: [{ eventId: 'x', status: 'applied' }] } })
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    await wrapper.findAll('.stu')[0].findAll('button').find((b) => b.text() === '+5')!.trigger('click')
    await flushPromises()
    const q = readQueue()
    console.log('【实测】入队条目 =', JSON.stringify(q))
    expect(q.length).toBe(1)
    expect(q[0]).toMatchObject({ version: 2, studentId: 'stu-911', userId: 'usr-911', studentNo: '990000911', amount: 5 })
    expect(q[0].eventId).toMatch(/^[0-9a-f]{32}$/)
    // 未确认前不显示假余额
    expect(wrapper.findAll('.stu__points')[0].text()).toBe('10')
    post.mockResolvedValue({ data: { success: true, synced: 1, results: [{ eventId: q[0].eventId, status: 'applied' }] } })
    await flushBtn(wrapper).trigger('click')
    await flushPromises()
    const urls = get.mock.calls.map((c) => c[0])
    console.log('【实测】提交前的能力探测 =', urls.filter((u: string) => u.includes('capabilities')))
    expect(urls).toContain('/v2/teacher/sync-points/capabilities')
    const body = post.mock.calls.at(-1)?.[1] as { records: unknown[]; expectedTeacherId: string }
    console.log('【实测】发出体 expectedTeacherId =', body.expectedTeacherId, '· 条数 =', body.records.length)
    expect(body.expectedTeacherId).toBe(TEACHER)
    expect(body.records).toEqual(q)
    expect(readQueue()).toEqual([])
  } finally { wrapper.unmount() }
})

it('旧格式条目被隔离：正常提交只发绑定条目，旧记录留在队列', async () => {
  seedTeacher()
  serveRoster(ROSTER)
  localStorage.setItem(QUEUE_KEY, JSON.stringify([legacy('qd18-legacy-0000001'), bound('qd18-bound-00000001')]))
  post.mockImplementation((_url: string, body: { records: { eventId: string }[] }) =>
    Promise.resolve({ data: { success: true, synced: body.records.length, results: body.records.map((r) => ({ eventId: r.eventId, status: 'applied' })) } }))
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    console.log('【实测】重挂载后恢复的待提交数 =', readQueue().length)
    expect(wrapper.text()).toContain('旧积分记录待核对（1）')
    await flushBtn(wrapper).trigger('click')
    await flushPromises()
    const sent = post.mock.calls.at(-1)?.[1] as { records: { eventId: string }[] }
    console.log('【实测】一次发出的事件 =', JSON.stringify(sent.records.map((r) => r.eventId)))
    expect(sent.records.map((r) => r.eventId)).toEqual(['qd18-bound-00000001'])
    console.log('【实测】提交后队列剩余 =', JSON.stringify(readQueue()))
    expect(readQueue().map((r: { eventId: string }) => r.eventId)).toEqual(['qd18-legacy-0000001'])
  } finally { wrapper.unmount() }
})

it('旧事件未入账 → 人工核对后归档原记录，不自动补记', async () => {
  seedTeacher()
  serveRoster(ROSTER)
  localStorage.setItem(QUEUE_KEY, JSON.stringify([legacy('qd18-legacy-0000002')]))
  post.mockRejectedValue(reject409('LEGACY_REVIEW_REQUIRED', 'qd18-legacy-0000002', '旧积分事件需人工核对，不会按学号直接入账'))
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    await btn(wrapper, '核对下一条旧记录').trigger('click')
    await flushPromises()
    console.log('【实测】核对时发出体 =', JSON.stringify(post.mock.calls.at(-1)?.[1]))
    expect(wrapper.text()).toContain('系统不会自动补记')
    expect(readQueue().length).toBe(1)
    await btn(wrapper, '已人工核对，保留原记录并归档').trigger('click')
    await flushPromises()
    const archive = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]')
    console.log('【实测】归档内容 =', JSON.stringify(archive))
    console.log('【实测】归档后队列剩余 =', readQueue().length)
    expect(readQueue()).toEqual([])
    expect(archive.length).toBe(1)
    expect(archive[0].status).toBe('manually-reviewed')
    expect(archive[0].record).toEqual(legacy('qd18-legacy-0000002'))
    // 归档只动本机队列，没有任何补记写入
    expect(post).toHaveBeenCalledTimes(1)
  } finally { wrapper.unmount() }
})

it('身份类 409 保留整批且不开放通用移除按钮', async () => {
  seedTeacher()
  serveRoster(ROSTER)
  localStorage.setItem(QUEUE_KEY, JSON.stringify([bound('qd18-bound-00000002'), bound('qd18-bound-00000003', '990000912', 6)]))
  post.mockRejectedValue(reject409('IDENTITY_CHANGED', 'qd18-bound-00000002', '学生身份已变化，请核对原事件；禁止自动改号重发'))
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    await flushBtn(wrapper).trigger('click')
    await flushPromises()
    console.log('【实测】教师端提示 =', wrapper.get('[role="alert"]').text())
    console.log('【实测】失败后队列剩余 =', readQueue().length)
    expect(readQueue().length).toBe(2)
    expect(wrapper.text()).not.toContain('移除待提交记录')
    await flushBtn(wrapper).trigger('click')
    await flushPromises()
    expect(readQueue().length).toBe(2)
    expect(post).toHaveBeenCalledTimes(2)
  } finally { wrapper.unmount() }
})

it('业务类 409（余额不足）才允许核对后移除单条', async () => {
  seedTeacher()
  serveRoster(ROSTER)
  localStorage.setItem(QUEUE_KEY, JSON.stringify([bound('qd18-bound-00000004', '990000911', -999)]))
  post.mockRejectedValue(reject409('RECORD_REJECTED', 'qd18-bound-00000004', '余额不足或超出范围，整批未提交'))
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    await flushBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('移除待提交记录')
    await btn(wrapper, '移除待提交记录').trigger('click')
    await flushPromises()
    console.log('【实测】业务拒绝移除后队列剩余 =', readQueue().length)
    expect(readQueue()).toEqual([])
  } finally { wrapper.unmount() }
})