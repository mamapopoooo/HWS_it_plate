import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { PETS } from '@/config/gameConfig'
import GachaPack from './GachaPack.vue'
const common = PETS.find(p => p.tier === 1)!
const rare = PETS.find(p => p.tier === 3)!
const highest = PETS.find(p => p.tier === 4)!
const cards = [common,rare,common,highest,...Array.from({length:6},()=>common)].map(pet=>({pet,tier:pet.tier,isNew:false,fragments:3}))
afterEach(()=>{vi.useRealTimers();document.body.innerHTML='';document.body.style.overflow=''})
it('十连整包依次排开，未点卡不预播稀有，普通卡不触发特效', async()=>{
  vi.useFakeTimers()
  const wrapper=mount(GachaPack,{props:{cards},global:{stubs:{Teleport:true,GachaAnimation:true}}})
  try{
    expect(wrapper.find('.pack-seal').exists()).toBe(true)
    expect(wrapper.findComponent({name:'GachaAnimation'}).exists()).toBe(false)
    await wrapper.get('.pack-seal').trigger('click')
    expect(wrapper.findAll('.pack-card')).toHaveLength(10)
    await vi.advanceTimersByTimeAsync(1300)
    expect(wrapper.findAll('.pack-card.is-open')).toHaveLength(0)
    expect(wrapper.findAll('.pack-front')).toHaveLength(0)
    expect(wrapper.findAll('[data-tier]')).toHaveLength(0)
    expect(wrapper.findAll('.sealed-back')).toHaveLength(10)
    expect(wrapper.findComponent({name:'GachaAnimation'}).exists()).toBe(false)
    await wrapper.findAll('.pack-card')[0].trigger('click')
    await vi.advanceTimersByTimeAsync(600)
    expect(wrapper.findAll('.pack-card.is-open')).toHaveLength(1)
    expect(wrapper.findComponent({name:'GachaAnimation'}).exists()).toBe(false)
    expect(wrapper.get('.pack-done').attributes('disabled')).toBeDefined()
    // 包内还有更高阶，但只演出用户点击的这一张。
    await wrapper.findAll('.pack-card')[1].trigger('click')
    await vi.advanceTimersByTimeAsync(100)
    expect(wrapper.findComponent({name:'GachaAnimation'}).exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(80)
    const effect=wrapper.findComponent({name:'GachaAnimation'})
    expect(effect.props('petId')).toBe(rare.id)
    expect(wrapper.findAll('.pack-front')).toHaveLength(1)
    effect.vm.$emit('revealed');await flushPromises()
    expect(wrapper.get('.pack').attributes('inert')).toBeDefined()
    expect(wrapper.get('.pack').attributes('aria-hidden')).toBe('true')
    expect(effect.props('immediate')).toBe(true)
    wrapper.findComponent({name:'GachaAnimation'}).vm.$emit('done');await flushPromises()
    expect(wrapper.findAll('.pack-card.is-open')).toHaveLength(2)
    expect(wrapper.get('.pack').attributes('inert')).toBeUndefined()
    expect(wrapper.findAll('.pack-front')).toHaveLength(2)
    expect(wrapper.findAll('.pack-card')[3].classes()).not.toContain('is-open')
    expect(wrapper.emitted('done')).toBeUndefined()
    for(const index of [2,3,4,5,6,7,8,9]){
      await wrapper.findAll('.pack-card')[index].trigger('click');await vi.advanceTimersByTimeAsync(600)
      const animation=wrapper.findComponent({name:'GachaAnimation'})
      if(animation.exists()){expect(animation.props('petId')).toBe(highest.id);animation.vm.$emit('done');await flushPromises()}
    }
    await wrapper.get('.pack-done').trigger('click')
    expect(wrapper.emitted('done')).toHaveLength(1)
  }finally{wrapper.unmount()}
  expect(document.body.style.overflow).toBe('')
  expect(vi.getTimerCount()).toBe(0)
})
