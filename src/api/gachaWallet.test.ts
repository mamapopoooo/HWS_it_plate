import { expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ api: { get: mocks.get } }) }))
import { fetchGachaWallet } from './adapter'

it('真实零余额保留零，严格消费钱包无演示回落', async () => {
  mocks.get.mockResolvedValue({ data: { points: 0, shards: 0, prices: { single: 5, ten: 45 } } })
  expect(await fetchGachaWallet()).toEqual({ points: 0, shards: 0, prices: { single: 5, ten: 45 } })
  expect(mocks.get).toHaveBeenCalledWith('/v2/wallet', expect.any(Object))
})
it('超时和残缺钱包拒绝消费，不返回1250/12', async () => {
  mocks.get.mockRejectedValue(new Error('timeout'))
  await expect(fetchGachaWallet()).rejects.toThrow('timeout')
  mocks.get.mockResolvedValue({ data: { points: 1250 } })
  await expect(fetchGachaWallet()).rejects.toThrow('钱包或价目未确认')
})
