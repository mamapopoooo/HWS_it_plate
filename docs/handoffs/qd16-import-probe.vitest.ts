// D16 取证 → 回归守卫（Qoder，第九轮首建；第十一轮按实测翻转断言）。
//
// 历史：第九、十轮这个探针钉住的是**缺陷行为** —— v1 导入被后端整批 409 拒绝时，
// adapter 把异常吞成 0，教师端本地伪造两行并提示「接口未就绪，已在本地追加 2 人」，
// 服务端中文原因被丢弃。第十一轮在基线 4aee041 上复跑，两条断言**都失败**，
// 失败原因正是缺陷已被修好（Codex 在 0072a43 / 535c1b9 改了 adapter.ts:450-458 与
// TeacherDesk.vue:85-105）：importStudents 现在直接上抛，doImport 的 catch 把
// response.data.error 原样显示，不再本地追加。实测输出：
//   【实测】教师端提示 = 这批里有 2 个学号已被登录身份占用，整批一行都没写
//   【实测】本地名单卡片数 = 12（只剩占位行，没有伪造的「示例甲/示例乙」）
//   【实测】页面是否出现服务端原因 = true
// 所以本文件从「缺陷取证」改为「修复后的回归守卫」，断言翻成正向，D16 据此关闭。
// 这不是把失败改成通过来粉饰门禁：翻转依据是上面三条实测，且产品代码一行未改。
//
// 为什么文件名是 .vitest.ts 而不是 .test.ts：vitest 默认 include 只拾取 *.test/*.spec，
// 这样它**不会进测试套件**（全量仍是 29 文件 394 例），也不会在 DSH/Codex 的文件里钉住行为。
// tsconfig 只 include src/**，所以 vue-tsc 也不会检查它。它是可复跑的证据，不是产品代码。
//
// 复跑方式（仓库根目录，盘符必须大写 D:，PowerShell 用 ; 分隔）：
//   Copy-Item docs/handoffs/qd16-import-probe.vitest.ts docs/handoffs/qd16-import-probe.test.ts
//   node node_modules/vitest/vitest.mjs run docs/handoffs/qd16-import-probe.test.ts
//   Remove-Item docs/handoffs/qd16-import-probe.test.ts
// 跑完务必删掉临时副本，别把它提交进套件。
//
// 手法：只 mock axios 实例（useAuth().api），让**真实** adapter 与**真实** TeacherDesk 跑完整链路。
// 注意读数：api.get 故意失败以走占位回落，所以卡片里有 12 行 DEMO_STUDENTS 是探针造成的，
// 不是缺陷；要看守的是「有没有多出本地伪造行」与「服务端原因有没有显示出来」。
//
// 【2026-12-03 第十二轮调整】在 b8ab227 上复跑时第二条失败：`btn('导入学生')` 取不到按钮。
// 根因不是 D16 复发，而是 DSH 在 24bcf5f 给导入入口加了 `v-if="!sessionChanged"`
// （TeacherDesk.vue:407），未登录教师（localStorage 无 user）整块入口不渲染。
// 因此探针补上虚构教师会话（与 DSH 自己的 TeacherDesk.test.ts 同口径），并直通跨页锁；
// 断言与取证目标一字未改，产品代码一行未动。
import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const post = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/utils/teacherQueueReview', () => ({
  withQueueReview: async (_teacher: string, run: () => unknown) => run(),
}))
vi.mock('@/composables/useAuth', () => ({
  useAuth: () => ({
    api: {
      // 只读取数故意失败，走 adapter 既有占位回落，页面照样能挂起来
      get: vi.fn(() => Promise.reject(new Error('只读取数失败，走占位'))),
      post,
      put: vi.fn(),
      delete: vi.fn()
    }
  })
}))

import TeacherDesk from '@/pages/TeacherDesk.vue'
import { importStudents } from '@/api/adapter'

const REJECT_409 = {
  response: { status: 409, data: { error: '这批里有 2 个学号已被登录身份占用，整批一行都没写' } }
}

/** 虚构教师会话：新页面的导入/记分入口都要求已登录教师身份 */
function seedTeacher() {
  localStorage.clear()
  localStorage.setItem('user', JSON.stringify({ id: 'qd16-teacher', role: 'admin' }))
  localStorage.setItem('token', 'qd16-token')
}

it('adapter 把后端 409 原样上抛，不再吞成 0', async () => {
  post.mockRejectedValue(REJECT_409)
  await expect(importStudents('c1', [{ name: '示例甲', studentNo: '990000901' }])).rejects.toMatchObject({
    response: { status: 409 }
  })
  console.log('【实测】importStudents 对 409 的处理 = 上抛（第九/十轮是返回 0）')
})

it('教师端显示服务端拒绝原因，不本地伪造名单行', async () => {
  seedTeacher()
  post.mockRejectedValue(REJECT_409)
  const wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    const before = wrapper.findAll('.stu').length
    const btn = (t: string) => wrapper.findAll('button').find((b) => b.text() === t)!
    await btn('导入学生').trigger('click')
    await wrapper.get('textarea').setValue('990000901 示例甲\n990000902 示例乙')
    await btn('确认导入').trigger('click')
    await flushPromises()
    const msg = wrapper.get('.import__msg').text()
    console.log('【实测】教师端提示 =', msg)
    console.log('【实测】本地名单卡片数 =', wrapper.findAll('.stu').length, '（导入前', before, '）')
    console.log('【实测】页面是否出现服务端原因 =', wrapper.text().includes('整批一行都没写'))
    expect(msg).toBe('这批里有 2 个学号已被登录身份占用，整批一行都没写')
    expect(wrapper.text()).toContain('整批一行都没写')
    // 关键：不得出现「已在本地追加」，也不得多出两行伪造学生
    expect(msg).not.toContain('已在本地追加')
    expect(wrapper.findAll('.stu').length).toBe(before)
    expect(wrapper.text()).not.toContain('示例甲')
    expect(wrapper.text()).not.toContain('示例乙')
  } finally {
    wrapper.unmount()
  }
})