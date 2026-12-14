import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({
  loadConfig: vi.fn(), loadCharacter: vi.fn(), getSkins: vi.fn(), getShop: vi.fn(),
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
  })
  api.getShop.mockResolvedValue({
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

it('unknown authenticated ownership does not route to the shop or equip', async () => {
  api.getShop.mockRejectedValue(new Error('合成不可用'))
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  const w = mount(Character)
  try {
    await flushPromises()
    expect(w.findAll('.skin-card.unknown')).toHaveLength(2)
    expect(w.text()).not.toContain('前往集市')
    await w.get('.skin-card.unknown').trigger('click')
    expect(api.push).not.toHaveBeenCalled()
    expect(api.equipSkin).not.toHaveBeenCalled()
    expect(api.buySkin).not.toHaveBeenCalled()
  } finally { w.unmount(); consoleError.mockRestore() }
})

it('unreleased art stays labelled without requesting four missing PNGs', async () => {
  const pending = ['skin_season_m', 'skin_season_f', 'skin_graduate_m', 'skin_graduate_f']
  api.getSkins.mockResolvedValue({ skins: [...pending, 'skin_school_m'].map(id => ({ id, name: id, image: '/' + id + '.png' })) })
  api.getShop.mockResolvedValue({ owned: ['skin_season_m'] })
  const w = mount(Character)
  try {
    await flushPromises()
    expect(w.findAll('.skin-preview-small .skin-art-pending')).toHaveLength(4)
    expect(w.findAll('.skin-preview-small img')).toHaveLength(1)
    expect(w.get('.skin-card.owned').text()).toContain('已拥有')
    await w.get('.skin-card.owned').trigger('click')
    expect(api.equipSkin).toHaveBeenCalledExactlyOnceWith('skin_season_m')
  } finally { w.unmount() }
})

it('shows a retired owned skin only from the private wardrobe metadata and lets the owner equip it', async () => {
  api.getShop.mockResolvedValue({ owned: ['retired-owned'], ownedArchivedSkins: [
    { id: 'retired-owned', name: '合成已下架皮肤', theme: 'school', image: '/fixture.webp', gender: 'male' },
    { id: 'retired-unowned', name: '不可看的合成皮肤', theme: 'school', image: '/fixture.webp', gender: 'male' },
  ] })
  const w = mount(Character)
  try {
    await flushPromises()
    const card = w.findAll('.skin-card').find(c => c.text().includes('合成已下架皮肤'))!
    expect(card.text()).toContain('已下架')
    expect(w.text()).not.toContain('不可看的合成皮肤')
    await card.trigger('click')
    await flushPromises()
    expect(api.equipSkin).toHaveBeenCalledExactlyOnceWith('retired-owned')
    expect(api.buySkin).not.toHaveBeenCalled()
    expect(api.push).not.toHaveBeenCalled()
  } finally { w.unmount() }
})
