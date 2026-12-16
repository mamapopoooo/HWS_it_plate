import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { DEMO_PROFILE } from '@/api/demo'
const local = vi.hoisted(() => ({ push: vi.fn(), getMyPets: vi.fn(async () => ({ pets: [] as { template_id: string }[] })) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: local.push }) }))
vi.mock('@/api/v3', () => ({ v3Pets: { getMyPets: local.getMyPets }, v3Events: { getActive: async () => ({ events: [] }) } }))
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

it.each([false, true])('战斗入口与本地演练分开：有宠物=%s', async (owned) => {
  local.getMyPets.mockResolvedValueOnce({ pets: owned ? [{ template_id: 'fixture-pet' }] : [] })
  local.push.mockClear()
  const wrapper = mount(GameLobby, {
    global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  try {
    await flushPromises()
    expect(wrapper.get('.cta a[href="/student/battle"]').text()).toBe('对战状态与阵容')
    const practice = wrapper.findAll('.cta button').find(button => button.text() === '斗法演练')
    expect(Boolean(practice)).toBe(owned)
    if (practice) {
      await practice.trigger('click')
      expect(local.push).toHaveBeenCalledExactlyOnceWith('/duel')
    } else expect(local.push).not.toHaveBeenCalled()
  } finally { wrapper.unmount() }
})
