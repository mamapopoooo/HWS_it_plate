/** 原创程序合成音色；只在明确用户手势后创建，关闭时释放全部声部。 */
export interface SummonAudio {
  cue: (kind: 'gather' | 'impact' | 'resolve' | 'return') => void
  resume: () => void
  stop: () => void
  dispose: () => void
}
export function createSummonAudio(): SummonAudio | null {
  if (typeof window === 'undefined' || !window.AudioContext) return null
  let allocated: AudioContext | null = null
  try {
    const context = new window.AudioContext()
    allocated = context
    const master = context.createGain()
    master.gain.value = 0.12
    master.connect(context.destination)
    const voices = new Set<OscillatorNode>()
    void context.resume().catch(() => {})
    function tone(frequency: number, end: number, seconds: number, volume: number, type: OscillatorType = 'sine') {
      if (context.state === 'closed' || voices.size >= 12) return
      const now = context.currentTime
      const oscillator = context.createOscillator()
      const envelope = context.createGain()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(frequency, now)
      oscillator.frequency.exponentialRampToValueAtTime(end, now + seconds)
      envelope.gain.setValueAtTime(0.0001, now)
      envelope.gain.exponentialRampToValueAtTime(volume, now + 0.025)
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
      oscillator.connect(envelope); envelope.connect(master)
      oscillator.onended = () => { voices.delete(oscillator); try { oscillator.disconnect(); envelope.disconnect() } catch {} }
      voices.add(oscillator); oscillator.start(now); oscillator.stop(now + seconds + 0.03)
    }
    function stop() {
      for (const voice of voices) { try { voice.stop() } catch {} try { voice.disconnect() } catch {} }
      voices.clear()
    }
    return {
      cue(kind) {
        if (context.state === 'closed') return
        try {
        if (kind === 'gather') { tone(90, 180, .6, .25, 'triangle'); tone(660, 880, .55, .12) }
        if (kind === 'impact') { tone(130, 42, .7, .65); tone(740, 370, .5, .22, 'triangle') }
        if (kind === 'resolve') { tone(660, 658, 1.5, .2); tone(990, 986, 1.8, .12); tone(1320, 1315, 1.3, .07) }
        if (kind === 'return') tone(440, 220, .25, .16)
        } catch { stop() }
      },
      resume() { try { if (context.state === 'suspended') void context.resume().catch(() => {}) } catch {} },
      stop,
      dispose() { stop(); try { master.disconnect() } catch {} try { if (context.state !== 'closed') void context.close().catch(() => {}) } catch {} },
    }
  } catch {
    try { if (allocated && allocated.state !== 'closed') void allocated.close().catch(() => {}) } catch {}
    return null
  }
}
