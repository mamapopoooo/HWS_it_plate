import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({
  loadConfig: vi.fn(), loadCharacter: vi.fn(), getSkins: vi.fn(),
  equipSkin: vi.fn(), buySkin: vi.fn(), push: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: api.push }) }))
vi.mock('@/stores/game', () => ({
  useGameStore: () => ({
    character: { nickname: 'QA', gender: 'male', current_skin_id: 'equipped' },
    loadCharacter: api.loadCharacter,
    loadConfig: api.loadConfig,
  }),
}))
vi.mock('@/api/v3', () => ({ v3Character: api }))
import Character from './Character.vue'

beforeEach(() => {
  api.getSkins.mockResolvedValue({
    skins: ['equipped', 'owned', 'unowned'].map(id => ({ id, name: id, category: 'school', base_price: 999 })),
    owned: ['equipped', 'owned'],
  })
  api.equipSkin.mockResolvedValue(undefined)
})
afterEach(() => vi.resetAllMocks())

it('unowned skin opens the student shop without quoting or buying locally', async () => {
  const w = mount(Character)
  try {
    await flushPromises()
    const card = w.get('.skin-card:not(.owned)')
    expect(card.text()).toContain('前往集市')
    expect(card.text()).not.toContain('999')
    await card.trigger('click')
    expect(api.push).toHaveBeenCalledExactlyOnceWith({ name: 'student-shop' })
    expect(api.buySkin).not.toHaveBeenCalled()
    expect(api.equipSkin).not.toHaveBeenCalled()
  } finally { w.unmount() }
})

it('owned skin still equips, already equipped is inert', async () => {
  const w = mount(Character)
  try {
    await flushPromises()
    await w.get('.skin-card.equipped').trigger('click')
    expect(api.equipSkin).not.toHaveBeenCalled()
    await w.get('.skin-card.owned:not(.equipped)').trigger('click')
    await flushPromises()
    expect(api.equipSkin).toHaveBeenCalledExactlyOnceWith('owned')
    expect(api.loadCharacter).toHaveBeenCalledTimes(2)
    expect(api.push).not.toHaveBeenCalled()
  } finally { w.unmount() }
})

it('equip rejection keeps the character page and shows the reason', async () => {
  api.equipSkin.mockRejectedValue(new Error('合成错误'))
  const w = mount(Character)
  try {
    await flushPromises()
    await w.get('.skin-card.owned:not(.equipped)').trigger('click')
    await flushPromises()
    expect(w.get('.toast.error').text()).toBe('合成错误')
    expect(api.push).not.toHaveBeenCalled()
  } finally { w.unmount() }
})
