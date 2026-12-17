import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/v3', () => ({ v3Rankings: api }))
vi.mock('@/stores/game', () => ({ useGameStore: () => ({ loadConfig: async () => {} }) }))
import Ranking from './Ranking.vue'

it(' announces the selected board, loading, empty rows, failure and recovered results', async () => {
  let resolveBoard!: (data: unknown) => void
  api.get.mockImplementationOnce(() => new Promise(resolve => { resolveBoard = resolve }))
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValueOnce({ rankings: [{ rank: 1, nickname: '示例', value: 12 }] })
  const wrapper = mount(Ranking)
  try {
    await flushPromises()
    const buttons = wrapper.findAll('.tab-btn')
    const status = wrapper.get('[role=status]')
    expect(buttons.map(b => b.attributes('aria-pressed'))).toEqual(['true', 'false', 'false'])
    expect(status.text()).toBe('正在加载积分榜。')
    expect(wrapper.get('.scroll-frame').attributes('aria-busy')).toBe('true')
    resolveBoard({ rankings: [] })
    await flushPromises()
    expect(status.text()).toBe('积分榜暂时没有排名。')
    expect(wrapper.text()).toContain('可以切换其他榜单查看')
    await buttons[1].trigger('click')
    await flushPromises()
    expect(buttons.map(b => b.attributes('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(status.text()).toBe('战力榜加载失败：连接中断')
    await wrapper.get('.retry-btn').trigger('click')
    await flushPromises()
    expect(status.text()).toBe('战力榜已更新，显示1条排名。')
    expect(wrapper.get('.scroll-frame').attributes('aria-busy')).toBe('false')
    expect(wrapper.get('.rank-name').text()).toBe('示例')
    expect(api.get.mock.calls).toEqual([['points'], ['power'], ['power']])
  } finally { wrapper.unmount() }
})
