import { expect, it } from 'vitest'
import { gachaRejection } from './gachaFailure'

it('只识别路由明确无交易的认证和参数/余额拒绝', () => {
  expect(gachaRejection({ response: { status: 401, data: { error: '未登录或登录已过期' } } })).toContain('重新登录')
  expect(gachaRejection({ response: { status: 400, data: { error: '积分不足' } } })).toContain('未执行')
  expect(gachaRejection({ response: { status: 400, data: { error: '无效求签类型' } } })).toContain('参数')
})

it('超时、5xx、非约定错误和无效成功回执均不宣称未扣款', () => {
  for (const error of [undefined, new Error('timeout'), new Error('求签回执不完整'),
    { response: { status: 500, data: { error: '积分不足' } } },
    { response: { status: 400, data: { error: '其他错误' } } },
    { response: { status: 401, data: '<html>proxy error</html>' } },
  ]) expect(gachaRejection(error)).toBeNull()
})
