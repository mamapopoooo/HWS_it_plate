import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/api/adapter', () => ({ fetchProfile: async () => ({ grade: 7 }), fetchWallet: async () => ({ points: 99 }) }))
import Shop from './Shop.vue'

const accountId = 'qa-synthetic-shop'
const orderId = '11111111-1111-4111-8111-111111111111'
const oldReceipt = 'qa-existing-receipt'
const legacy = Array.from({length:8}, (_, idx) => ({ id: 'item_'+(idx+1), name: 'QA Legacy '+(idx+1) }))
const item = { id: 'qa-live', name: 'QA Active', price: 13 }
const json = (data:unknown) => new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}})
const stubs = { RouterLink: { template: '<a><slot /></a>' } }
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('labels all legacy items without price or button and confirms the active server quote', async () => {
  localStorage.setItem('user', JSON.stringify({id:accountId}))
  const http = vi.fn(async (url:string, init?:RequestInit) => {
    if (url.endsWith('/shop/catalog')) return json({accountId,balance:99,items:[item],previewItems:legacy})
    expect(url).toBe('/api/v2/shop/buy')
    const order=JSON.parse(String(init?.body))
    expect(order).toMatchObject({itemId:item.id,quantity:1,expectedPrice:13})
    return json({success:true,orderId:order.orderId,receiptId:'qa-new-receipt',quantity:1,cost:13,newPoints:86})
  })
  vi.stubGlobal('fetch',http); const confirm=vi.fn(()=>true); vi.stubGlobal('confirm',confirm)
  const w=mount(Shop,{global:{stubs}})
  try{
    await flushPromises()
    const section=w.get('section[aria-label="正式道具"]')
    const preview=section.findAll('p').filter(p=>p.text().includes('QA Legacy'))
    expect(preview).toHaveLength(8)
    for(const [i,row] of preview.entries()){
      expect(row.text()).toBe(legacy[i].name+' · 仅展示，暂不出售')
      expect(row.find('button').exists()).toBe(false)
    }
    const button=section.get('button')
    expect(button.text()).toBe('购买 1 件')
    expect(section.text()).toContain('QA Active · 13 灵石')
    await button.trigger('click'); await flushPromises()
    expect(confirm).toHaveBeenCalledOnce()
    expect(w.get('[aria-live="polite"]').text()).toContain('qa-new-receipt')
  }finally{w.unmount()}
})

it('resolves the previous legitimate retired order by showing its original receipt', async () => {
  localStorage.setItem('user', JSON.stringify({id:accountId}))
  const old={itemId:'item_1',orderId,expectedPrice:30}
  localStorage.setItem('pet-garden-item-order:'+accountId,JSON.stringify(old))
  const http=vi.fn(async (url:string,init?:RequestInit)=>{
    if(url.endsWith('/shop/catalog'))return json({accountId,balance:99,items:[item],previewItems:legacy})
    expect(url).toBe('/api/v2/shop/buy')
    expect(JSON.parse(String(init?.body))).toEqual({...old,quantity:1})
    return json({success:true,orderId,receiptId:oldReceipt,replayed:true,quantity:1,cost:30,newPoints:101})
  })
  vi.stubGlobal('fetch',http)
  const w=mount(Shop,{global:{stubs}})
  try{
    await flushPromises()
    const retry=w.findAll('button').find(b=>b.text()==='重试同一订单')!
    await retry.trigger('click');await flushPromises()
    expect(w.get('[aria-live="polite"]').text()).toContain(oldReceipt)
    expect(w.get('.sp__wallet').text()).toContain('99')
    expect(localStorage.getItem('pet-garden-item-order:'+accountId)).toBeNull()
  }finally{w.unmount()}
})

it('never renders a synthetic wallet balance when the authorized catalog fails', async () => {
  localStorage.setItem('user',JSON.stringify({id:accountId}))
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('synthetic catalog outage')))
  const w=mount(Shop,{global:{stubs}})
  try{
    await flushPromises()
    expect(w.get('.sp__wallet').text()).toContain('暂不可用')
    expect(w.get('.sp__wallet').text()).not.toMatch(/99|\b0\b/)
    expect(w.get('section[aria-label="正式道具"]').find('button').exists()).toBe(false)
  }finally{w.unmount()}
})

it('does not show a previous account receipt or balance after an in-flight account change', async () => {
  const next='qa-second-synthetic'
  const key=(id:string)=>'pet-garden-item-order:'+id
  const other={orderId:'22222222-2222-4222-8222-222222222222',itemId:'qa-live',expectedPrice:13}
  localStorage.setItem('user',JSON.stringify({id:accountId}))
  localStorage.setItem(key(accountId),JSON.stringify({orderId,itemId:'item_1',expectedPrice:30}))
  localStorage.setItem(key(next),JSON.stringify(other))
  let resolve!: (response:Response)=>void
  const awaiting=new Promise<Response>(r=>{resolve=r})
  vi.stubGlobal('fetch',vi.fn((url:string)=>url.endsWith('/shop/catalog')?Promise.resolve(json({accountId,balance:99,items:[item],previewItems:legacy})):awaiting))
  const w=mount(Shop,{global:{stubs}})
  try{
    await flushPromises()
    await w.findAll('button').find(b=>b.text()==='重试同一订单')!.trigger('click')
    localStorage.setItem('user',JSON.stringify({id:next}))
    window.dispatchEvent(new StorageEvent('storage',{key:'user'}))
    resolve(json({success:true,orderId,receiptId:oldReceipt,replayed:true,quantity:1,cost:30,newPoints:101}))
    await flushPromises()
    expect(w.get('.sp__wallet').text()).toContain('暂不可用')
    expect(w.get('[aria-live="polite"]').text()).not.toContain(oldReceipt)
    expect(localStorage.getItem(key(accountId))).toBeNull()
    expect(JSON.parse(localStorage.getItem(key(next))!)).toEqual(other)
  }finally{w.unmount()}
})