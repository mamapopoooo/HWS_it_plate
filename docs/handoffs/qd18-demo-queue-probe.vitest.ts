// QD-18 前端取证（Qoder 原对话，第十一轮）：教师端待提交队列到底存了什么、失败时怎么处置。
//
// 【2026-12-03 第十二轮状态说明】本文件是 **4aee041 旧基线的历史取证**：它断言的「占位名单也能入队、
// 条目只带学号、整批卡死」已被 b2db065（服务端 version:2）与 24bcf5f（页面绑定硬闸/旧队列隔离）闭合，
// **不要再拿它当现行门禁**。现行复验请跑同目录 qd18-bound-queue-probe.vitest.ts（7 项正向护栏）。
// 保留本文件只为留存第十一轮原始实测记录，署名与结论不改。
//
// 为什么文件名是 .vitest.ts 而不是 .test.ts：vitest 默认 include 只拾取 *.test/*.spec，
// 这样它**不会进测试套件**，也不会在 DSH/Codex 的文件里钉住一个缺陷行为。
// tsconfig 只 include src/**，所以 vue-tsc 也不会检查它。它是可复跑的证据，不是产品代码。
//
// 复跑方式（仓库根目录，盘符必须大写 D:，PowerShell 用 ; 分隔）：
//   Copy-Item docs/handoffs/qd18-demo-queue-probe.vitest.ts docs/handoffs/qd18-demo-queue-probe.test.ts
//   node node_modules/vitest/vitest.mjs run docs/handoffs/qd18-demo-queue-probe.test.ts
//   Remove-Item docs/handoffs/qd18-demo-queue-probe.test.ts
// 跑完务必删掉临时副本，别把它提交进套件。
//
// 手法与 qd16 探针一致：只 mock axios 实例（useAuth().api），让**真实** adapter 与**真实**
// TeacherDesk 跑完整链路。api.get 故意失败以走占位回落 —— 所以卡片里那 12 行 DEMO_STUDENTS
// 是探针造成的，这正是要取证的场景：**名单接口读不到时，教师照样能加分并入队**。
// 服务端侧的对应证据见 docs/handoffs/qd18-queue-identity-probe.mjs 第 5 节（占位学号 20260101
// 撞上真实学号时分进了真实学生账上）。两边合起来才是完整链路，单看任何一边都不够。
import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const post = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/useAuth', () => ({
  useAuth: () => ({
    api: {
      get: vi.fn(() => Promise.reject(new Error('只读取数失败，走占位'))),
      post,
      put: vi.fn(),
      delete: vi.fn()
    }
  })
}))

import TeacherDesk from '@/pages/TeacherDesk.vue'
import { DEMO_STUDENTS } from '@/api/demo'

const QUEUE_KEY = 'mojing-teacher-points-qd18-teacher'
const REJECT_409 = {
  response: { status: 409, data: { error: '学号没有有效的名单与学生身份；可能已改学号或删除，请刷新名单并核对待提交记录，不要直接改写已发送事件' } }
}

function seedTeacher() {
  localStorage.clear()
  // flush() 会核对 currentTeacherId()（TeacherDesk.vue:219），不写 user 就永远发不出去
  localStorage.setItem('user', JSON.stringify({ id: 'qd18-teacher', role: 'admin' }))
}
const readQueue = () => JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]')
const btn = (w: ReturnType<typeof mount>, t: string) => w.findAll('button').find((b) => b.text() === t)!

