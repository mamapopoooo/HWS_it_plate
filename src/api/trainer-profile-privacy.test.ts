import { expect, it, vi } from 'vitest'
import { fetchProfile } from './adapter'

vi.mock('@/config/contentConfig', () => ({ EVENTS: [] }))

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ api: { get } }) }))

it('uses the verified display label by itself, preserving the HUD defaults', async () => {
  get.mockResolvedValue({ data: { trainer: {
    user_id: 'fiction-user', character_nickname: 'Lantern_7', grade: 7,
    class_name: 'Fixture 7', game_points: 42, gender: 'male'
  } } })
  expect(await fetchProfile()).toMatchObject({
    userId: 'fiction-user', displayName: 'Lantern_7', nickname: 'Lantern_7',
    realName: '', grade: 7, className: 'Fixture 7', points: 42, gender: 'male'
  })
  expect(get).toHaveBeenCalledWith('/v2/trainer/me', expect.anything())
})

it('continues to display the existing staff and legacy labels', async () => {
  get.mockResolvedValueOnce({ data: { trainer: { real_name: 'Fiction Staff' } } })
  expect((await fetchProfile()).displayName).toBe('Fiction Staff')
  get.mockResolvedValueOnce({ data: { trainer: { real_name: 'Fiction Staff', character_nickname: 'Lantern_7' } } })
  expect((await fetchProfile()).displayName).toMatch(/^Lantern_7 . Fiction Staff$/u)
})
