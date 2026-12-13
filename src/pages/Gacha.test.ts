import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { PETS } from '@/config/gameConfig'
const mocks = vi.hoisted(() => ({ drawWithReceipt: vi.fn(), fetchGachaWallet: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/api/adapter', () => ({
  fetchProfile: async () => ({ grade: 7 }), fetchOwned: async () => ({}),
  fetchWallet: async () => ({ points: 100, shards: 2 }), ...mocks,
}))
import Gacha from './Gacha.vue'
afterEach(() => vi.clearAllMocks())
const mountPage = () => {
  mocks.fetchGachaWallet.mockResolvedValue({ points: 100, shards: 2, prices: { single: 3, ten: 27 } })
  return mount(Gacha, { global: { stubs: { GachaPack: true } } })
}
it('管理员真实零余额不显示演示值并禁止抽卡', async () => {
  mocks.fetchGachaWallet.mockResolvedValue({ points: 0, shards: 0, prices: { single: 5, ten: 45 } })
  const wrapper = mount(Gacha, { global: { stubs: { GachaPack: true } } })
  try {
    await flushPromises()
    expect(wrapper.get('.gk__coin').text()).toContain('0')
    expect(wrapper.get('.gk__shard').text()).toContain('0')
    expect(wrapper.text()).not.toContain('1250')
    expect(wrapper.get('.gk__draw').attributes('disabled')).toBeDefined()
  } finally { wrapper.unmount() }
})
it('钱包失败显示未获取，不用占位余额消费', async () => {
  mocks.fetchGachaWallet.mockRejectedValue(new Error('wallet offline'))
  const wrapper = mount(Gacha, { global: { stubs: { GachaPack: true } } })
  try {
    await flushPromises()
    expect(wrapper.get('.gk__coin').text()).toContain('未获取')
    expect(wrapper.findAll(".gk__draw")).toHaveLength(2)
    for (const button of wrapper.findAll(".gk__draw")) {
      expect(button.text()).toContain("价格待确认")
      expect(button.attributes("disabled")).toBeDefined()
    }
    expect(wrapper.get('.gk__draw').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain('1250')
  } finally { wrapper.unmount() }
})
it('明确拒绝不误报可能扣款，也不自动重试', async () => {
  const wrapper = mountPage()
  try {
    await flushPromises()
    mocks.drawWithReceipt.mockRejectedValue({ response: { status: 400, data: { error: '积分不足', current: 0, required: 45 } } })
    await wrapper.get('.gk__draw').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('积分余额不足，本次求签未执行。')
    expect(wrapper.text()).not.toContain('请求未确认')
    expect(wrapper.get('.gk__coin').text()).toContain('0')
    expect(mocks.drawWithReceipt).toHaveBeenCalledTimes(1)
  } finally { wrapper.unmount() }
})
it('刷新不伪造累计次数；只展示回执余额、次数和新增碎片', async () => {
  const wrapper = mountPage()
  try {
    await flushPromises()
    expect(wrapper.text()).toContain('累计抽数与保底进度待确认')
    expect(wrapper.text()).toContain('省 3')
    mocks.drawWithReceipt.mockResolvedValue({ points: 97, pulls: 21,
      results: [{ petId: PETS[0].id, tier: PETS[0].tier, isNew: false, fragments: 5 }] })
    await wrapper.get('.gk__draw').trigger('click')
    await flushPromises()
    expect(wrapper.get('.gk__pity-note').text()).toContain('21')
    expect(wrapper.get('.gk__coin').text()).toContain('97')
    expect(wrapper.get('.gk__shard').text()).toContain('7')
  } finally { wrapper.unmount() }
})
it('超时后保留钱包并阻止再次发送，等待核对', async () => {
  const wrapper = mountPage()
  try {
    await flushPromises()
    mocks.drawWithReceipt.mockRejectedValue(new Error('timeout'))
    await wrapper.get('.gk__draw').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('请求未确认')
    expect(wrapper.get('.gk__coin').text()).toContain('100')
    expect(wrapper.get('.gk__draw').attributes('disabled')).toBeDefined()
    await wrapper.get('.gk__draw').trigger('click')
    expect(mocks.drawWithReceipt).toHaveBeenCalledTimes(1)
  } finally { wrapper.unmount() }
})

it('十连原序交给整合卡包，开包不重复交易', async () => {
  const wrapper = mountPage()
  try {
    await flushPromises()
    const rare = PETS.filter(p => p.tier >= 3).slice(0, 3)
    const rows = [PETS[0], ...rare, ...Array.from({ length: 6 }, () => PETS[0])].map(p => ({ petId: p.id, tier: p.tier, isNew: true, fragments: 0 }))
    mocks.drawWithReceipt.mockResolvedValue({ points: 73, pulls: 10, results: rows })
    await wrapper.findAll('.gk__draw')[1].trigger('click'); await flushPromises()
    const pack = wrapper.findComponent({ name: 'GachaPack' })
    expect(pack.exists()).toBe(true)
    expect(pack.props('cards').map((r: any) => r.pet.id)).toEqual(rows.map(r => r.petId))
    expect(wrapper.get('.gk__draw').attributes('disabled')).toBeDefined()
    pack.vm.$emit('done'); await flushPromises()
    expect(wrapper.findComponent({ name: 'GachaPack' }).exists()).toBe(false)
    expect(mocks.drawWithReceipt).toHaveBeenCalledTimes(1)
    expect(wrapper.get('.gk__coin').text()).toContain('73')
  } finally { wrapper.unmount() }
})
