<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import SpiritCard from './SpiritCard.vue'
import { formImage, getPet } from '@/config/gameConfig'

const props = withDefaults(defineProps<{
  tier: number
  tierName: string
  accent: string
  name: string
  pinyin: string
  petId?: string
  isNew?: boolean
  fragments?: number
  immediate?: boolean
  skipAfter?: number
}>(), { skipAfter: 800 })
const emit = defineEmits<{ (e: 'done'): void }>()

const phase = ref<'gather' | 'open' | 'reveal'>(props.immediate ? 'reveal' : 'gather')
const canSkip = ref(false)
const dialog = ref<HTMLElement | null>(null)
const pet = computed(() => getPet(props.petId ?? ''))
const rare = computed(() => props.tier >= 3)
let finished = false
const timers: ReturnType<typeof setTimeout>[] = []
let previousFocus: HTMLElement | null = null
let previousOverflow = ''

function finish() {
  if (finished || !canSkip.value) return
  finished = true
  emit('done')
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    finish()
  }
  if (e.key === 'Tab') {
    e.preventDefault()
    dialog.value?.querySelector<HTMLButtonElement>('button')?.focus()
  }
}

onMounted(() => {
  previousFocus = document.activeElement as HTMLElement
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  dialog.value?.focus()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  timers.push(setTimeout(() => { canSkip.value = true }, props.skipAfter))
  if (!props.immediate) {
    timers.push(setTimeout(() => { phase.value = 'open' }, reduced ? 100 : 800))
    timers.push(setTimeout(() => { phase.value = 'reveal' }, reduced ? 200 : 1700))
  }
  window.addEventListener('keydown', onKey)
})

onUnmounted(() => {
  timers.forEach(clearTimeout)
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = previousOverflow
  previousFocus?.focus()
})
</script>
<template>
<Teleport to="body"><section ref="dialog" class="summon" :class="{ 'summon--rare':rare }" :data-phase="phase" :data-tier="tier" :style="{'--reveal-accent':accent}" role="dialog" aria-modal="true" :aria-label="`${tierName} · ${name}`" tabindex="-1">
  <div class="summon-mist" aria-hidden="true"/><div class="summon-orbit" aria-hidden="true"/><div class="summon-wave" aria-hidden="true"/>
  <div class="summon-sparks" aria-hidden="true"><i v-for="i in 24" :key="i" :style="{'--i':i,transform:`rotate(${i*15}deg) translateY(${28+i%4*6}vh)`}"/></div>
  <button class="summon-skip" :disabled="!canSkip" @click="finish">{{ phase==='reveal' ? '收入灵卷' : '跳过演出' }} →</button>
  <p class="summon-chapter">{{ phase==='reveal' ? `${tierName} · 灵契已成` : '聚天地之灵 · 启山海之卷' }}</p>
  <div class="summon-card"><SpiritCard v-if="pet" :pet="pet" :back="phase!=='reveal'" :is-new="isNew" :fragments="fragments"/><div v-else class="summon-fallback">{{ name }}<small>{{ pinyin }}</small></div></div>
  <img v-if="rare && pet && phase==='reveal'" class="summon-spirit" :src="formImage(pet, 1)" :alt="`${name}显灵`" @error="($event.target as HTMLImageElement).style.display='none'" />
  <div class="summon-copy" aria-live="polite"><h2>{{ phase==='reveal' ? name : '山海将启' }}</h2><p>{{ phase==='reveal' ? pinyin : '一念相逢，一契同行' }}</p></div>
