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
  <Teleport to="body"><section ref="dialog" class="summon card-viewer" data-phase="reveal" role="dialog" aria-modal="true" :aria-label="`${tierName} · ${name}`" tabindex="-1">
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
</style>
