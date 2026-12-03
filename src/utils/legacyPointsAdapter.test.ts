import { afterEach,expect,it,vi } from 'vitest'
const mocks=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}))
vi.mock('@/composables/useAuth',()=>({useAuth:()=>({api:mocks})}))
import {syncPoints,fetchClassStudents} from '@/api/adapter'
const event={version:2 as const,studentId:'s',userId:'u',eventId:'fixture-event-001',studentNo:'0001',amount:1,reason:'测试'}
afterEach(()=>vi.resetAllMocks())
it('探测等待期间切账号仍保留原发起教师ID；暂停探测不写入',async()=>{
  let resolve!: (value: unknown)=>void
  mocks.get.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
  mocks.post.mockResolvedValueOnce({data:{success:true,results:[{eventId:event.eventId,status:'applied'}]}})
  const pending=syncPoints([event],{expectedTeacherId:'teacher-A'})
  localStorage.setItem('user',JSON.stringify({id:'teacher-B'}))
  resolve({data:{contractVersion:'teacher-points.v2',stableIdentity:true,atomicBatch:true,idempotent:true}})
  expect(await pending).toBe(true)
  expect(mocks.post).toHaveBeenCalledWith('/v2/teacher/sync-points',{records:[event],expectedTeacherId:'teacher-A'},{timeout:10000})
  mocks.post.mockClear()
  mocks.get.mockResolvedValueOnce({data:{paused:true}})
  await expect(syncPoints([event])).rejects.toThrow('暂停')
  expect(mocks.post).not.toHaveBeenCalled()
  localStorage.removeItem('user')
})
it('旧服务或暂停探测不允许发送写请求',async()=>{
  mocks.get.mockResolvedValueOnce({data:{success:true}})
  await expect(syncPoints([event])).rejects.toThrow('尚未就绪')
  expect(mocks.post).not.toHaveBeenCalled()
  mocks.get.mockRejectedValueOnce(new Error('暂停'))
  await expect(syncPoints([event])).rejects.toThrow('暂停')
  expect(mocks.post).not.toHaveBeenCalled()
})
it('旧队列核对不接受applied冒充duplicate',async()=>{
  mocks.get.mockResolvedValue({data:{contractVersion:'teacher-points.v2',stableIdentity:true,atomicBatch:true,idempotent:true}})
  mocks.post.mockResolvedValueOnce({data:{success:true,results:[{eventId:event.eventId,status:'applied'}]}})
  expect(await syncPoints([event],{duplicateOnly:true})).toBe(false)
  mocks.post.mockResolvedValueOnce({data:{success:true,results:[{eventId:event.eventId,status:'duplicate'}]}})
  expect(await syncPoints([event],{duplicateOnly:true})).toBe(true)
})
it('只透传服务端双实例ID，不从旧id或学号猜测绑定',async()=>{
  mocks.get.mockResolvedValueOnce({data:{students:[{id:'s',student_no:'0001',studentId:'s',userId:'u'},{id:'demo',student_no:'0002'}]}})
  const rows=await fetchClassStudents('demo')
  expect(rows[0]).toMatchObject({studentId:'s',userId:'u'})
  expect(rows[1].studentId).toBeUndefined()
  expect(rows[1].userId).toBeUndefined()
})
