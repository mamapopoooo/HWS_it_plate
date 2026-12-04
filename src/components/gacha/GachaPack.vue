<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { getTier, tierName, type PetTemplate } from '@/config/gameConfig'
import SpiritCard from './SpiritCard.vue'
import CardBack from './CardBack.vue'
import GachaAnimation from './GachaAnimation.vue'
import { createSummonAudio, type SummonAudio } from './summonAudio'

interface DrawnCard { pet: PetTemplate; tier: number; isNew: boolean; fragments: number }
const props = defineProps<{ cards: DrawnCard[] }>()
const emit = defineEmits<{ (e: 'done'): void }>()
const phase = ref<'sealed' | 'dealing' | 'ready'>('sealed')
const opened = ref(new Set<number>())
const busy = ref(false)
const summoning = ref<number | null>(null)
const sound = ref(false)
const origin = ref<{ x: number; y: number; width: number }>()
let player: SummonAudio | null = null
function ensureAudio() { if (!player) player = createSummonAudio(); player?.resume(); return player }
function toggleSound() {
  if (sound.value) { player?.stop(); sound.value = false }
  else { sound.value = !!ensureAudio(); if (sound.value && activeCard.value) player?.cue('resolve') }
  try { localStorage.setItem('mojing-summon-sound', sound.value ? '1' : '0') } catch {}
}
const activeIndex = ref<number | null>(null)
const dialog = ref<HTMLElement | null>(null)
const activeCard = computed(() => activeIndex.value === null ? null : props.cards[activeIndex.value])
const complete = computed(() => opened.value.size === props.cards.length && !busy.value && !activeCard.value)
const timers: ReturnType<typeof setTimeout>[] = []
let reduced = false
let previousOverflow = ''
let previousFocus: HTMLElement | null = null
let lastIndex = 0

function openPack() {
  if (phase.value !== 'sealed') return
  phase.value = 'dealing'
  timers.push(setTimeout(() => {
    phase.value = 'ready'
    void nextTick(() => dialog.value?.querySelector<HTMLButtonElement>('.pack-card')?.focus())
  }, reduced ? 0 : props.cards.length * 70 + 550))
}

