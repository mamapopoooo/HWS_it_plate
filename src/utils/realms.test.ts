/**
 * 修行境界单测：档位边界必须与 docs/seeds/realms.json 一致
 * 练气 0 / 筑基 100 / 金丹 300 / 元婴 500 / 化神 800 / 大乘 1000
 */
import { describe, expect, it } from 'vitest'
import { REALMS, realmOf, realmProgress } from '@/config/gameConfig'

describe('修行境界', () => {
  it('档位与门槛符合 seeds', () => {
    expect(REALMS.map((r) => [r.name, r.min])).toEqual([
      ['练气', 0],
      ['筑基', 100],
      ['金丹', 300],
      ['元婴', 500],
      ['化神', 800],
      ['大乘', 1000],
    ])
  })

  it('边界取"达到即进入"', () => {
    expect(realmOf(0).name).toBe('练气')
    expect(realmOf(99).name).toBe('练气')
    expect(realmOf(100).name).toBe('筑基')
    expect(realmOf(299).name).toBe('筑基')
    expect(realmOf(300).name).toBe('金丹')
    expect(realmOf(499).name).toBe('金丹')
    expect(realmOf(500).name).toBe('元婴')
    expect(realmOf(799).name).toBe('元婴')
    expect(realmOf(800).name).toBe('化神')
    expect(realmOf(999).name).toBe('化神')
    expect(realmOf(1000).name).toBe('大乘')
    expect(realmOf(9999).name).toBe('大乘')
  })

  it('负数按首档处理，不抛错', () => {
    expect(realmOf(-5).name).toBe('练气')
  })

  it('进度：距下一境界的剩余分与百分比', () => {
    const p = realmProgress(150)
    expect(p.current.name).toBe('筑基')
    expect(p.next?.name).toBe('金丹')
    expect(p.remain).toBe(150)
    expect(p.percent).toBe(25)
  })

  it('已满级时无下一境界', () => {
    const p = realmProgress(1200)
    expect(p.current.name).toBe('大乘')
    expect(p.next).toBeNull()
    expect(p.percent).toBe(100)
  })
})