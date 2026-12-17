<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getPet } from '@/config/gameConfig'
import SpiritCard from './SpiritCard.vue'
const props = defineProps<{tier:number;tierName:string;accent:string;name:string;pinyin:string;petId?:string;isNew?:boolean;fragments?:number}>()
const emit = defineEmits<{(e:'done'):void;(e:'revealed'):void}>()
const pet = computed(()=>getPet(props.petId ?? ''))
const dialog = ref<HTMLElement|null>(null)
let finished = false
let previousOverflow = ''
let previousFocus: HTMLElement|null = null
function finish(){if(finished)return;finished=true;emit('done')}
function onKey(event:KeyboardEvent){
  if(event.key==='Escape'){event.preventDefault();finish()}
  if(event.key==='Tab'){event.preventDefault();dialog.value?.querySelector<HTMLButtonElement>('button')?.focus()}
}
onMounted(()=>{previousOverflow=document.body.style.overflow;previousFocus=document.activeElement as HTMLElement;document.body.style.overflow='hidden';dialog.value?.focus();emit('revealed');window.addEventListener('keydown',onKey)})
onUnmounted(()=>{window.removeEventListener('keydown',onKey);document.body.style.overflow=previousOverflow;previousFocus?.focus()})
</script>
<template>
  <Teleport to="body"><section ref="dialog" class="summon card-viewer" data-phase="reveal" :data-tier="tier" :data-form="petId === 'pet_yinyu' ? 'yin' : petId === 'pet_yangyu' ? 'yang' : undefined" role="dialog" aria-modal="true" :aria-label="`${tierName} · ${name}`" tabindex="-1">
    <button class="summon-skip" @click="finish">返回卡包 →</button>
    <div class="card-viewer__card"><SpiritCard v-if="pet" :pet="pet" :is-new="isNew" :fragments="fragments"/><p v-else>{{name}} · {{pinyin}}</p></div>
  </section></Teleport>
</template>
<style scoped>
.card-viewer{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;overflow:auto;box-sizing:border-box;padding:70px 20px 30px;background:#10211feb;color:var(--paper-light);outline:0;}
.card-viewer__card{width:min(43vh,75vw,430px);}
.summon-skip{position:absolute;right:24px;top:24px;background:transparent;color:inherit;border:1px solid #c3cec480;border-radius:24px;padding:10px 18px;cursor:pointer;}
.summon-skip:focus-visible{outline:2px solid var(--paper-light);outline-offset:4px;}
.card-viewer__card :deep(.spirit-card:hover){transform:none;}

.card-viewer{isolation:isolate;color:#faf5df;--arrival:#ffbe65;background:#211309;}
.card-viewer[data-tier="4"]{--arrival:#fffaff;background:#080910;}
.card-viewer::before{content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse at 50% 60%,#d6773155,transparent 56%),radial-gradient(ellipse at 50% 37%,#f1b54877,transparent 58%);animation:gacha-atmosphere 460ms ease-out both}
.card-viewer[data-tier="4"]::before{background:radial-gradient(ellipse at 62% 55%,#fdf5ffdc,transparent 43%),radial-gradient(ellipse at 31% 75%,#5061a36e,transparent 49%),radial-gradient(circle at 27% 28%,white 1px,transparent 2px) 0 0/41px 61px,radial-gradient(circle at 70% 60%,#d4c0ff 1px,transparent 2px) 0 0/67px 93px,linear-gradient(105deg,#05060e 39%,#393454 70%,#1b1c34);}
.card-viewer__card{animation:gacha-arrival 430ms cubic-bezier(.18,.7,.24,1) both;filter:drop-shadow(0 0 18px color-mix(in srgb,var(--arrival) 63%,transparent));}
@keyframes gacha-atmosphere{from{opacity:.25;transform:scale(.98)}to{opacity:1;transform:scale(1)}}
@keyframes gacha-arrival{from{transform:translateY(13px) scale(.91);opacity:.37}62%{transform:translateY(0) scale(1.035);opacity:1}to{transform:scale(1);opacity:1}}
@media(prefers-reduced-motion:reduce){.card-viewer::before,.card-viewer__card{animation:none}}


/* Keep rare light behind the card and away from the close button. */
.card-viewer[data-form]::after{content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;background:var(--reveal-aura);opacity:.45;animation:rare-aura-in 640ms cubic-bezier(.2,.72,.32,1) both}
.card-viewer[data-form="yin"]{--arrival:#b3a5ff;--reveal-aura:radial-gradient(ellipse at 54% 59%,#8376ef65,transparent 52%),linear-gradient(133deg,transparent 31%,#5d56ab62 45%,#77bdd1a1 49%,#b889ff72 52%,transparent 66%);background:#080817}
.card-viewer[data-form="yin"]::before{background:radial-gradient(circle,#f9f4ff 1px,transparent 1.7px) 8px 12px/59px 71px,radial-gradient(circle,#b4a4ff 1px,transparent 1.7px) 12px 16px/83px 127px,radial-gradient(ellipse at 47% 60%,#433275,transparent 68%),#080817}
.card-viewer[data-form="yang"]{--arrival:#fbfaf1;--reveal-aura:radial-gradient(ellipse at 51% 65%,#fff 0%,#fff8d9aa 28%,transparent 62%);background:#e4ede8;color:#223a35}
.card-viewer[data-form="yang"]::before{background:radial-gradient(ellipse at 48% 44%,#fff 4%,transparent 58%),radial-gradient(ellipse at 22% 72%,#d4e8ed 10%,transparent 48%),radial-gradient(ellipse at 81% 30%,#f3d9e6 0,transparent 49%),#e4ede8}
.card-viewer[data-form="yang"] .summon-skip{background:#f8fbf2cc;border-color:#5c776b}
.card-viewer[data-form="yang"] .summon-skip:focus-visible{outline-color:#426458}
@keyframes rare-aura-in{0%{opacity:0;transform:scale(.96)}48%{opacity:.86}100%{opacity:.45;transform:scale(1)}}
@media(prefers-reduced-motion:reduce){.card-viewer[data-form]::after{animation:none}}
</style>
