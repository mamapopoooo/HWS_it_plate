import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { DEMO_PROFILE } from '@/api/demo'
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/api/adapter', () => ({
  fetchProfile: async () => DEMO_PROFILE,
  fetchCharacter: async () => null,
  fetchEvents: async () => [],
  fetchTitleStatus: async () => ({ realmKey: null, lifetimePoints: null, current: '', titles: [] }),
}))
import GameLobby from './GameLobby.vue'

it('背景切换常显，三态往返保留按压状态且未知境界显示未定', async () => {
  const wrapper = mount(GameLobby, { global: { stubs: { RouterLink: true } } })
  try {
    await flushPromises()
    expect(wrapper.get('.hud__sub').text()).toContain('未定')
    const buttons = wrapper.findAll('.bg-switch button')
    for (const index of [0, 2, 1, 0, 1]) {
      await buttons[index].trigger('click')
      expect(buttons[index].attributes('aria-pressed')).toBe('true')
      expect(wrapper.find('video').exists()).toBe(index === 1)
    }
  } finally { wrapper.unmount() }
})