function reveal(index: number, event?: Event) {
  if (phase.value !== 'ready' || busy.value || opened.value.has(index)) return
  lastIndex = index
  busy.value = true
  if (props.cards[index].tier >= 3) {
    const rectangle = (event?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect()
    origin.value = rectangle ? { x: rectangle.x + rectangle.width / 2, y: rectangle.y + rectangle.height / 2, width: rectangle.width } : undefined
    summoning.value = index
    if (sound.value) ensureAudio()
    timers.push(setTimeout(() => { activeIndex.value = index }, reduced ? 0 : 180))
  } else {
    opened.value.add(index)
    timers.push(setTimeout(() => { busy.value = false; focusNext() }, reduced ? 0 : 520))
  }
}

function markRevealed() {
  if (activeIndex.value !== null) opened.value.add(activeIndex.value)
  summoning.value = null
}

function focusNext() {
  void nextTick(() => {
    const buttons = dialog.value?.querySelectorAll<HTMLButtonElement>('.pack-card')
    const nextIndex = props.cards.findIndex((_, index) => !opened.value.has(index))
    if (nextIndex >= 0) buttons?.[nextIndex]?.focus()
    else dialog.value?.querySelector<HTMLButtonElement>('.pack-done')?.focus()
  })
}

function endRare() {
  markRevealed()
  activeIndex.value = null
  summoning.value = null
  busy.value = false
  void nextTick(() => {
    // 返回刚开启的卡旁边，余下卡背保持未开启。
    const nextIndex = props.cards.findIndex((_, index) => index > lastIndex && !opened.value.has(index))
    const buttons = dialog.value?.querySelectorAll<HTMLButtonElement>('.pack-card')
    if (nextIndex >= 0) buttons?.[nextIndex]?.focus()
    else focusNext()
  })
}

function finish() { if (complete.value) emit('done') }
function onKey(event: KeyboardEvent) {
  if (activeCard.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    finish()
  }
  if (event.key === 'Tab') {
    const buttons = Array.from(dialog.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
    if (!buttons.length) { event.preventDefault(); return }
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (event.shiftKey && index <= 0) { event.preventDefault(); buttons[buttons.length - 1].focus() }
    else if (!event.shiftKey && (index < 0 || index === buttons.length - 1)) { event.preventDefault(); buttons[0].focus() }
  }
}

onMounted(() => {
  try { sound.value = localStorage.getItem('mojing-summon-sound') === '1' } catch {}
  previousOverflow = document.body.style.overflow
  previousFocus = document.activeElement as HTMLElement
  document.body.style.overflow = 'hidden'
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  dialog.value?.focus()
  window.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  timers.forEach(clearTimeout)
  player?.dispose()
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = previousOverflow
  previousFocus?.focus()
})
</script>

<template>
  <Teleport to="body">
    <section ref="dialog" class="pack" :data-phase="phase" role="dialog" :aria-modal="activeCard ? undefined : true" :inert="!!activeCard" :aria-hidden="activeCard ? true : undefined" aria-label="开启灵契卡包" tabindex="-1">
      <button class="pack-sound" :aria-pressed="sound" @click="toggleSound">音效{{ sound ? '开启' : '关闭' }}</button>
      <header class="pack-head"><span>墨境 · 山海灵契</span><h2>{{ phase === 'sealed' ? '一包山海，静候启封' : '点开一张，赴一场相逢' }}</h2><p aria-live="polite">{{ phase === 'sealed' ? `本包包含 ${cards.length} 张灵契` : `已开启 ${opened.size} / ${cards.length} · 点击卡背逐张揭晓` }}</p></header>
      <button v-if="phase === 'sealed'" class="pack-seal" aria-label="开启整合卡包" @click="openPack">
        <CardBack /><span class="pack-ribbon">启 封</span><span class="pack-size">{{ cards.length }} 张灵契 · 点击开包</span>
      </button>
      <div v-else class="pack-grid" :class="{ 'pack-grid--single': cards.length === 1 }" :aria-busy="phase === 'dealing' || busy">
        <button v-for="(card, index) in cards" :key="index" class="pack-card" :class="{ 'is-open': opened.has(index), 'is-summoning': summoning === index }" :style="{ '--deal-delay': `${index * 70}ms`, '--card-glow': opened.has(index) ? getTier(card.tier)?.bezelColor : undefined }" :data-revealed-tier="opened.has(index) ? card.tier : undefined" :disabled="phase !== 'ready' || busy || opened.has(index)" :aria-label="opened.has(index) ? `第${index + 1}张：${card.pet.name}，${tierName(card.tier)}` : `开启第${index + 1}张卡`" @click="reveal(index, $event)">
          <div class="pack-flip">
            <div class="pack-face pack-back" :aria-hidden="opened.has(index)"><CardBack /></div>
            <div v-if="opened.has(index)" class="pack-face pack-front" :aria-hidden="!opened.has(index)"><SpiritCard :pet="card.pet" :is-new="card.isNew" :fragments="card.fragments" /></div>
          </div>
          <span class="pack-number">{{ String(index + 1).padStart(2, '0') }}</span>
        </button>
      </div>
      <footer v-if="phase !== 'sealed'" class="pack-footer"><p>普通灵契直接翻面 · 高阶演出随所点卡牌揭晓</p><button class="pack-done" :disabled="!complete" @click="finish">{{ complete ? '收下全部灵契' : '等待逐张开启' }} →</button></footer>
    </section>
    <GachaAnimation v-if="activeCard" :key="activeIndex!" :tier="activeCard.tier" :tier-name="tierName(activeCard.tier)" :accent="getTier(activeCard.tier)?.bezelColor ?? 'var(--jade)'" :name="activeCard.pet.name" :pinyin="activeCard.pet.pinyin" :pet-id="activeCard.pet.id" :is-new="activeCard.isNew" :fragments="activeCard.fragments" :origin="origin" :sound="sound" :audio="sound ? player : null" @sound-toggle="toggleSound" @revealed="markRevealed" immediate @done="endRare" />
  </Teleport>
</template>

<style scoped>
.pack { position:fixed; inset:0; z-index:9990; overflow:auto; overscroll-behavior:contain; box-sizing:border-box; padding:30px max(24px,5vw); background:linear-gradient(#f5f6f3e6,#f5f6f3e8),url('/pet-garden/gacha/ink-sanctum.webp') center/cover; color:var(--ink); outline:0; }
.pack-head { text-align:center; margin-bottom:26px; }
.pack-head>span { font-size:11px; letter-spacing:.3em; color:var(--ink-3); }
.pack-head h2 { font:400 clamp(22px,3vw,32px)/1.5 var(--font-title); letter-spacing:.12em; margin:12px 0; }
.pack-head p { font-size:12px; color:var(--ink-2); }
.pack-seal { display:block; position:relative; width:240px; margin:50px auto; padding:0; border:0; background:none; cursor:pointer; transform:rotate(-5deg); }
.pack-seal:before,.pack-seal:after { content:''; position:absolute; inset:0; border:1px solid #9daf9e; background:#1d4034; border-radius:8px; z-index:-1; transform:translate(9px,5px) rotate(4deg); }
.pack-seal:after { transform:translate(-8px,7px) rotate(-4deg); }
.pack-ribbon { position:absolute; left:-10%; right:-10%; top:58%; padding:14px; color:var(--paper-light); background:var(--cinnabar); letter-spacing:.5em; box-shadow:0 8px 20px #20342d30; }
.pack-size { position:absolute; bottom:-45px; left:-20%; right:-20%; text-align:center; font-size:12px; letter-spacing:.15em; transform:rotate(5deg); }
.pack-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:24px; width:100%; max-width:1080px; margin:0 auto; }
.pack-grid--single { grid-template-columns:minmax(0,260px); justify-content:center; }
.pack-card { position:relative; border:0; padding:0; background:none; color:inherit; cursor:pointer; perspective:1200px; min-width:0; animation:deal 550ms var(--deal-delay) both cubic-bezier(.2,.8,.2,1); }
.pack-card:disabled { cursor:default; opacity:1; }
.pack-card:focus-visible,.pack-seal:focus-visible,.pack-done:focus-visible { outline:3px solid var(--cinnabar); outline-offset:6px; }
.pack-flip { position:relative; width:100%; aspect-ratio:3/5; transform-style:preserve-3d; transition:transform 500ms cubic-bezier(.2,.7,.2,1); }
.pack-card.is-open .pack-flip { transform:rotateY(180deg); }
.pack-face { position:absolute; inset:0; backface-visibility:hidden; }
.pack-front { transform:rotateY(180deg); }
.pack-face :deep(.spirit-card) { width:100%; height:100%; }
.pack-face :deep(.spirit-card:hover) { transform:none; }
.pack-number { display:block; font-size:10px; margin-top:10px; color:var(--ink-3); letter-spacing:.2em; }
.pack-footer { text-align:center; padding:24px 0 12px; }
.pack-footer p { font-size:11px; color:var(--ink-3); }
.pack-done { padding:12px 28px; color:var(--paper-light); background:var(--accent); border:0; cursor:pointer; }
.pack-done:disabled { opacity:.4; cursor:default; }
@keyframes deal { from { opacity:0; transform:translateY(70px) scale(.75) rotate(-8deg); } to { opacity:1; transform:none; } }
@media(max-width:700px) { .pack{padding:24px 18px;} .pack-grid {grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 14px;} .pack-grid--single{grid-template-columns:minmax(0,240px);} .pack-seal{width:210px;} }
@media(prefers-reduced-motion:reduce) { .pack-card{animation:none;} .pack-flip{transition:none;} }
.pack-card.is-open[data-revealed-tier='2'] .pack-front { animation: local-glow 1000ms 250ms ease-out; }
@keyframes local-glow { 40% { filter: drop-shadow(0 0 22px var(--card-glow)); } }
@media(prefers-reduced-motion:reduce) { .pack-card.is-open .pack-front { animation: none; } }
.pack-sound{display:block;margin:0 0 14px auto;padding:7px 15px;background:var(--paper);border:1px solid var(--line);color:var(--ink-2);border-radius:24px;cursor:pointer;font-size:11px;}
.pack-card.is-summoning .pack-flip{transform:translateY(-12px) scale(1.04);}
@media(prefers-reduced-motion:reduce){.pack-card.is-summoning .pack-flip{transform:none;}}
</style>
