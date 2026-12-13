import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ getDailyQuests: vi.fn(), getWeeklyQuests: vi.fn(), claimQuest: vi.fn() }))
vi.mock('@/api', () => ({ api }))
import Quests from './Quests.vue'

it('uses the separate server progress, does not invent a goal, and cannot claim', async () => {
  const template = (id: string, condition_json: string) => ({ id, name: id, condition_json, reward_points: 10, reward_exp: 3 })
  api.getDailyQuests.mockResolvedValue({
    quests: [template('完整任务', '{"type":"battle","count":3}'), template('未知目标', '{}')],
    progress: [{ quest_id: '完整任务', progress: 3, completed: 1, claimed: 0 }],
  })
  api.getWeeklyQuests.mockResolvedValue({
    quests: [template('旧领取项', '{"type":"login"}')],
    progress: [{ quest_id: '旧领取项', progress: 1, completed: 1, claimed: 1 }],
  })
  const wrapper = mount(Quests)
  try {
    await flushPromises()
    expect(wrapper.text()).toContain('3 / 3')
    expect(wrapper.text()).toContain('未设目标')
    expect(wrapper.get('button.claim-btn').attributes('disabled')).toBeDefined()
    await wrapper.get('button.claim-btn').trigger('click')
    expect(api.claimQuest).not.toHaveBeenCalled()
    const weekly = wrapper.findAll('button').find(button => button.text() === '每周')!
    await weekly.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('1 / 1')
    expect(wrapper.get('.claimed-stamp').text()).toContain('已领取')
    expect(api.claimQuest).not.toHaveBeenCalled()
  } finally { wrapper.unmount() }
})
