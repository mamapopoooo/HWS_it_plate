/**
 * 立绘回退状态机（纯函数，便于单测）
 *
 * 规则：
 * - 当前形态缺失 → 允许退到首形态一次
 * - 首形态也缺失 → 终止为卦象占位，不再发请求
 * - 重复 error 不会回到上一级，杜绝循环请求
 */

export type ImgState = 'form' | 'form1' | 'failed'

export interface FallbackContext {
  /** 当前形态（1 起） */
  form: number
}

/** 初始状态 */
export function initialImgState(): ImgState {
  return 'form'
}

/**
 * 处理一次加载失败。
 * @returns 下一个状态；`failed` 表示应显示占位、不再渲染 img
 */
export function nextImgState(current: ImgState, ctx: FallbackContext): ImgState {
  if (current === 'form' && ctx.form > 1) return 'form1'
  return 'failed'
}

/** 当前状态对应要请求的形态号；`failed` 返回 0（不请求） */
export function formForState(state: ImgState, ctx: FallbackContext): number {
  if (state === 'failed') return 0
  if (state === 'form1') return 1
  return ctx.form
}
