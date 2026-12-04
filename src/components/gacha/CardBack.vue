<script setup lang="ts">
// 结果无关的通用卡背；不接收宠物、品阶或抽取回执。
</script>
<template>
  <div class="sealed-back" aria-label="墨境灵契卡背"><strong>墨境</strong><span>山海有灵 · 待君启封</span></div>
</template>
<style scoped>
.sealed-back { position:relative; width:100%; height:100%; aspect-ratio:3/5; box-sizing:border-box; overflow:hidden; border:1px solid #b9c9bb; border-radius:12px 3px 12px 3px; background:#173a30 url('/pet-garden/gacha/ink-cardback.webp') center/100% 100% no-repeat; box-shadow:0 14px 32px #172e2620; color:var(--paper-light); }
.sealed-back strong { position:absolute; top:20%; left:0; right:0; text-align:center; font-family:var(--font-title); font-size:clamp(20px,2.4vw,30px); letter-spacing:.3em; text-shadow:0 2px 12px #102e24; }
.sealed-back>span { position:absolute; bottom:12%; left:0; right:0; text-align:center; font-size:10px; letter-spacing:.15em; text-shadow:0 2px 8px #102e24; }
</style>
