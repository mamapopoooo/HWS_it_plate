import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import Shop from './Shop.vue'

const { getShop, buySkin } = vi.hoisted(() => ({ getShop: vi.fn(), buySkin: vi.fn() }))
vi.mock('@/api/v3', () => ({ v3Character: { getShop, buySkin } }))
vi.mock('@/stores/game', () => ({ useGameStore: () => ({}) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({}) }))

it('distinguishes an unconfirmed shop from a confirmed empty shop and zero balance', async () => {
  let fail: (error: Error) => void = () => {}
  getShop.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject }))
  getShop.mockResolvedValueOnce({ skins: [], owned: [], equippedSkinId: '', balance: 0, hasCharacter: true })
  const wrapper = mount(Shop)
  expect(wrapper.get('.points-value').text()).toBe('读取中…')
  expect(wrapper.text()).not.toContain('暂无皮肤上架')

  fail(new Error('request failed'))
  await flushPromises()
  expect(wrapper.get('.points-value').text()).toBe('暂不可用')
  expect(wrapper.get('.shop-feedback').text()).toContain('未能刷新商店')
  expect(wrapper.text()).not.toContain('暂无皮肤上架')

  const retry = wrapper.findAll('button').find(button => button.text() === '重新加载')
  expect(retry).toBeDefined()
  await retry?.trigger('click')
  await flushPromises()
  expect(wrapper.get('.points-value').text()).toBe('0')
  expect(wrapper.text()).toContain('暂无皮肤上架')
  expect(wrapper.text()).not.toContain('未能刷新商店')
  wrapper.unmount()
})

afterEach(() => { localStorage.clear(); vi.clearAllMocks() })
const previewShop=(name:string, balance:number)=>({skins:[{id:name,name,theme:'school',image:'/fiction.webp',basePrice:20,price:10}],owned:[],equippedSkinId:'',balance,hasCharacter:true})
function syntheticAccount(id:string, signal=false) {
  localStorage.setItem('token','fixture-session-'+id)
  localStorage.setItem('user',JSON.stringify({id}))
  if(signal) window.dispatchEvent(new StorageEvent('storage',{key:'user'}))
}

it('closes an old confirmation immediately when another account replaces the local session', async () => {
  syntheticAccount('A')
  getShop.mockResolvedValueOnce(previewShop('synthetic-old',100)).mockResolvedValueOnce(previewShop('synthetic-new',55))
  const w=mount(Shop)
  try{
    await flushPromises()
    await w.findAll('button').find(b=>b.text()==='购买')!.trigger('click')
    expect(w.find('.modal-overlay').exists()).toBe(true)
    syntheticAccount('B',true);await flushPromises()
    expect(w.find('.modal-overlay').exists()).toBe(false)
    expect(w.text()).not.toContain('synthetic-old')
    expect(w.get('.points-value').text()).toBe('暂不可用')
    expect(buySkin).not.toHaveBeenCalled()
    await w.findAll('button').find(b=>b.text()==='重新加载')!.trigger('click');await flushPromises()
    expect(w.text()).toContain('synthetic-new')
    expect(w.get('.points-value').text()).toBe('55')
  }finally{w.unmount()}
})

it('ignores a legitimate catalog result that arrives after the student account has changed', async () => {
  syntheticAccount('A')
  let complete!: (data: ReturnType<typeof previewShop>)=>void
  getShop.mockImplementationOnce(()=>new Promise(r=>{complete=r})).mockResolvedValueOnce(previewShop('synthetic-new',55))
  const w=mount(Shop)
  try{
    syntheticAccount('B',true);await flushPromises()
    await w.findAll('button').find(b=>b.text()==='重新加载')!.trigger('click');await flushPromises()
    complete(previewShop('synthetic-old',100));await flushPromises()
    expect(w.text()).not.toContain('synthetic-old')
    expect(w.text()).toContain('synthetic-new')
    expect(w.get('.points-value').text()).toBe('55')
  }finally{w.unmount()}
})
it('drops an old legitimate purchase response from the next student view', async () => {
  syntheticAccount('A')
  getShop.mockResolvedValueOnce(previewShop('synthetic-old',100)).mockResolvedValueOnce(previewShop('synthetic-new',55))
  let complete!: (data: {newPoints:number})=>void
  buySkin.mockImplementationOnce(()=>new Promise(r=>{complete=r}))
  const w=mount(Shop)
  try{
    await flushPromises()
    await w.findAll('button').find(b=>b.text()==='购买')!.trigger('click')
    await w.get('.modal-confirm').trigger('click')
    expect(buySkin).toHaveBeenCalledWith('synthetic-old',10)
    syntheticAccount('B',true);await flushPromises()
    await w.findAll('button').find(b=>b.text()==='重新加载')!.trigger('click');await flushPromises()
    complete({newPoints:90});await flushPromises()
    expect(w.get('.points-value').text()).toBe('55')
    expect(w.text()).not.toContain('synthetic-old')
    expect(getShop).toHaveBeenCalledTimes(2)
  }finally{w.unmount()}
})
