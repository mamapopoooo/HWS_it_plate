import { afterEach, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import GachaAnimation from './GachaAnimation.vue'
import SpiritCard from './SpiritCard.vue'
import { PETS } from '@/config/gameConfig'
afterEach(()=>{vi.useRealTimers();document.body.innerHTML='';document.body.style.overflow=''})
it('静态大卡只展示卡面，无演出节点或定时器，可立即关闭并恢复焦点',async()=>{
  vi.useFakeTimers()
  const opener=document.createElement('button');document.body.append(opener);opener.focus();document.body.style.overflow='auto'
  const pet=PETS.find(p=>p.id==='pet_baihu')!
  const wrapper=mount(GachaAnimation,{attachTo:document.body,props:{tier:pet.tier,tierName:'模拟品阶',accent:'#aaa',name:pet.name,pinyin:pet.pinyin,petId:pet.id,isNew:false,fragments:7}})
  try{
    expect(wrapper.emitted('revealed')).toHaveLength(1)
    expect(document.querySelector('.cinema-slashes,.cinema-gold,.cinema-shock,.cinema-sound')).toBeNull()
    expect(document.querySelector('.card-viewer')?.textContent).toContain('灵纹 +7')
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    expect(wrapper.emitted('done')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(10000)
    expect(wrapper.emitted('revealed')).toHaveLength(1)
    expect(wrapper.emitted('done')).toHaveLength(1)
  }finally{wrapper.unmount()}
  expect(document.body.style.overflow).toBe('auto');expect(document.activeElement).toBe(opener)
})
it('普通卡缺图退化卦象，换宠重新加载',async()=>{
  const wrapper=mount(SpiritCard,{props:{pet:PETS[0]}})
  try{await wrapper.get('img').trigger('error');expect(wrapper.find('img').exists()).toBe(false);expect(wrapper.find('.spirit-fallback').exists()).toBe(true);await wrapper.setProps({pet:PETS[1]});expect(wrapper.find('img').exists()).toBe(true)}finally{wrapper.unmount()}
})
it('新卡面失败后退回正式立绘，再失败则卦象',async()=>{
  const pet=PETS.find(p=>p.id==='pet_baihu')!
  const wrapper=mount(SpiritCard,{props:{pet}})
  try{await wrapper.get('.art-printed').trigger('error');expect(wrapper.find('.art-fallback-image').exists()).toBe(true);await wrapper.get('.art-fallback-image').trigger('error');expect(wrapper.find('img').exists()).toBe(false);expect(wrapper.find('.art-fallback').exists()).toBe(true)}finally{wrapper.unmount()}
})
it('二鱼前景失败时整卡退回立绘，换宠重新加载两层',async()=>{
  const wrapper=mount(SpiritCard,{props:{pet:PETS.find(p=>p.id==='pet_yinyu')!}})
  try{
    expect(wrapper.find('.art-printed').exists()).toBe(true)
    expect(wrapper.find('.art-spirit').exists()).toBe(true)
    await wrapper.get('.art-spirit').trigger('error')
    expect(wrapper.find('.art-spirit').exists()).toBe(false)
    expect(wrapper.find('.art-fallback-image').exists()).toBe(true)
    await wrapper.get('.art-fallback-image').trigger('error')
    expect(wrapper.find('.art-fallback').exists()).toBe(true)
    await wrapper.setProps({pet:PETS.find(p=>p.id==='pet_yangyu')!})
    expect(wrapper.find('.art-spirit--light').exists()).toBe(true)
    expect(wrapper.find('.art-printed').exists()).toBe(true)
  }finally{wrapper.unmount()}
})
