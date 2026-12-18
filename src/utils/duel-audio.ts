import type { DuelEvent } from './duel'

const SOUND_KEY = 'mojing:duel-sound:v1'
export function readDuelSound() {
  try {
    const value = localStorage.getItem(SOUND_KEY)
    return value !== null && /^(100|[1-9]?\d)$/.test(value) ? Number(value) : 100
  } catch { return 100 }
}
export function saveDuelSound(percent: number) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) return
  try { localStorage.setItem(SOUND_KEY, String(percent)) } catch { /* unavailable storage */ }
}

export function createDuelAudio() {
  let context: AudioContext | undefined
  let volume: GainNode | undefined
  let noise: AudioBuffer | undefined

  async function enable() {
    try {
      context ??= new AudioContext()
      if (!volume) {
        volume = context.createGain()
        volume.connect(context.destination)
      }
      await context.resume()
      volume.gain.value = 0.26 * readDuelSound() / 100
      return true
    } catch {
      return false
    }
  }

  function mute() {
    if (volume) volume.gain.value = 0
  }

  function play(event: Pick<DuelEvent, 'kind' | 'value'>, tear: boolean) {
    const ctx = context
    if (!ctx || ctx.state !== 'running' || !volume?.gain.value) return
    const now = ctx.currentTime
    const envelope = ctx.createGain()
    envelope.connect(volume)
    const cleanup = (source: AudioScheduledSourceNode) => {
      source.onended = () => { source.disconnect(); envelope.disconnect() }
    }
    const attack = event.kind === 'hit' || event.kind === 'crit'
    if (attack && event.value <= 0) {
      envelope.disconnect()
      return
    }
    const longAttack = attack && (tear || event.kind === 'crit')
    const length = longAttack ? 0.66 : attack ? 0.12 : 0.19
    envelope.gain.setValueAtTime(0.0001, now)
    envelope.gain.exponentialRampToValueAtTime(attack ? 0.34 : 0.15, now + 0.018)
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + length)
    if (attack) {
      if (!noise) {
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.7), ctx.sampleRate)
        const samples = noise.getChannelData(0)
        // Keep the audio texture independent of the battle's random draws.
        let state = 17
        for (let i = 0; i < samples.length; i++) {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0
          samples[i] = (state / 2147483648 - 1) * (0.66 + (i % 193) / 570)
        }
      }
      const source = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      source.buffer = noise
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(longAttack ? 3400 : 1700, now)
      filter.frequency.exponentialRampToValueAtTime(440, now + length * 0.9)
      source.connect(filter).connect(envelope)
      source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect() }
      source.start(now); source.stop(now + length)
      return
    }
    const tones = { heal: [430, 715], shield: [290, 840], buff: [390, 560], miss: [470, 300], ko: [190, 83] }
    const [from, to] = tones[event.kind as keyof typeof tones]
    const tone = ctx.createOscillator()
    tone.type = event.kind === 'shield' ? 'triangle' : 'sine'
    tone.frequency.setValueAtTime(from, now)
    tone.frequency.exponentialRampToValueAtTime(to, now + length * 0.8)
    tone.connect(envelope)
    cleanup(tone)
    tone.start(now); tone.stop(now + length)
  }

  async function close() {
    try { await context?.close() } catch { /* audio never blocks battle */ }
  }

  return { enable, mute, play, close }
}
