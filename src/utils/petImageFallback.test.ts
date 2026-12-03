/**
 * 立绘回退状态机单测
 *
 * 覆盖：
 * - 高阶形态缺失 → 退回首形态一次（不循环）
 * - 首形态也缺失 → 终止为卦象占位
 * - 重复 error 不再回到上一级（防无限请求）
 * - 首形态本身缺失时直接终止
 */
import { describe, expect, it } from 'vitest'
import { formForState, initialImgState, nextImgState, type ImgState } from './petImageFallback'

describe('宠物立绘回退', () => {
  it('高阶形态缺失时退到首形态一次', () => {
    const ctx = { form: 3 }
    const s1 = nextImgState(initialImgState(), ctx)
    expect(s1).toBe('form1')
    expect(formForState(s1, ctx)).toBe(1)
  })

  it('首形态也缺失时终止为占位', () => {
    const ctx = { form: 3 }
    const s1 = nextImgState('form', ctx)
    const s2 = nextImgState(s1, ctx)
    expect(s2).toBe('failed')
    expect(formForState(s2, ctx)).toBe(0)
  })

  it('重复 error 不会回到上一级（防无限请求）', () => {
    const ctx = { form: 2 }
    let state: ImgState = initialImgState()
    const seen: ImgState[] = []
    for (let i = 0; i < 5; i += 1) {
      state = nextImgState(state, ctx)
      seen.push(state)
    }
    expect(seen).toEqual(['form1', 'failed', 'failed', 'failed', 'failed'])
  })

  it('首形态缺失时直接终止，不再尝试', () => {
    const ctx = { form: 1 }
    expect(nextImgState('form', ctx)).toBe('failed')
    expect(formForState('failed', ctx)).toBe(0)
  })
})