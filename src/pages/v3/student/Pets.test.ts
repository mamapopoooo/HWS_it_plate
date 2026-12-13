import {afterEach,expect,it,vi} from 'vitest'
import {reactive,nextTick} from 'vue'
import {mount,flushPromises} from '@vue/test-utils'
const mocks=vi.hoisted(()=>({store:null as any}))
vi.mock('@/stores/game',()=>({useGameStore:()=>mocks.store}))
vi.mock('@/api/v3', async importOriginal => {
  const api = await importOriginal<typeof import('@/api/v3')>()
  return { ...api, v3Pets: { ...api.v3Pets, getMyPets: async () => ({ pets: mocks.store.myPets }) } }
})
import Pets from './Pets.vue'
afterEach(()=>vi.clearAllMocks())
it('模拟宠物高阶和首形态同时缺失时终止为卦象，换形态可重新加载',async()=>{
  mocks.store=reactive({tiers:[],myPets:[{id:'mock-pet',template_id:'pet_qinglong',template_name:'模拟青龙',tier:3,element:'zhen',form:2,level:1,power:10,awakening_level:1,
    formImages:{1:'/mock/form1.png',2:'/mock/form2.png',3:'/mock/form3.png'}}],loadConfig:vi.fn().mockResolvedValue(undefined)})
  const wrapper=mount(Pets,{global:{stubs:{RouterLink:true}}})
  try{
    await flushPromises()
    expect(wrapper.get('img.pet-image').attributes('src')).toBe('/mock/form2.png')
    await wrapper.get('img.pet-image').trigger('error')
    expect(wrapper.get('img.pet-image').attributes('src')).toBe('/mock/form1.png')
    await wrapper.get('img.pet-image').trigger('error')
    expect(wrapper.find('img.pet-image').exists()).toBe(false)
    expect(wrapper.get('.pet-image--glyph').text()).not.toBe('')
    await nextTick();expect(wrapper.find('img.pet-image').exists()).toBe(false)
    mocks.store.myPets[0].form=3;await nextTick()
    expect(wrapper.get('img.pet-image').attributes('src')).toBe('/mock/form3.png')
  }finally{wrapper.unmount()}
})
