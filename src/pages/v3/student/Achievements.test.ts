import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ getMyAchievements: vi.fn(), claimAchievement: vi.fn() }))
vi.mock('@/api', () => ({ api }))
import Achievements from './Achievements.vue'

it('treats null completion as locked and never claims from the read-only page', async () => {
  api.getMyAchievements.mockResolvedValue({ achievements: [
    { id: 'locked', name: '待解锁项', category: 'battle', completed_at: null },
    { id: 'done', name: '已解锁项', category: 'collection', completed_at: 1700000000000 },
  ] })
  const w = mount(Achievements)
  try {
    await flushPromises()
    expect(w.get('.achievement-card.locked').text()).toContain('未解锁')
    expect(w.get('.achievement-card.locked').find('.claim-btn').exists()).toBe(false)
    const claim = w.get('.achievement-card.unlocked .claim-btn')
    expect(claim.attributes('disabled')).toBeDefined()
    await claim.trigger('click')
    expect(api.claimAchievement).not.toHaveBeenCalled()
    expect(w.text()).not.toContain('已领取')
  } finally { w.unmount() }
})
