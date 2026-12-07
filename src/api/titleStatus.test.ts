import { afterEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ api: mocks }) }))
import { fetchTitleStatus, saveTitle } from './adapter'

afterEach(() => vi.resetAllMocks())

it.each([null, 0, 300])('保留累计值%s，禁用称号不能因unlocked=true而开放', async (points) => {
  mocks.get.mockResolvedValue({ data: {
    current: '', lifetimePoints: points, realmKey: points === null ? null : 'jindan',
    titles: [{ id: 'draft', name: '草案', desc: '模拟', unlocked: true, enabled: false }],
  } })
  const status = await fetchTitleStatus()
  expect(status.lifetimePoints).toBe(points)
  expect(status.titles[0].unlocked).toBe(false)
})

it.each([undefined, -1, '300', Number.NaN])('错误累计%s拒绝展示', async (points) => {
  mocks.get.mockResolvedValue({ data: { current: '', lifetimePoints: points, realmKey: null, titles: [] } })
  await expect(fetchTitleStatus()).rejects.toThrow('未确认')
})

it('保存须有成功标记及原值回显，空串原样发送', async () => {
  mocks.post.mockResolvedValueOnce({ data: { success: true, title: '' } })
  await expect(saveTitle('')).resolves.toBeUndefined()
  expect(mocks.post.mock.calls[0][1]).toEqual({ title: '' })
  mocks.post.mockResolvedValueOnce({ data: { success: true, title: '不同内容' } })
  await expect(saveTitle('模拟')).rejects.toThrow('未确认')
  expect(mocks.post).toHaveBeenCalledTimes(2)
})