it('占位名单也能加分入队，队列条目只有学号、没有任何实例 id', async () => {
  seedTeacher()
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    const cards = wrapper.findAll('.stu')
    console.log('【实测】占位回落后的卡片数 =', cards.length, '（DEMO_STUDENTS 共', DEMO_STUDENTS.length, '行）')
    expect(cards.length).toBe(DEMO_STUDENTS.length)
    // 第一张卡就是 DEMO_STUDENTS[0]：id 's01'、学号 '20260101'
    expect(cards[0].text()).toContain(DEMO_STUDENTS[0].studentNo)
    await cards[0].findAll('button').find((b) => b.text() === '+5')!.trigger('click')
    await flushPromises()
    const q = readQueue()
    console.log('【实测】入队条目 =', JSON.stringify(q))
    expect(q.length).toBe(1)
    // 关键：条目形状与 src/api/types.ts:148 的 PointsRecord 一致，只有四个字段
    expect(Object.keys(q[0]).sort()).toEqual(['amount', 'eventId', 'reason', 'studentNo'])
    expect(q[0].studentNo).toBe(DEMO_STUDENTS[0].studentNo)
    expect(q[0].amount).toBe(5)
    // 草案第 1 条要求「演示数据、回退数据或缺失身份对的名单不生成可发送事件」——现状不成立
    expect(q[0]).not.toHaveProperty('studentId')
    expect(q[0]).not.toHaveProperty('userId')
    expect(q[0]).not.toHaveProperty('version')
    // eventId 是 32 位十六进制，满足服务端 /^[a-zA-Z0-9_-]{16,128}$/
    expect(q[0].eventId).toMatch(/^[0-9a-f]{32}$/)
    console.log('【实测】教师端提示 =', wrapper.get('.td__flash').text())
  } finally {
    wrapper.unmount()
  }
})

it('整批 409 时队列原样保留，一条过期事件卡住同批全部条目', async () => {
  seedTeacher()
  // 两条：第一条学号已过期（服务端 409），第二条完全正常
  localStorage.setItem(QUEUE_KEY, JSON.stringify([
    { eventId: 'qd18-stale-00000001', studentNo: '990000912', amount: 4, reason: '课堂表现' },
    { eventId: 'qd18-fresh-00000002', studentNo: '990000913', amount: 6, reason: '课堂表现' }
  ]))
  post.mockRejectedValue(REJECT_409)
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    expect(wrapper.findAll('.stu').length).toBe(DEMO_STUDENTS.length)
    console.log('【实测】重挂载后恢复的待提交数 =', readQueue().length)
    await btn(wrapper, '待同步 2').trigger('click')
    await flushPromises()
    const sent = post.mock.calls.at(-1)?.[1] as { records: unknown[] }
    console.log('【实测】一次发出的条数 =', sent.records.length, '（两条一起发，没有逐条隔离）')
    expect(sent.records.length).toBe(2)
    console.log('【实测】教师端提示 =', wrapper.get('[role="alert"]').text())
    console.log('【实测】失败后队列剩余 =', readQueue().length)
    // TeacherDesk.vue:226-230：syncPoints 抛错 → catch → 整批保留，无辜那条也出不去
    expect(readQueue().length).toBe(2)
    expect(wrapper.get('[role="alert"]').text()).toContain('不要直接改写已发送事件')
    // 再点一次仍是同一批、同样失败：队列无法自愈（服务端侧对照见 probe.mjs 第 2 节）
    await btn(wrapper, '待同步 2').trigger('click')
    await flushPromises()
    expect(readQueue().length).toBe(2)
    expect(post).toHaveBeenCalledTimes(2)
  } finally {
    wrapper.unmount()
  }
})

it('队列跨会话保留：占位学号条目重挂载后仍会被原样发出', async () => {
  seedTeacher()
  localStorage.setItem(QUEUE_KEY, JSON.stringify([
    { eventId: 'qd18-demo-000000003', studentNo: DEMO_STUDENTS[0].studentNo, amount: 5, reason: '课堂表现' }
  ]))
  post.mockResolvedValue({ data: { success: true, results: [{ eventId: 'qd18-demo-000000003', status: 'applied' }] } })
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    // restoreQueue() 只判 Array.isArray（TeacherDesk.vue:27-29），不校验来源与版本
    expect(readQueue().length).toBe(1)
    await btn(wrapper, '待同步 1').trigger('click')
    await flushPromises()
    const sent = post.mock.calls.at(-1)?.[1] as { records: { studentNo: string }[] }
    console.log('【实测】跨会话后发出的学号 =', sent.records[0].studentNo)
    expect(sent.records[0].studentNo).toBe(DEMO_STUDENTS[0].studentNo)
    expect(readQueue().length).toBe(0)
  } finally {
    wrapper.unmount()
  }
})