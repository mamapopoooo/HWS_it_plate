import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Battle from './Battle.vue'

const data = vi.hoisted(() => ({
  myPets: Array.from({ length: 5 }, (_, i) => ({
    id: 'owned-' + i, template_name: 'Owned ' + i, tier_name: 'Tier', power: 7 + i, element: 'qian',
  })),
  loadConfig: vi.fn(async () => {}),
  loadMyPets: vi.fn(async () => {}),
}))
vi.mock('@/stores/game', () => ({ useGameStore: () => data }))
vi.mock('@/config/gameConfig', () => ({ getTrigram: () => ({ color: '#777' }) }))

describe('正式战斗阵容准备', () => {
  beforeEach(() => vi.clearAllMocks())
  it('显示本人宠物，阵容可以选择移除且在三格内', async () => {
    const wrapper = mount(Battle)
    await flushPromises()
    expect(data.loadMyPets).toHaveBeenCalledOnce()
    expect(wrapper.findAll('.pool-pet')).toHaveLength(5)
    for (const button of wrapper.findAll('.pool-pet').slice(0, 3)) await button.trigger('click')
    expect(wrapper.get('.team-count').text()).toBe('3/3')
    expect(wrapper.findAll('.pool-pet')[3].attributes('disabled')).toBeDefined()
    await wrapper.findAll('.slot-remove')[0].trigger('click')
    expect(wrapper.get('.team-count').text()).toBe('2/3')
    wrapper.unmount()
  })
  it('已选宠也不开战、不弹费用提示、不生成日志', async () => {
    const wrapper = mount(Battle)
    const confirm = vi.fn()
    vi.stubGlobal('confirm', confirm)
    await wrapper.findAll('.pool-pet')[0].trigger('click')
    const button = wrapper.get('.start-btn')
    expect(button.text()).toBe('正式对战尚未开放')
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')
    expect(confirm).not.toHaveBeenCalled()
    expect(wrapper.find('.log-section').exists()).toBe(false)
    expect(wrapper.text()).toContain('不扣积分，不计战绩')
    vi.unstubAllGlobals()
    wrapper.unmount()
  })
})
