<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getPet } from '@/config/gameConfig'
import SpiritCard from './SpiritCard.vue'
import CardBack from './CardBack.vue'
import artMap from '../../../docs/art/ink-gacha-20261203/cinematic-20261204/card-art.json'
import type { SummonAudio } from './summonAudio'

const props = withDefaults(defineProps<{
  tier: number; tierName: string; accent: string; name: string; pinyin: string
  petId?: string; isNew?: boolean; fragments?: number; immediate?: boolean; skipAfter?: number
  origin?: { x: number; y: number; width: number }
  audio?: SummonAudio | null; sound?: boolean
}>(), { skipAfter: 800 })
const emit = defineEmits<{ (e: 'done'): void; (e: 'revealed'): void; (e: 'sound-toggle'): void }>()
type Phase = 'gather' | 'omen' | 'hold' | 'impact' | 'reveal' | 'return'
const phase = ref<Phase>('gather')
const canSkip = ref(false)
const dialog = ref<HTMLElement | null>(null)
const pet = computed(() => getPet(props.petId ?? ''))
const identified = ref(false)
const backdrop = computed(() => (artMap as Record<string, { front?: string; background?: string }>)[props.petId ?? '']?.front ?? '/pet-garden/gacha/ink-reveal.webp')
const returnScale = ref(.65)
const stageStyle = computed(() => ({
  '--reveal-accent': props.accent,
  '--source-x': props.origin ? `${props.origin.x}px` : '50vw',
  '--source-y': props.origin ? `${props.origin.y}px` : '50vh',
  '--return-scale': returnScale.value,
}))
const timers: ReturnType<typeof setTimeout>[] = []
let finished = false
let reduced = false
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
function audioCue(kind: 'gather' | 'impact' | 'resolve' | 'return') {
  try { props.audio?.cue(kind) } catch { /* 音频故障不影响揭晓与退出。 */ }
}
function audioStop() {
  try { props.audio?.stop() } catch { /* 可选音频不得阻断清理。 */ }
}
function identify() {
  if (identified.value) return
  identified.value = true
  emit('revealed')
}
function finish() {
  if (finished || !canSkip.value) return
  finished = true
  timers.forEach(clearTimeout)
  identify()
  audioStop()
  audioCue('return')
  phase.value = 'return'
  timers.push(setTimeout(() => emit('done'), reduced ? 0 : 380))
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); finish() }
  if (event.key === 'Tab') {
    const buttons = Array.from(dialog.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (!buttons.length) { event.preventDefault(); return }
    if (event.shiftKey && index <= 0) { event.preventDefault(); buttons[buttons.length - 1].focus() }
    else if (!event.shiftKey && (index < 0 || index === buttons.length - 1)) { event.preventDefault(); buttons[0].focus() }
  }
}
onMounted(() => {
  previousFocus = document.activeElement as HTMLElement
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  returnScale.value = (props.origin?.width ?? 180) / Math.min(430, window.innerHeight * .43, window.innerWidth * .75)
  dialog.value?.focus()
  timers.push(setTimeout(() => { canSkip.value = true }, props.skipAfter))
  if (reduced) { phase.value = 'reveal'; identify() }
  else {
    audioCue('gather')
    timers.push(setTimeout(() => { phase.value = 'omen' }, 180))
    timers.push(setTimeout(() => { phase.value = 'hold' }, 500))
    timers.push(setTimeout(() => { phase.value = 'impact'; identify(); audioCue('impact') }, 680))
    timers.push(setTimeout(() => { phase.value = 'reveal'; identify(); audioCue('resolve') }, 1300))
  }
  window.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  timers.forEach(clearTimeout)
  audioStop()
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = previousOverflow
  previousFocus?.focus()
})
</script>
<template>
  <Teleport to="body">
    <section ref="dialog" class="summon cinema" :class="{ 'summon--rare': tier >= 3 }" :data-phase="phase" :data-tier="tier" :style="stageStyle" role="dialog" aria-modal="true" :aria-label="identified ? `${tierName} · ${name}` : '灵契正在显现'" tabindex="-1">
      <div v-if="['impact','reveal','return'].includes(phase)" class="cinema-world" :style="{ backgroundImage: `url('${backdrop}')` }" aria-hidden="true" />
      <div v-if="pet && ['impact','reveal'].includes(phase)" class="cinema-focus"><SpiritCard :pet="pet" :is-new="isNew" :fragments="fragments" /></div>
      <div class="cinema-shade" aria-hidden="true" />
      <div class="cinema-letterbox" aria-hidden="true" />
      <div class="cinema-card" aria-hidden="true"><CardBack /><svg class="cinema-seal" viewBox="0 0 240 400"><path d="M120 50 L140 125 98 170 150 220 105 280 125 350 M20 200 L98 170 M150 220 L220 180 M105 280 L45 330"/></svg></div>
      <svg class="cinema-slashes" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true"><path v-for="i in 3" :key="i" :d="`M${105+i*90} 650 Q${420+i*45} 250 ${690+i*70} 55`" :style="{'--slash':i}"/></svg>
      <div class="cinema-shock" aria-hidden="true" />
      <div v-if="['impact','reveal'].includes(phase)" class="cinema-gold" aria-hidden="true"><i v-for="i in 32" :key="i" :style="{'--i':i,'--angle':`${i*11.25}deg`}"/></div>
      <div class="cinema-controls"><button class="cinema-sound" :aria-pressed="!!sound" @click="emit('sound-toggle')">音效{{ sound ? '开启' : '关闭' }}</button><button class="summon-skip" :disabled="!canSkip || finished" @click="finish">{{ phase === 'reveal' ? '返回卡包' : '跳过演出' }} →</button></div>
      <div v-if="identified && phase !== 'return'" class="summon-copy cinema-copy" aria-live="polite"><span>{{ tierName }} · 灵契已成</span><h2>{{ name }}</h2><p>{{ pinyin }}</p><small>{{ isNew ? '初次相逢' : `再续灵契 · 灵纹 +${fragments ?? 0}` }}</small></div>
      <div v-if="phase === 'return' && pet" class="cinema-return"><SpiritCard :pet="pet" :is-new="isNew" :fragments="fragments" /></div>
    </section>
  </Teleport>
