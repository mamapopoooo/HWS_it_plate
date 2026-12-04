/**
 * 称号解锁规则单测：等级 / 境界 / 活动三类
 */
import { describe, expect, it } from 'vitest'
import { TITLES, defaultTitle, titleUnlocked, unlockedTitles } from '@/config/gameConfig'

describe('称号', () => {
  const base = { level: 1, realmKey: 'lianqi', events: [] as string[] }

  it('等级称号按等级解锁', () => {
    const lv3 = TITLES.find((t) => t.id === 't_lv3')!
    expect(titleUnlocked(lv3, { ...base, level: 2 })).toBe(false)
    expect(titleUnlocked(lv3, { ...base, level: 3 })).toBe(true)
  })

  it('境界称号按境界高低解锁（低境界不能拿高境界称号）', () => {
    const jindan = TITLES.find((t) => t.id === 't_realm_jindan')!
    expect(titleUnlocked(jindan, { ...base, realmKey: 'zhuji' })).toBe(false)
    expect(titleUnlocked(jindan, { ...base, realmKey: 'jindan' })).toBe(true)
    expect(titleUnlocked(jindan, { ...base, realmKey: 'dacheng' })).toBe(true)
  })

  it('活动称号只认活动 key', () => {
    const evt = TITLES.find((t) => t.id === 't_evt_liangyi')!
    expect(titleUnlocked(evt, base)).toBe(false)
    expect(titleUnlocked(evt, { ...base, events: ['event_liangyi'] })).toBe(true)
  })

  it('新号至少解锁"初入山门"，默认称号按"境界优先"取山客', () => {
    expect(unlockedTitles(base).map((t) => t.name)).toContain('初入山门')
    // 默认规则：已解锁里境界最高的那个（练气 → 山客）
    expect(defaultTitle(base)?.name).toBe('山客')
  })

  it('默认称号优先取境界最高的那个', () => {
    const t = defaultTitle({ level: 5, realmKey: 'yuanying', events: [] })
    expect(t?.name).toBe('凌云')
  })
})