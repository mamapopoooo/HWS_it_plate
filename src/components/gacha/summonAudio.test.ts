import { expect, it, vi } from 'vitest'
import { createSummonAudio } from './summonAudio'
it('浏览器合成节点异常时音频入口静默退化，仍可恢复和释放', () => {
  const original = window.AudioContext
  const close = vi.fn(async () => {})
  const gain = { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }
  class BrokenAudio {
    state = 'running'
    destination = {}
    currentTime = 0
    createGain() { return gain }
    resume() { return Promise.resolve() }
    createOscillator() { throw new Error('device lost') }
    close = close
  }
  Object.defineProperty(window,'AudioContext',{configurable:true,writable:true,value:BrokenAudio})
  try {
    const player = createSummonAudio()
    expect(player).not.toBeNull()
    expect(() => { player!.cue('gather'); player!.cue('return'); player!.stop(); player!.resume(); player!.dispose() }).not.toThrow()
    expect(close).toHaveBeenCalledTimes(1)
  } finally { Object.defineProperty(window,'AudioContext',{configurable:true,writable:true,value:original}) }
})
