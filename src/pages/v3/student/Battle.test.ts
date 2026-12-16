import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Battle from './Battle.vue'

const data = vi.hoisted(() => ({
  myPets: Array.from({ length: 5 }, (_, i) => ({
    id: 'owned-' + i, template_name: 'Owned ' + i, tier_name: 'Tier', power: 7 + i, element: 'qian',
  })),
  request: vi.fn(),
  loadConfig: vi.fn(async () => {}),
  loadMyPets: vi.fn(async () => {}),
}))
vi.mock('@/api', () => ({ API_ROOT: '/api', request: data.request }))
vi.mock('@/stores/game', () => ({ useGameStore: () => data }))
vi.mock('@/config/gameConfig', () => ({ getTrigram: () => ({ color: '#777' }) }))

describe('正式战斗阵容准备', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    data.request.mockResolvedValue({ rosterReady: true, requiredPets: 3, modes: { ranked: 'closed', friendly: 'closed' } })
  })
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
    try {
      await flushPromises()
      for (const pet of wrapper.findAll('.pool-pet').slice(0, 3)) await pet.trigger('click')
      expect(wrapper.get('.team-count').text()).toBe('3/3')
      const actions = wrapper.get('.action-area')
      expect(actions.get('[role="status"]').text()).toContain('排位赛与友谊赛暂未开放')
      expect(actions.findAll('button')).toHaveLength(0)
      expect(wrapper.find('.log-section').exists()).toBe(false)
      expect(actions.text()).toContain('不扣积分，不计战绩')
      expect(confirm).not.toHaveBeenCalled()
      expect(data.request).toHaveBeenCalledExactlyOnceWith('/api/v3/pvp/availability', { cache: 'no-store' })
    } finally { vi.unstubAllGlobals(); wrapper.unmount() }
  })
  it('无法确认开放状态时不提供开战动作，只能重试状态查询', async () => {
    data.request.mockRejectedValueOnce(new Error('offline'))
    const w = mount(Battle)
    try {
      await flushPromises()
      const actions = w.get('.action-area')
      expect(actions.get('[role="status"]').text()).toContain('当前不能开始对局')
      expect(actions.findAll('button').map(b => b.text())).toEqual(['重新查询开放状态'])
      await actions.get('button').trigger('click')
      await flushPromises()
      expect(actions.get('[role="status"]').text()).toContain('暂未开放')
      expect(actions.findAll('button')).toHaveLength(0)
      expect(data.request.mock.calls).toEqual(Array(2).fill(['/api/v3/pvp/availability', { cache: 'no-store' }]))
    } finally { w.unmount() }
  })
})
