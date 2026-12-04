<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formImage, trigramGlyphs, type PetTemplate } from '@/config/gameConfig'
import artMap from '../../../docs/art/ink-gacha-20261203/cinematic-20261204/card-art.json'
const props = defineProps<{ pet: PetTemplate; decorative?: boolean }>()
const failed = ref(0)
const front = computed(() => (artMap as Record<string, { front?: string }>)[props.pet.id]?.front)
const image = computed(() => failed.value === 0 && front.value ? front.value : formImage(props.pet, 1))
watch(() => props.pet.id, () => { failed.value = 0 })
</script>
<template>
  <div class="layered-art" :aria-hidden="decorative ? true : undefined">
    <img v-if="failed < 2" :class="failed === 0 && front ? 'art-printed' : 'art-fallback-image'" :src="image" :alt="decorative ? '' : pet.name" @error="failed++" />
    <span v-else class="art-fallback">{{ trigramGlyphs(pet.trigram) }}</span>
    <div class="art-foil" aria-hidden="true" />
  </div>
</template>
<style scoped>
.layered-art{position:absolute;inset:0;isolation:isolate;overflow:hidden;background:#0c211f;}
.art-printed{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;}
.art-fallback-image{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;}
.art-fallback{position:absolute;inset:0;display:grid;place-items:center;font-size:90px;color:#dce8df;}
.art-foil{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,#f1dfac20 43%,#f3ead22c 47%,transparent 58%);opacity:0;mix-blend-mode:screen;pointer-events:none;transform:translate(var(--front-x,0px),var(--front-y,0px));transition:opacity 300ms,transform 400ms;}
.layered-art:hover .art-foil{opacity:1;}
@media(prefers-reduced-motion:reduce){.art-foil{transition:none;transform:none;}}
</style>
