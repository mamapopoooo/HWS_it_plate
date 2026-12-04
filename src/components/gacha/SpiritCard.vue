<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { formImage, getTier, trigramGlyphs, type PetTemplate } from '@/config/gameConfig';
const props = withDefaults(defineProps<{
    pet: PetTemplate;
    isNew?: boolean;
    fragments?: number;
    back?: boolean;
}>(), { fragments: 0 });
const failed = ref(false);
watch(() => props.pet.id, () => { failed.value = false; });
const tier = computed(() => getTier(props.pet.tier));
</script>
<template>
  <article class="spirit-card" :class="{ 'spirit-card--back': back }" :data-tier="pet.tier" :style="{ '--card-accent': tier?.bezelColor }">
    <template v-if="back"><strong class="card-back-title">墨境</strong><span class="card-back-caption">山海有灵 · 待君启封</span></template>
    <template v-else>
      <span class="spirit-tier">{{ tier?.name }}</span><span v-if="isNew" class="spirit-new">新</span>
      <div class="spirit-art"><img v-if="!failed" :src="formImage(pet, 1)" :alt="pet.name" @error="failed = true" /><span v-else class="spirit-fallback">{{ trigramGlyphs(pet.trigram) }}</span></div>
      <div class="spirit-title"><h3>{{ pet.name }}</h3><p>{{ pet.pinyin }}</p></div>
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
</style>