</section></Teleport>
</template>
<style scoped>
.summon{
  position:fixed;
  inset:0;
  z-index:10000;
  isolation:isolate;
  overflow:hidden;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  background:var(--paper,#f5f6f3);
  color:var(--ink,#243d34);
  outline:0
}
.summon--rare{
  background:#09251f url('/pet-garden/gacha/ink-reveal.webp') center/cover;
  color:#eef3e9
}
.summon[data-tier='4'] .summon-orbit:before{
  content:'☯';
  position:absolute;
  inset:0;
  display:grid;
  place-items:center;
  font-size:min(60vw,65vh);
  color:#e7eeee14
}
.summon[data-tier='4'] .summon-mist{
  background:radial-gradient(ellipse at center,#c6e3eb26,transparent 65%)
}
.summon-mist{
  position:absolute;
  inset:-30%;
  z-index:-3;
  background:radial-gradient(ellipse at 45% 60%,#b9ccc74d,transparent 50%),repeating-conic-gradient(from 20deg,transparent 0deg 28deg,#a7c3b412 30deg 36deg);
  filter:blur(10px);
  animation:mist 18s linear infinite
}
.summon--rare .summon-mist{
  background:radial-gradient(ellipse at center,color-mix(in srgb,var(--reveal-accent) 40%,transparent),transparent 60%),repeating-conic-gradient(transparent 0deg 17deg,#e5f3da1f 20deg 25deg)
}
.summon-orbit{
  position:absolute;
  width:min(75vw,78vh);
  aspect-ratio:1;
  border:1px solid #9db9a975;
  border-radius:50%;
  box-shadow:0 0 0 30px #b7c8b610,0 0 0 90px #b7c8b610;
  transform:rotateX(30deg);
  animation:mist 16s linear infinite;
  z-index:-2
}
.summon-wave{
  position:absolute;
  inset:0;
  z-index:-1;
  opacity:0;
  background:radial-gradient(ellipse at center,transparent 25%,#c4d7ca85 27%,transparent 34%,#afc6bc45 42%,transparent 48%);
  transform:scale(.2)
}
[data-phase='reveal'] .summon-wave{
  animation:wave 1.6s ease-out both
}
.summon-card{
  width:clamp(180px,24vh,300px);
  transform:rotateY(18deg) rotate(-5deg);
  transition:transform 900ms cubic-bezier(.2,.8,.2,1),filter 900ms;
  filter:drop-shadow(0 22px 40px #0003)
}
[data-phase='gather'] .summon-card{
  animation:float 2s ease-in-out infinite
}
[data-phase='open'] .summon-card{
  transform:rotateY(88deg) scale(1.1);
  filter:drop-shadow(0 0 30px #f1e5b2aa)
}
[data-phase='reveal'] .summon-card{
  transform:rotateY(0) scale(1.08)
}
.summon--rare[data-phase='reveal'] .summon-card{
  filter:drop-shadow(0 0 45px color-mix(in srgb,var(--reveal-accent) 65%,transparent))
}
.summon-chapter{
  letter-spacing:.35em;
  font-size:12px;
  margin:0 20px 32px;
  text-align:center
}
.summon-spirit{
  position:absolute;
  z-index:-1;
  right:5%;
  top:15%;
  width:50vw;
  height:72vh;
  object-fit:contain;
  opacity:.24;
  filter:drop-shadow(0 0 50px #dee8d3);
  animation:spirit-enter 1s ease-out both
}
@keyframes spirit-enter{
  from{
    opacity:0;
    transform:translate(15%,12%) scale(.7)
  }
  to{
    opacity:.24;
    transform:none
  }
}
.summon-copy{
  text-align:center;
  margin-top:25px
}
.summon-copy h2{
  font-family:var(--font-title);
  font-weight:400;
  font-size:36px;
  letter-spacing:.25em;
  margin:0
}
.summon-copy p{
  font-size:12px;
  letter-spacing:.15em;
  opacity:.7
}
.summon-skip{
  position:absolute;
  right:max(24px,env(safe-area-inset-right));
  top:max(24px,env(safe-area-inset-top));
  color:inherit;
  border:1px solid #9cb5a77a;
  border-radius:30px;
  background:transparent;
  padding:10px 20px;
  cursor:pointer
}
.summon-skip:disabled{
  opacity:.35;
  cursor:wait
}
.summon-sparks{
  position:absolute;
  inset:0;
  pointer-events:none;
  z-index:-1
}
.summon-sparks i{
  position:absolute;
  left:50%;
  top:50%;
  width:2px;
  height:16px;
  background:var(--reveal-accent);
  opacity:0
}
[data-phase='reveal'] .summon-sparks i{
  animation:spark 2s calc(var(--i)*30ms) ease-out both
}
.summon-fallback{
  padding:60px;
  background:var(--paper);
  color:var(--ink);
  font-size:28px
}
.summon-fallback small{
  display:block;
  font-size:12px
}
@keyframes wave{
  to{
    transform:scale(2);
    opacity:0
  }
  15%{
    opacity:1
  }
}
@keyframes spark{
  20%{
    opacity:.9
  }
  to{
    opacity:0;
    translate:0 -35px
  }
}
@keyframes mist{
  to{
    rotate:360deg
  }
}
@keyframes float{
  50%{
    translate:0 -12px
  }
}
@media(min-width:900px){
  .summon--rare[data-phase='reveal'] .summon-card{
    transform:translateX(-25vw) rotate(-4deg);
    width:clamp(200px,27vh,300px);
    z-index:2
  }
  .summon--rare[data-phase='reveal'] .summon-spirit{
    z-index:1;
    opacity:1;
    right:8%;
    width:58vw;
    top:10%;
    height:82vh;
    animation:hero-enter 1s ease-out both
  }
  .summon--rare[data-phase='reveal'] .summon-copy{
    position:absolute;
    bottom:8%;
    left:10%;
    z-index:3;
    text-align:left
  }
  .summon--rare[data-phase='reveal'] .summon-chapter{
    position:absolute;
    top:12%;
    left:11%;
    z-index:3
  }
  .summon-skip{
    z-index:5
  }
  @keyframes hero-enter{
    from{
      opacity:0;
      transform:translate(15%,12%) scale(.7)
    }
    to{
      opacity:1;
      transform:none
    }
  }
}
@media(prefers-reduced-motion:reduce){
  *,*:before,*:after{
    animation:none!important;
    transition:none!important
  }
  .summon-wave,.summon-sparks{
    display:none
  }
}
@media(max-width:600px){
  .summon-card{
    width:min(58vw,260px)
  }
  .summon-copy h2{
    font-size:30px
  }
  .summon-chapter{
    margin-top:48px;
    font-size:10px
  }
}
.summon-skip { background: #0b2a22cc; color: #f2f5ec; }
.summon-copy { text-shadow: 0 2px 12px #061e16; }
.summon--rare[data-phase='reveal'] .summon-copy { padding: 10px 18px; background: #0a241dc7; border-left: 1px solid #d5e3d4; }
</style>
