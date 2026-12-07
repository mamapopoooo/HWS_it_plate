import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
const mocks = vi.hoisted(() => ({ fetchTitleStatus: vi.fn(), saveTitle: vi.fn(), fetchGachaWallet: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/api/adapter', () => ({
  fetchCharacter: async () => ({ nickname: '模拟', realName: '', gender: 'female', skinId: 'skin_base_f', ownedSkinIds: ['skin_base_f'] }),
  saveSkin: vi.fn(),
  ...mocks,
}))
import Character from './Character.vue'

const state = (points: number | null = 300) => ({
  current: '', lifetimePoints: points, realmKey: points === null ? null : 'jindan',
  titles: [
    { id: 'allowed', name: '可用称号', desc: '模拟解锁', unlocked: true },
    { id: 'locked', name: '锁定称号', desc: '模拟锁定', unlocked: false },
  ],
})
beforeEach(() => mocks.fetchGachaWallet.mockResolvedValue({ points: 50 }))
afterEach(() => vi.resetAllMocks())

it.each([null, 0, 300])('累计 %s 与余额50分别呈现，未知保持未定', async (points) => {
  const status = state(points)
  if (points === 0) status.realmKey = 'lianqi'
  mocks.fetchTitleStatus.mockResolvedValue(status)
  const wrapper = mount(Character)
  try {
    await flushPromises()
    expect(wrapper.get('.chr__wallet').text()).toContain('50')
    expect(wrapper.get('[aria-label="称号与境界"]').text()).toContain(points === null ? '未定' : points === 0 ? '练气' : '金丹')
  } finally { wrapper.unmount() }
})

it('仅允许服务端解锁项，403拒绝保留原称号并提示', async () => {
  mocks.fetchTitleStatus.mockResolvedValue(state())
  mocks.saveTitle.mockRejectedValue({ response: { status: 403 } })
  const wrapper = mount(Character)
  try {
    await flushPromises()
    const buttons = wrapper.findAll('.chr__title-option')
    expect(buttons[1].attributes('disabled')).toBeDefined()
    await buttons[1].trigger('click')
    expect(mocks.saveTitle).not.toHaveBeenCalled()
    await buttons[0].trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('服务端拒绝')
    expect(buttons[0].attributes('aria-pressed')).toBe('false')
    expect(mocks.saveTitle).toHaveBeenCalledTimes(1)
  } finally { wrapper.unmount() }
})

it('成功后才更新，显式空串取消佩戴', async () => {
  mocks.fetchTitleStatus.mockResolvedValue(state())
  mocks.saveTitle.mockResolvedValue(undefined)
  const wrapper = mount(Character)
  try {
    await flushPromises()
    const buttons = wrapper.findAll('.chr__title-option')
    await buttons[0].trigger('click')
    await flushPromises()
    expect(buttons[0].attributes('aria-pressed')).toBe('true')
    await buttons[2].trigger('click')
    await flushPromises()
    expect(mocks.saveTitle.mock.calls.map(([name]) => name)).toEqual(['可用称号', ''])
    expect(buttons[0].attributes('aria-pressed')).toBe('false')
  } finally { wrapper.unmount() }
})

it('接口失败不本地推导解锁', async () => {
  mocks.fetchTitleStatus.mockRejectedValue(new Error('offline'))
  const wrapper = mount(Character)
  try {
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('未获取')
    expect(wrapper.findAll('.chr__title-option')).toHaveLength(0)
    expect(wrapper.get('[aria-label="称号与境界"]').text()).toContain('未定')
  } finally { wrapper.unmount() }
})

it('钱包读取失败显示未获取，禁止用演示余额购买未持有皮肤', async () => {
  mocks.fetchTitleStatus.mockResolvedValue(state())
  mocks.fetchGachaWallet.mockRejectedValue(new Error('offline'))
  const wrapper = mount(Character)
  try {
    await flushPromises()
    expect(wrapper.get('.chr__wallet').text()).toContain('未获取')
    const unowned = wrapper.findAll('.skin').filter(button => !button.classes().includes('is-owned'))
    expect(unowned.length).toBeGreaterThan(0)
    for (const button of unowned) expect(button.attributes('disabled')).toBeDefined()
  } finally { wrapper.unmount() }
})
