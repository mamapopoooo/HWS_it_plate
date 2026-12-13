import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import Shop from './Shop.vue'

const getShop = vi.hoisted(() => vi.fn())
vi.mock('@/api/v3', () => ({ v3Character: { getShop } }))
vi.mock('@/stores/game', () => ({ useGameStore: () => ({}) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({}) }))

it('distinguishes an unconfirmed shop from a confirmed empty shop and zero balance', async () => {
  let fail: (error: Error) => void = () => {}
  getShop.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject }))
  getShop.mockResolvedValueOnce({ skins: [], owned: [], equippedSkinId: '', balance: 0, hasCharacter: true })
  const wrapper = mount(Shop)
  expect(wrapper.get('.points-value').text()).toBe('读取中…')
  expect(wrapper.text()).not.toContain('暂无皮肤上架')

  fail(new Error('request failed'))
  await flushPromises()
  expect(wrapper.get('.points-value').text()).toBe('暂不可用')
  expect(wrapper.get('.shop-feedback').text()).toContain('未能刷新商店')
  expect(wrapper.text()).not.toContain('暂无皮肤上架')

  const retry = wrapper.findAll('button').find(button => button.text() === '重新加载')
  expect(retry).toBeDefined()
  await retry?.trigger('click')
  await flushPromises()
  expect(wrapper.get('.points-value').text()).toBe('0')
  expect(wrapper.text()).toContain('暂无皮肤上架')
  expect(wrapper.text()).not.toContain('未能刷新商店')
  wrapper.unmount()
})
