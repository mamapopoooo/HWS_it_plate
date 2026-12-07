<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import SummonArtwork from './SummonArtwork.vue';
import artMap from '../../../docs/art/ink-gacha-20261203/cinematic-20261204/card-art.json';
import { formImage, getTier, trigramGlyphs, type PetTemplate } from '@/config/gameConfig';
const props = withDefaults(defineProps<{
    pet: PetTemplate;
    isNew?: boolean;
    fragments?: number;
    back?: boolean;
}>(), { fragments: 0 });
const failed = ref(false);
const printed = computed(() => !!(artMap as Record<string, {front?:string}>)[props.pet.id]?.front);
const illustrated = computed(() => !!(artMap as Record<string, unknown>)[props.pet.id]);
const layered = computed(() => !!(artMap as Record<string, {foreground?:string}>)[props.pet.id]?.foreground);
const offset = ref({ x: 0, y: 0 });
function move(event: PointerEvent) {
  if (!layered.value || props.back || event.pointerType === 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  offset.value = { x: ((event.clientX - rect.left) / rect.width - .5) * 6, y: ((event.clientY - rect.top) / rect.height - .5) * 6 };
}
watch(() => props.pet.id, () => { failed.value = false; offset.value = { x: 0, y: 0 }; });
const tier = computed(() => getTier(props.pet.tier));
</script>
<template>
  <article class="spirit-card" :class="{ 'spirit-card--back': back, 'spirit-card--illustrated': illustrated && !back, 'spirit-card--printed': printed && !back, 'spirit-card--layered': layered && !back }" :data-tier="pet.tier" :style="{ '--card-accent': tier?.bezelColor, '--spirit-x': `${offset.x}px`, '--spirit-y': `${offset.y}px` }" @pointermove="move" @pointerleave="offset = { x: 0, y: 0 }">
    <template v-if="back"><strong class="card-back-title">墨境</strong><span class="card-back-caption">山海有灵 · 待君启封</span></template>
    <template v-else>
      <SummonArtwork v-if="illustrated" :pet="pet" />
      <span class="spirit-tier">{{ tier?.name }}</span><span v-if="isNew && !printed" class="spirit-new">新</span>
      <div v-if="!illustrated" class="spirit-art"><img v-if="!failed" :src="formImage(pet, 1)" :alt="pet.name" @error="failed = true" /><span v-else class="spirit-fallback">{{ trigramGlyphs(pet.trigram) }}</span></div>
      <div class="spirit-title"><h3>{{ printed ? pet.name.split('·')[0] : pet.name }}</h3><p>{{ printed ? pet.pinyin.split('·')[0].trim() : pet.pinyin }}</p><span v-if="printed && pet.name.includes('·')" class="spirit-epithet">{{ pet.name.split('·')[1] }}</span><span v-if="printed && isNew" class="spirit-inline-new">新</span></div>
      <footer><span>{{ trigramGlyphs(pet.trigram) }} · 初相</span><span>{{ isNew ? '初次相逢' : `灵纹 +${fragments}` }}</span></footer>
    </template>
  </article>
</template>
<style scoped>
.spirit-card{
  position:relative;
  isolation:isolate;
  display:flex;
  flex-direction:column;
  aspect-ratio:3/5;
  width:100%;
  overflow:hidden;
  color:var(--ink);
  background:linear-gradient(180deg,#fcfdfae8,#f5f6f3c7),url('/pet-garden/gacha/ink-sanctum.webp') center/cover;
  border:1px solid var(--card-accent,var(--jade));
  border-radius:12px 3px 12px 3px;
  box-shadow:0 14px 32px #172e2620,inset 0 0 0 5px var(--paper),inset 0 0 0 6px color-mix(in srgb,var(--card-accent) 45%,transparent)
}
.spirit-card:after{
  content:'';
  position:absolute;
  inset:10px;
  border:1px solid color-mix(in srgb,var(--card-accent) 28%,transparent);
  pointer-events:none;
  z-index:-1
}
.spirit-card:before{
  content:'';
  position:absolute;
  inset:0;
  background:radial-gradient(ellipse at 65% 35%,color-mix(in srgb,var(--card-accent) 18%,transparent),transparent 60%);
  z-index:-1
}
.spirit-tier{
  position:absolute;
  top:16px;
  left:16px;
  writing-mode:vertical-rl;
  letter-spacing:.25em;
  padding:8px 5px;
  color:var(--paper-light);
  background:var(--jade);
  font-family:var(--font-title);
  z-index:1
}
.spirit-new{
  position:absolute;
  right:16px;
  top:16px;
  color:var(--paper-light);
  background:var(--cinnabar,#a44338);
  padding:4px 6px;
  font-family:var(--font-title);
  z-index:1
}
.spirit-art{
  height:65%;
  display:grid;
  place-items:center;
  padding:24px 12px 0
}
.spirit-art img{
  width:100%;
  height:100%;
  min-height:0;
  object-fit:contain;
  filter:drop-shadow(0 12px 8px #192e2624)
}
.spirit-fallback{
  font-size:70px;
  color:var(--card-accent)
}
.spirit-title{
  padding:0 20px;
  flex:1
}
.spirit-title h3{
  font-family:var(--font-title);
  font-weight:500;
  font-size:clamp(13px,8cqw,28px);
  margin:8px 0 4px;
  letter-spacing:.12em
}
.spirit-title p{
  font-size:11px;
  color:var(--ink-3);
  margin:0
}
.spirit-card footer{
  display:flex;
  justify-content:space-between;
  gap:4px;
  margin:0 16px 16px;
  border-top:1px solid #294d3826;
  padding-top:10px;
  font-size:10px;
  color:var(--ink-2)
}
.spirit-card--back{
  align-items:center;
  justify-content:center;
  color:var(--paper);
  background:#173a30 url('/pet-garden/gacha/ink-cardback.webp') center/100% 100% no-repeat
}
.card-back-title{
  position:absolute;
  top:13%;
  left:0;
  right:0;
  text-align:center;
  text-shadow:0 2px 12px #102e24;
  font-family:var(--font-title);
  font-size:30px;
  letter-spacing:.3em;
  margin-top:35px
}
.card-back-caption{
  position:absolute;
  bottom:12%;
  text-shadow:0 2px 8px #102e24;
  font-size:10px;
  letter-spacing:.2em;
  margin-top:12px
}
.spirit-card[data-tier='3'],.spirit-card[data-tier='4']{
  box-shadow:0 16px 40px color-mix(in srgb,var(--card-accent) 22%,transparent),inset 0 0 0 5px var(--paper),inset 0 0 0 6px var(--card-accent)
}
.spirit-card { container-type: inline-size; }
.spirit-title { padding: 0 14px; min-height: 0; }
.spirit-title h3 { font-size: clamp(13px, 8cqw, 28px); line-height: 1.4; margin: 6px 0 4px; white-space: nowrap; letter-spacing: .04em; }
.spirit-title p { font-size: 10px; line-height: 1.35; }
.spirit-card footer { margin: 0 12px 12px; font-size: 9px; padding-top: 8px; }
.spirit-card--back { border-color: #b9c9bb; }
.spirit-card--back:before, .spirit-card--back:after { display: none; }
.spirit-card:hover { box-shadow: 0 18px 38px #172e2630; }
@media (hover: hover) { .spirit-card:not(.spirit-card--back) { transition: transform 220ms, box-shadow 220ms; } .spirit-card:not(.spirit-card--back):hover { transform: translateY(-4px) rotate(.6deg); } }
@media (prefers-reduced-motion: reduce) { .spirit-card { transition: none !important; transform: none !important; } }
.spirit-card.spirit-card--back { box-shadow: 0 14px 32px #172e2620; border-color: #b9c9bb; }
.spirit-card--illustrated{background:#10241e;color:#eef4e6;border-color:#c7b37f;}
.spirit-card--illustrated:after{z-index:2;border-color:#d2c1968f;inset:8px;}
.spirit-card--illustrated:before{display:none;}
.spirit-card--illustrated .spirit-tier,.spirit-card--illustrated .spirit-new{z-index:3;}
.spirit-card--illustrated .spirit-tier{background:#122a22bf;color:#f0d58f;border:1px solid #e0c97e55;}
.spirit-card--illustrated .spirit-title{position:absolute;z-index:2;left:4%;right:3%;bottom:13%;padding:10px 16px;background:linear-gradient(90deg,#071c16d4,transparent);text-shadow:0 2px 8px #000;}
.spirit-card--illustrated .spirit-title h3{font-size:clamp(13px,9cqw,32px);color:#f6e8bf;}
.spirit-card--illustrated .spirit-title p{color:#d7e2d3;}
.spirit-card--illustrated footer{position:absolute;left:5%;right:5%;bottom:0;z-index:2;margin:0 0 12px;background:#0b2119b8;border-color:#bdcfba70;color:#d9e4d2;}
.spirit-card--illustrated:hover:after{box-shadow:inset 0 0 16px #e7cd7b38;}
.spirit-card--printed{border:0;border-radius:9px;box-shadow:0 16px 34px #152b2340;}
.spirit-card--printed:after,.spirit-card--printed:before{display:none;}
.spirit-card--printed .spirit-tier{left:13%;top:7.5%;background:none;border:0;padding:0;font-size:clamp(9px,4cqw,14px);color:#f3d890;}
.spirit-card--printed .spirit-title{left:7%;top:17%;right:auto;bottom:auto;width:23%;background:none;padding:0;}
.spirit-card--printed .spirit-title h3{writing-mode:vertical-rl;font-size:clamp(22px,12cqw,48px);line-height:1.1;letter-spacing:.12em;color:#f1f4ed;white-space:nowrap;}
.spirit-card--printed .spirit-title p{margin-top:12px;white-space:nowrap;font-size:clamp(8px,3.4cqw,13px);color:#dfe5db;}
.spirit-epithet{display:block;font-size:clamp(8px,3.6cqw,13px);letter-spacing:.3em;margin-top:8px;color:#e8d3a4;}
/* 明亮场景中的小字使用局部墨底，避免压在鬃鳍上失去对比。 */
.spirit-card--printed .spirit-title p,.spirit-card--printed .spirit-epithet{width:max-content;background:#071c16e6;box-shadow:0 0 4px 2px #071c16e6;border-radius:1px;}
.spirit-card--printed .spirit-new{left:7%;right:auto;top:42%;font-size:clamp(8px,3.5cqw,13px);padding:2px 4px;}
.spirit-card--printed footer{left:8%;right:8%;bottom:2%;background:#0617109c;border:none;margin:0;padding:4px 0;font-size:clamp(7px,2.8cqw,10px);}
.spirit-card--printed:hover{transform:none;}
@media(prefers-reduced-motion:reduce){.spirit-card--printed:hover{transform:none;}}
.spirit-inline-new{display:block;width:max-content;margin-top:8px;padding:2px 4px;background:var(--cinnabar);color:var(--paper-light);font:400 clamp(8px,3.5cqw,13px)/1.2 var(--font-title);text-shadow:none;}
/* 二鱼使用底部题签，给浮出的头部和眼神留出完整空间。 */
.spirit-card--layered .spirit-tier{background:#071c16eb;padding:2px 3px;border-radius:2px;text-shadow:0 1px 2px #000;}
.spirit-card--layered .spirit-title{left:8%;right:8%;top:auto;bottom:8%;width:auto;padding:6px 8px;background:#071c16dc;display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;}
.spirit-card--layered .spirit-title h3{writing-mode:horizontal-tb;font-size:clamp(14px,7cqw,28px);margin:0;}
.spirit-card--layered .spirit-title p,.spirit-card--layered .spirit-epithet,.spirit-card--layered .spirit-inline-new{margin:0;background:none;box-shadow:none;}
.spirit-card--layered .spirit-inline-new{background:var(--cinnabar);}
</style>
