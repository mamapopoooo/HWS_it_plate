<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formImage, trigramGlyphs, type PetTemplate } from '@/config/gameConfig'
import artMap from '../../../docs/art/ink-gacha-20261203/cinematic-20261204/card-art.json'
const props = defineProps<{ pet: PetTemplate; decorative?: boolean }>()
const failed = ref(0)
const art = computed(() => (artMap as Record<string, { front?: string; foreground?: string; tone?: string }>)[props.pet.id])
const front = computed(() => art.value?.front)
const layered = computed(() => failed.value === 0 && !!art.value?.foreground)
const image = computed(() => failed.value === 0 && front.value ? front.value : formImage(props.pet, 1))
watch(() => props.pet.id, () => { failed.value = 0 })
</script>
<template>
  <div class="layered-art" :class="{ 'layered-art--depth': layered }" :aria-hidden="decorative ? true : undefined">
    <img v-if="failed < 2" :class="failed === 0 && front ? 'art-printed' : 'art-fallback-image'" :src="image" :alt="decorative ? '' : pet.name" @error="failed++" />
    <span v-else class="art-fallback">{{ trigramGlyphs(pet.trigram) }}</span>
    <img v-if="layered" class="art-spirit" :class="`art-spirit--${art?.tone}`" :src="art?.foreground" alt="" aria-hidden="true" @error="failed = 1" />
  </div>
</template>
<style scoped>
.layered-art{position:absolute;inset:0;isolation:isolate;overflow:hidden;background:#0c211f;}
.art-printed{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;}
.art-fallback-image{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;}
.art-fallback{position:absolute;inset:0;display:grid;place-items:center;font-size:90px;color:#dce8df;}
.layered-art--depth{perspective:1000px;}
.art-spirit{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none;transform:translate3d(var(--spirit-x,0px),var(--spirit-y,0px),20px) scale(.94);transform-origin:50% 55%;filter:drop-shadow(0 0 .8px #fff4d6e6) drop-shadow(0 0 2px #e8c67599) drop-shadow(0 0 6px #dbe8f580) drop-shadow(0 10px 6px #0610145c);transition:transform 140ms ease-out;}
.art-spirit--light{filter:drop-shadow(0 0 .7px #f8fcffe6) drop-shadow(0 0 4px #eef7ff66) drop-shadow(0 10px 6px #0610145c);}
@media(prefers-reduced-motion:reduce){.art-spirit{transform:scale(.96);transition:none;}}
</style>