</template>
<style scoped>
.cinema{position:fixed;inset:0;z-index:10000;isolation:isolate;overflow:hidden;background:#061c18;color:#eef2e6;outline:0;}
.cinema-world{position:absolute;inset:0;animation:world-open 1250ms cubic-bezier(.16,.8,.2,1) both;}
.cinema-world :deep(.art-hero){animation:beast-arrive 1500ms cubic-bezier(.1,.75,.2,1) both;}
.cinema-shade{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 15%,#03120e70 100%);pointer-events:none;}
.cinema-letterbox{position:absolute;inset:0;box-shadow:inset 0 7vh 5vh -2vh #020c0b,inset 0 -7vh 5vh -2vh #020c0b;pointer-events:none;}
.cinema-card{position:absolute;left:50%;top:50%;width:min(43vh,75vw,430px);aspect-ratio:3/5;transform:translate(-50%,-50%) rotate(-5deg);animation:card-lift 500ms cubic-bezier(.2,.8,.2,1) both;filter:drop-shadow(0 16px 36px #0008);}
.cinema-seal{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:#f6d789;stroke-width:2;stroke-dasharray:650;stroke-dashoffset:650;filter:drop-shadow(0 0 5px #eeb85a);}
[data-phase='omen'] .cinema-seal,[data-phase='hold'] .cinema-seal{stroke-dashoffset:0;transition:stroke-dashoffset 320ms ease-out;}
[data-phase='hold'] .cinema-card{filter:drop-shadow(0 0 28px #e1b85d);}
[data-phase='impact'] .cinema-card,[data-phase='reveal'] .cinema-card,[data-phase='return'] .cinema-card{opacity:0;transition:opacity 180ms,scale 500ms;scale:1.4;}
.cinema-slashes{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:#f4e5ba;stroke-width:8;opacity:0;pointer-events:none;}
.cinema-slashes path{stroke-dasharray:1000;stroke-dashoffset:1000;filter:drop-shadow(0 0 7px #d9ab48);}
[data-phase='impact'] .cinema-slashes{opacity:1;}
[data-phase='impact'] .cinema-slashes path{animation:claw 700ms calc(var(--slash)*55ms) cubic-bezier(.1,.8,.2,1) both;}
.cinema-shock{position:absolute;inset:-30%;opacity:0;pointer-events:none;background:radial-gradient(ellipse,transparent 20%,#f2dba94d 24%,transparent 29%,#c6d6c22e 36%,transparent 40%);transform:scale(.3);}
[data-phase='impact'] .cinema-shock{animation:shock 1s ease-out both;}
.cinema-gold{position:absolute;inset:0;pointer-events:none;}
.cinema-gold i{position:absolute;left:50%;top:50%;width:2px;height:8px;background:#e5c36b;transform:rotate(var(--angle)) translateY(6vh);animation:gold-scatter 1100ms calc(var(--i)*12ms) ease-out both;}
.cinema-controls{position:absolute;right:24px;top:max(22px,env(safe-area-inset-top));display:flex;gap:10px;z-index:5;}
.cinema-controls button{padding:10px 16px;border:1px solid #d7e0c854;border-radius:30px;background:#071c16c9;color:inherit;cursor:pointer;font-size:12px;}
.cinema-controls button:disabled{opacity:.35;cursor:default;}
.cinema-controls button:focus-visible{outline:2px solid #f5d895;outline-offset:4px;}
.cinema-copy{position:absolute;left:9%;bottom:13%;max-width:48%;padding:18px 26px;border-left:1px solid #d5b86b;background:linear-gradient(90deg,#051813b8,transparent);animation:title-arrive 700ms ease-out both;text-shadow:0 3px 16px #020b08;}
.cinema-copy>span{font-size:12px;letter-spacing:.3em;color:#e9cd8b;}
.cinema-copy h2{font:400 clamp(28px,4.5vw,62px)/1.45 var(--font-title);margin:14px 0 6px;letter-spacing:.15em;}
.cinema-copy p{font-size:12px;letter-spacing:.1em;opacity:.8;}
.cinema-copy small{font-size:11px;color:#cbd8c6;}
.cinema-return{position:absolute;left:50%;top:50%;width:min(43vh,75vw,430px);transform:translate(-50%,-50%);animation:return-card 380ms cubic-bezier(.3,.1,.5,1) both;}
[data-phase='return']{background:transparent;}
[data-phase='return'] .cinema-world,[data-phase='return'] .cinema-shade,[data-phase='return'] .cinema-letterbox,[data-phase='return'] .cinema-controls{opacity:0;transition:opacity 180ms;}
@keyframes card-lift{from{translate:calc(var(--source-x) - 50vw) calc(var(--source-y) - 50vh);scale:var(--return-scale);opacity:.5;}to{translate:0 0;scale:1;opacity:1;}}
@keyframes seal-charge{to{stroke-dashoffset:0;}}
@keyframes claw{0%{stroke-dashoffset:1000;opacity:0;}30%{opacity:1;}75%{stroke-dashoffset:0;opacity:1;}100%{stroke-dashoffset:0;opacity:0;}}
@keyframes shock{15%{opacity:1;}to{opacity:0;transform:scale(1.8);}}
@keyframes gold-scatter{0%{opacity:0;}20%{opacity:1;}to{opacity:0;transform:rotate(var(--angle)) translateY(55vh) rotate(120deg);}}
@keyframes world-open{from{opacity:0;transform:scale(.75);filter:brightness(.4);}40%{opacity:1;}to{opacity:1;transform:scale(1);filter:brightness(1);}}
@keyframes beast-arrive{from{opacity:0;translate:9% 7%;scale:.85;}to{opacity:1;translate:0 0;scale:1;}}
@keyframes title-arrive{from{opacity:0;translate:0 16px;}to{opacity:1;translate:0 0;}}
@keyframes return-card{to{translate:calc(var(--source-x) - 50vw) calc(var(--source-y) - 50vh);scale:var(--return-scale);opacity:.2;}}
@media(max-width:700px){.cinema-copy{left:6%;right:6%;max-width:none;bottom:9%;padding:14px 18px;}.cinema-copy h2{font-size:32px;}.cinema-controls{right:16px;gap:6px;}.cinema-controls button{font-size:10px;padding:8px 12px;}}
@media(prefers-reduced-motion:reduce){.cinema *{animation:none!important;transition:none!important;}.cinema-card{display:none;}.cinema-return{display:none;}}
[data-phase='impact'] .cinema-card{animation:card-break 350ms ease-in both;}
[data-phase='reveal'] .cinema-card,[data-phase='return'] .cinema-card{visibility:hidden;}
.cinema-world{animation:world-open 1250ms cubic-bezier(.16,.8,.2,1) both,impact-kick 450ms ease-out both;}
@keyframes card-break{from{opacity:1;scale:1;}to{opacity:0;scale:1.5;}}
@keyframes impact-kick{20%{translate:-8px 5px;}45%{translate:4px -3px;}to{translate:0 0;}}
@media(prefers-reduced-motion:reduce){.cinema-world{animation:none;}}
[data-phase='return'] .cinema-world{animation:none;opacity:0;transition:opacity 180ms;}
.cinema-world{background-size:cover;background-position:center;filter:blur(24px) brightness(.3);animation:none;opacity:.35;}
.cinema-focus{position:absolute;left:50%;top:50%;width:min(43vh,75vw,430px);transform:translate(-50%,-50%);perspective:1400px;z-index:2;animation:card-show 650ms cubic-bezier(.12,.8,.2,1) both;}
.cinema-focus :deep(.spirit-card){animation:foil-hit 900ms ease-out both;}
.cinema-copy{z-index:3;bottom:3%;left:50%;translate:-50% 0;max-width:90%;padding:7px 18px;text-align:center;border:0;background:#061812bf;}
.cinema-copy h2{font-size:18px;line-height:1.2;margin:5px 0;letter-spacing:.08em;}
.cinema-copy>span{font-size:10px;}.cinema-copy p,.cinema-copy small{font-size:9px;margin:3px 0;}
.cinema-slashes,.cinema-shock,.cinema-gold{z-index:3;pointer-events:none;}
@keyframes card-show{from{opacity:0;transform:translate(-50%,-50%) rotateY(80deg) scale(1.12);}60%{opacity:1;transform:translate(-50%,-50%) rotateY(-7deg) scale(1.04);}to{opacity:1;transform:translate(-50%,-50%) rotateY(0) scale(1);}}
@keyframes foil-hit{20%{filter:drop-shadow(0 0 36px #e7c56b);}to{filter:drop-shadow(0 18px 30px #0008);}}
@media(max-width:700px){.cinema-copy{left:50%;right:auto;bottom:2%;width:85%;}.cinema-copy h2{font-size:16px;}}
@media(prefers-reduced-motion:reduce){.cinema-focus,.cinema-focus :deep(.spirit-card){animation:none;}}
.cinema-copy{position:absolute;left:0;top:0;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0;}
</style>
