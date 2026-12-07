/** 仅识别真实路由在交易开始前明确拒绝的响应；其他失败仍按结果未知处理。 */
export function gachaRejection(error: unknown): string | null {
  const response = (error as { response?: { status?: number; data?: { error?: unknown } } })?.response
  const message = response?.data?.error
  if (response?.status === 401 && ['未登录或登录已过期', '登录身份不存在', '游客用户不存在'].includes(String(message))) {
    return '登录状态已失效，本次抽卡被拒绝，请重新登录后再试。'
  }
  if (response?.status === 400 && message === '积分不足') {
    return '积分不足，本次抽卡未执行，请刷新余额或联系老师。'
  }
  if (response?.status === 400 && ['无效求签类型', '抽卡数量必须为1到10整数，且与类型一致'].includes(String(message))) {
    return '抽卡参数被服务器拒绝，请刷新页面；仍失败时联系管理员核对版本。'
  }
  return null
}
