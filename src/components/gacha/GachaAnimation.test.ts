import { afterEach, expect, it, vi } from 'vitest'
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
    await vi.advanceTimersByTimeAsync(1800)
    expect(document.querySelector('.summon')?.getAttribute('data-phase')).toBe('reveal')
    expect(document.querySelector('.spirit-new')).toBeNull()
    expect(document.querySelector('.summon')?.textContent).toContain('灵纹 +7')
    await vi.advanceTimersByTimeAsync(6000)
    expect(wrapper.emitted('done')).toBeUndefined()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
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
