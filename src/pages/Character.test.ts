import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  fetchTitleStatus: vi.fn(), saveTitle: vi.fn(), getMe: vi.fn(), fetchGachaWallet: vi.fn(),
}))
vi.mock('@/api/adapter', () => mocks)
vi.mock('@/api/v3', () => ({ v3Character: { getMe: mocks.getMe } }))
import Character from './Character.vue'

const state = (points: number | null = 300, current = '') => ({
  current, lifetimePoints: points, realmKey: points === null ? null : points === 0 ? 'lianqi' : 'jindan',
  titles: [
    { id: 'allowed', name: '可用称号', desc: '模拟解锁', unlocked: true },
    { id: 'locked', name: '锁定称号', desc: '模拟锁定', unlocked: false },
    { id: 'previous', name: '原有称号', desc: '原有', unlocked: true },
  ],
})
beforeEach(() => mocks.getMe.mockResolvedValue({ character: {
  nickname: '模拟', currentSkin: { name: '试用立绘', image: '/pet-garden/fixture.webp' },
} }))
afterEach(() => vi.resetAllMocks())

const mountPage = () => mount(Character, { global: { stubs: { RouterLink: true } } })
const titles = (w: ReturnType<typeof mountPage>) => w.get('[aria-label="称号与境界"]')
const button = (w: ReturnType<typeof mountPage>, name: string) =>
  titles(w).findAll('button').find(b => b.text() === name)!

it.each([[null, '未定'], [0, '练气'], [300, '金丹']] as const)('根据服务端累计 %s 展示境界 %s，余额不在资料页推导', async (points, realm) => {
  mocks.fetchTitleStatus.mockResolvedValue(state(points))
  const w = mountPage()
  try {
    await flushPromises()
    const status = titles(w).get('em')
    expect(status.text()).toBe(realm)
    expect(status.element.parentElement?.title).toContain(points == null ? '暂无证据' : String(points))
    expect(mocks.fetchGachaWallet).not.toHaveBeenCalled()
  } finally { w.unmount() }
})

it('锁定称号不提交，403 拒绝保留已确认称号并要求重新读取', async () => {
  mocks.fetchTitleStatus.mockResolvedValue(state(300, '原有称号'))
  mocks.saveTitle.mockRejectedValue({ response: { status: 403 } })
  const w = mountPage()
  try {
    await flushPromises()
    const locked = button(w, '锁定称号 · 未解锁')
    expect(locked.attributes('disabled')).toBeDefined()
    await locked.trigger('click')
    expect(mocks.saveTitle).not.toHaveBeenCalled()
    await button(w, '可用称号').trigger('click')
    await flushPromises()
    expect(titles(w).get('[role="status"]').text()).toContain('服务端拒绝')
    expect(button(w, '原有称号').attributes('aria-pressed')).toBe('true')
    expect(button(w, '可用称号').attributes('aria-pressed')).toBe('false')
    expect(button(w, '可用称号').attributes('disabled')).toBeDefined()
    expect(mocks.saveTitle).toHaveBeenCalledExactlyOnceWith('可用称号')
    await button(w, '重新读取称号').trigger('click')
    await flushPromises()
    expect(button(w, '可用称号').attributes('disabled')).toBeUndefined()
    expect(mocks.fetchTitleStatus).toHaveBeenCalledTimes(2)
  } finally { w.unmount() }
})

it('成功回执后才更新，显式空串取消佩戴', async () => {
  mocks.fetchTitleStatus.mockResolvedValue(state())
  let confirm!: () => void
  mocks.saveTitle.mockImplementationOnce(() => new Promise<void>(resolve => { confirm = resolve }))
    .mockResolvedValue(undefined)
  const w = mountPage()
  try {
    await flushPromises()
    expect(button(w, '取消佩戴').attributes('disabled')).toBeDefined()
    await button(w, '可用称号').trigger('click')
    expect(button(w, '可用称号').attributes('aria-pressed')).toBe('false')
    confirm()
    await flushPromises()
    expect(button(w, '可用称号').attributes('aria-pressed')).toBe('true')
    await button(w, '取消佩戴').trigger('click')
    await flushPromises()
    expect(mocks.saveTitle.mock.calls.map(([name]) => name)).toEqual(['可用称号', ''])
    expect(button(w, '可用称号').attributes('aria-pressed')).toBe('false')
  } finally { w.unmount() }
})

it('称号接口失败时不推导等级或暴露任何称号操作，允许重新读取', async () => {
  mocks.fetchTitleStatus.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(state())
  const w = mountPage()
  try {
    await flushPromises()
    expect(titles(w).get('[role="status"]').text()).toContain('暂时无法读取称号')
    expect(titles(w).find('em').exists()).toBe(false)
    expect(titles(w).findAll('button').map(b => b.text())).toEqual(['重新读取称号'])
    await button(w, '重新读取称号').trigger('click')
    await flushPromises()
    expect(titles(w).get('em').text()).toBe('金丹')
  } finally { w.unmount() }
})

it('请求超时不假报保存；待读取真实状态，不自动再提交', async () => {
  mocks.fetchTitleStatus.mockResolvedValue(state(300, '原有称号'))
  mocks.saveTitle.mockRejectedValue(new Error('timeout'))
  const w = mountPage()
  try {
    await flushPromises()
    await button(w, '可用称号').trigger('click')
    await flushPromises()
    expect(titles(w).get('[role="status"]').text()).toContain('未收到保存确认')
    expect(titles(w).find('button[aria-pressed]').exists()).toBe(false)
    expect(mocks.saveTitle).toHaveBeenCalledOnce()
    expect(mocks.fetchTitleStatus).toHaveBeenCalledOnce()
  } finally { w.unmount() }
})
