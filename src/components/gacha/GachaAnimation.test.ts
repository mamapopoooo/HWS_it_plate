import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import GachaAnimation from './GachaAnimation.vue'
import SpiritCard from './SpiritCard.vue'
import { PETS } from '@/config/gameConfig'
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; document.body.style.overflow = '' })
it('高阶全屏演出在800ms内不能跳过，揭晓后等待确认并恢复焦点与滚动', async () => {
  vi.useFakeTimers()
  const opener = document.createElement('button'); document.body.append(opener); opener.focus()
  document.body.style.overflow = 'auto'
  const pet = PETS.find(p => p.tier === 3)!
  const wrapper = mount(GachaAnimation, { attachTo: document.body, props: { tier: pet.tier, tierName: '模拟品阶', accent: '#365', name: pet.name, pinyin: pet.pinyin, petId: pet.id, isNew: false, fragments: 7 } })
  try {
    await vi.advanceTimersByTimeAsync(1)
    expect(document.querySelector('.summon--rare')).not.toBeNull()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('done')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(2100)
    expect(document.querySelector('.summon')?.getAttribute('data-phase')).toBe('reveal')
    expect(document.querySelector('.spirit-new')).toBeNull()
    expect(document.querySelector('.summon')?.textContent).toContain('灵纹 +7')
    await vi.advanceTimersByTimeAsync(6000)
    expect(wrapper.emitted('done')).toBeUndefined()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.advanceTimersByTimeAsync(400)
    expect(wrapper.emitted('done')).toHaveLength(1)
  } finally { wrapper.unmount() }
  expect(document.body.style.overflow).toBe('auto')
  expect(document.activeElement).toBe(opener)
  expect(vi.getTimerCount()).toBe(0)
})
it('卡面缺图回退卦象，不显示破图；换宠物重新加载', async () => {
  const wrapper = mount(SpiritCard, { props: { pet: PETS[0], isNew: true } })
  await wrapper.get('img').trigger('error')
  expect(wrapper.find('img').exists()).toBe(false)
  expect(wrapper.find('.spirit-fallback').exists()).toBe(true)
  await wrapper.setProps({ pet: PETS[1] })
  expect(wrapper.find('img').exists()).toBe(true)
  wrapper.unmount()
})

it('出金按蓄势、短停、冲击、显名排序，音效随阶段且身份仅揭晓一次', async () => {
  vi.useFakeTimers()
  const audio = { cue: vi.fn(), resume: vi.fn(), stop: vi.fn(), dispose: vi.fn() }
  const pet = PETS.find(p => p.tier === 3)!
  const wrapper = mount(GachaAnimation,{attachTo:document.body,props:{tier:3,tierName:'模拟品阶',accent:'#ab8',name:pet.name,pinyin:pet.pinyin,petId:pet.id,audio,sound:true,immediate:true}})
  try {
    expect(document.querySelector('.cinema')?.getAttribute('data-phase')).toBe('gather')
    expect(wrapper.emitted('revealed')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(180)
    expect(document.querySelector('.cinema')?.getAttribute('data-phase')).toBe('omen')
    await vi.advanceTimersByTimeAsync(320)
    expect(document.querySelector('.cinema')?.getAttribute('data-phase')).toBe('hold')
    await vi.advanceTimersByTimeAsync(180)
    expect(document.querySelector('.cinema')?.getAttribute('data-phase')).toBe('impact')
    expect(audio.cue).toHaveBeenCalledWith('impact')
    expect(wrapper.emitted('revealed')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1220)
    expect(wrapper.emitted('revealed')).toHaveLength(1)
    expect(audio.cue).toHaveBeenCalledWith('resolve')
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    await nextTick()
    expect(document.querySelector('.cinema')?.getAttribute('data-phase')).toBe('return')
    await vi.advanceTimersByTimeAsync(400)
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(wrapper.emitted('revealed')).toHaveLength(1)
  } finally { wrapper.unmount() }
  expect(audio.stop).toHaveBeenCalled()
})

it('音频供应者同步故障也不能中断揭晓、跳过与离场', async () => {
  vi.useFakeTimers()
  const broken = { cue: () => { throw new Error('device lost') }, stop: () => { throw new Error('device lost') }, resume: vi.fn(), dispose: vi.fn() }
  const pet = PETS.find(p => p.tier === 3)!
  const wrapper = mount(GachaAnimation,{attachTo:document.body,props:{tier:3,tierName:'模拟',accent:'#aaa',name:pet.name,pinyin:pet.pinyin,petId:pet.id,audio:broken,sound:true}})
  try {
    await vi.advanceTimersByTimeAsync(2100)
    expect(document.querySelector('.cinema')?.getAttribute('data-phase')).toBe('reveal')
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    await vi.advanceTimersByTimeAsync(400)
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(wrapper.emitted('revealed')).toHaveLength(1)
  } finally { wrapper.unmount() }
  expect(vi.getTimerCount()).toBe(0)
})

it('定稿插画加载失败退回正式立绘，再失败则卦象兜底', async () => {
  const pet = PETS.find(p => p.id === 'pet_baihu')!
  const wrapper = mount(SpiritCard,{props:{pet}})
  try {
    expect(wrapper.find('.art-printed').exists()).toBe(true)
    await wrapper.get('.art-printed').trigger('error')
    expect(wrapper.find('.art-fallback-image').exists()).toBe(true)
    await wrapper.get('.art-fallback-image').trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.art-fallback').exists()).toBe(true)
  } finally { wrapper.unmount() }
})
