import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
const api = vi.hoisted(() => ({ fetchConfirmedOwned: vi.fn() }))
vi.mock('@/api/adapter', () => api)
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
import Collection from './Collection.vue'

it('does not pretend to own demo pets while the account request is pending or fails', async () => {
  let reject!: (reason: Error) => void
  api.fetchConfirmedOwned.mockReturnValue(new Promise((_, fail) => { reject = fail }))
  const w = mount(Collection)
  try {
    expect(w.text()).toContain('正在读取持有状态')
    expect(w.findAll('.card img')).toHaveLength(0)
    reject(new Error('fixture unavailable'))
    await flushPromises()
    expect(w.get('[role="status"]').text()).toContain('暂时无法读取持有状态')
    expect(w.findAll('.card__lv')).toHaveLength(0)
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
    api.fetchConfirmedOwned.mockResolvedValue({ pet_huan: 2 })
    await w.get('.col__retry').trigger('click')
    await flushPromises()
    expect(w.get('[role="status"]').text()).toContain('已收集 1 只')
    expect(w.get('input[type="checkbox"]').attributes('disabled')).toBeUndefined()
  } finally { w.unmount() }
})

it('keeps genuine owned cards and uses a glyph for a known unpublished portrait', async () => {
  api.fetchConfirmedOwned.mockResolvedValue({ pet_huan: 2 })
  const w = mount(Collection)
  try {
    await flushPromises()
    expect(w.text()).toContain('已收集 1 只')
    const card = w.findAll('.card').find(item => item.text().includes('Lv.2'))
    expect(card?.find('img').exists()).toBe(false)
    expect(card?.find('.card__glyph').exists()).toBe(true)
  } finally { w.unmount() }
})
