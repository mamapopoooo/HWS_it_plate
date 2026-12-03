import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
const mocks = vi.hoisted(() => ({ updateStudent: vi.fn(), deleteStudent: vi.fn(), syncPoints: vi.fn(), importStudents: vi.fn(), fetchClassStudents: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/utils/teacherQueueReview', () => ({
  withQueueReview: async (_teacher: string, run: () => unknown) => run(),
}))
vi.mock('@/api/adapter', () => ({
  fetchClasses: async () => [{ id: 'demo', name: '示例班' }],
  fetchEvaluations: async () => [], ...mocks,
}))
import TeacherDesk from './TeacherDesk.vue'
beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('user', JSON.stringify({ id: 'test-teacher' }))
  mocks.fetchClassStudents.mockResolvedValue([{id:'student',studentId:'student',userId:'account',name:'示例甲',studentNo:'990001',points:10,petName:'—',petLevel:1}])
})
afterEach(() => {
  localStorage.removeItem('user')
  vi.clearAllMocks()
})
it('导入409保留粘贴内容及原名单，零新增也不伪造卡片', async () => {
  const wrapper = mount(TeacherDesk)
  const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
  try {
    await flushPromises()
    await button('导入学生').trigger('click')
    await wrapper.get('textarea').setValue('990002 示例乙')
    mocks.importStudents.mockRejectedValueOnce({ response: { data: { error: '学号已存在' } } })
    await wrapper.get('.import__ops button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('学号已存在')
    expect(wrapper.get('textarea').element.value).toBe('990002 示例乙')
    expect(wrapper.findAll('.stu')).toHaveLength(1)
    mocks.importStudents.mockResolvedValueOnce(0)
    await wrapper.get('.import__ops button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('本次未新增学生')
    expect(wrapper.findAll('.stu')).toHaveLength(1)
  } finally { wrapper.unmount() }
})
it('待提交先持久化；丢响应后重试沿用事件，确认前不显示假余额', async () => {
  localStorage.setItem('user', JSON.stringify({id:'test-teacher'}))
  localStorage.removeItem('mojing-teacher-points-test-teacher')
  let wrapper = mount(TeacherDesk)
  try {
    await flushPromises()
    await wrapper.findAll('button').find(b=>b.text()==='+5')!.trigger('click')
    const saved=JSON.parse(localStorage.getItem('mojing-teacher-points-test-teacher')!)
    expect(saved[0]).toMatchObject({version:2,studentId:'student',userId:'account',studentNo:'990001',amount:5})
    expect(wrapper.get('.stu__points').text()).toBe('10')
    mocks.syncPoints.mockRejectedValueOnce(new Error('响应丢失'))
    await wrapper.get('.td__flush').trigger('click'); await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('响应丢失')
    wrapper.unmount(); wrapper=mount(TeacherDesk); await flushPromises()
    mocks.syncPoints.mockResolvedValueOnce(true)
    await wrapper.get('.td__flush').trigger('click'); await flushPromises()
    expect(mocks.syncPoints).toHaveBeenNthCalledWith(1,saved,{expectedTeacherId:'test-teacher'})
    expect(mocks.syncPoints).toHaveBeenNthCalledWith(2,saved,{expectedTeacherId:'test-teacher'})
    expect(JSON.parse(localStorage.getItem('mojing-teacher-points-test-teacher')!)).toEqual([])
  } finally { wrapper.unmount(); localStorage.removeItem('user'); localStorage.removeItem('mojing-teacher-points-test-teacher') }
})
it('没有真实双实例绑定的名单不能生成可发送事件', async () => {
  mocks.fetchClassStudents.mockResolvedValue([{id:'student',name:'示例甲',studentNo:'990001',points:10,petName:'—',petLevel:1}])
  const wrapper=mount(TeacherDesk)
  try {
    await flushPromises()
    await wrapper.findAll('button').find(b=>b.text()==='+5')!.trigger('click')
    expect(wrapper.get('[role=alert]').text()).toContain('身份绑定')
    expect(localStorage.getItem('mojing-teacher-points-test-teacher')).toBeNull()
  } finally { wrapper.unmount() }
})
it('正常同步隔离旧记录；未入账旧事件经明确核对归档，不能自动重绑或补发', async () => {
  const key='mojing-teacher-points-test-teacher'
  const old={eventId:'old-event-123456789',studentNo:'old-number',amount:3,reason:'旧记录'}
  const bound={version:2,studentId:'student',userId:'account',eventId:'bound-event-123456',studentNo:'990001',amount:5,reason:'记录'}
  localStorage.setItem(key,JSON.stringify([old,bound]))
  const wrapper=mount(TeacherDesk)
  try {
    await flushPromises()
    mocks.syncPoints.mockResolvedValueOnce(true)
    await wrapper.get('.td__flush').trigger('click');await flushPromises()
    expect(mocks.syncPoints).toHaveBeenLastCalledWith([bound],{expectedTeacherId:'test-teacher'})
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([old])
    mocks.syncPoints.mockRejectedValueOnce({response:{status:409,data:{code:'LEGACY_REVIEW_REQUIRED',error:'旧记录待核对'}}})
    await wrapper.findAll('button').find(b=>b.text()==='核对下一条旧记录')!.trigger('click');await flushPromises()
    expect(mocks.syncPoints).toHaveBeenLastCalledWith([old],{duplicateOnly:true,expectedTeacherId:'test-teacher'})
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([old])
    await wrapper.findAll('button').find(b=>b.text()==='已人工核对，保留原记录并归档')!.trigger('click');await flushPromises()
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([])
    expect(JSON.parse(localStorage.getItem(key+'-reviewed-legacy')!)[0].record).toEqual(old)
    expect(mocks.syncPoints).toHaveBeenCalledTimes(2)
  } finally {wrapper.unmount()}
})
it('旧队列只有明确duplicate回执才自动移除', async () => {
  const key='mojing-teacher-points-test-teacher'
  const old={eventId:'old-event-duplicate',studentNo:'old-number',amount:3,reason:'旧记录'}
  localStorage.setItem(key,JSON.stringify([old]))
  const wrapper=mount(TeacherDesk)
  try {
    await flushPromises()
    mocks.syncPoints.mockResolvedValueOnce(false)
    await wrapper.findAll('button').find(b=>b.text()==='核对下一条旧记录')!.trigger('click');await flushPromises()
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([old])
    mocks.syncPoints.mockResolvedValueOnce(true)
    await wrapper.findAll('button').find(b=>b.text()==='核对下一条旧记录')!.trigger('click');await flushPromises()
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([])
  } finally {wrapper.unmount()}
})
it('身份冲突保留原事件，不能使用通用拒绝移除入口', async () => {
  const key='mojing-teacher-points-test-teacher'
  const bound={version:2,studentId:'student',userId:'account',eventId:'bound-event-123456',studentNo:'990001',amount:5,reason:'记录'}
  localStorage.setItem(key,JSON.stringify([bound]))
  const wrapper=mount(TeacherDesk)
  try {
    await flushPromises()
    mocks.syncPoints.mockRejectedValueOnce({response:{status:409,data:{success:false,code:'IDENTITY_CHANGED',rejectedEventId:bound.eventId,error:'身份不匹配'}}})
    await wrapper.get('.td__flush').trigger('click');await flushPromises()
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([bound])
    expect(wrapper.findAll('button').some(b=>b.text()==='移除待提交记录')).toBe(false)
  } finally {wrapper.unmount()}
})
it('修改/删除拒绝时保留真实名单并展示服务端原因', async () => {
  const wrapper = mount(TeacherDesk)
  const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
  try {
    await flushPromises()
    await wrapper.get('.stu__who').trigger('click')
    const inputs = wrapper.findAll('.stu__input')
    await inputs[0].setValue('修改后的名字')
    await inputs[1].setValue('990002')
    mocks.updateStudent.mockRejectedValue({ response: { data: { error: '请到名单管理修改学号' } } })
    await button('保存').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('请到名单管理')
    await button('取消').trigger('click')
    expect(wrapper.text()).toContain('示例甲')
    expect(wrapper.text()).not.toContain('修改后的名字')
    await wrapper.get('.stu__who').trigger('click')
    await button('删除').trigger('click')
    mocks.deleteStudent.mockRejectedValue({ response: { data: { error: '还有登录身份，旧接口不删' } } })
    await button('确认删除？').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('还有登录身份')
    expect(wrapper.findAll('.stu').length).toBe(1)
  } finally { wrapper.unmount() }
})
