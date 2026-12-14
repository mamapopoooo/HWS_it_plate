<template>
  <aside class="pve-trial" aria-label="本机剧情试玩">
    <h2>剧情与观山塔试玩</h2>
    <p>使用独立试玩三宠和测试存档。不影响你在平台上的宠物、积分或 Rank。</p>
    <a :href="'http://127.0.0.1:' + port + '/'" target="_blank" rel="noopener noreferrer">进入本机试玩</a>
  </aside>
</template>

<script setup lang="ts">
defineProps<{ port: number }>()
</script>

<style scoped>
.pve-trial { margin: 16px 0; padding: 12px; background: #f0f5eb; color: #263a32;
  border: 1px solid #7e9c89; border-radius: 10px; text-align: left; }
.pve-trial h2, .pve-trial p { margin: 0 0 7px; }
.pve-trial a { color: #235b48; font-weight: bold; }
</style>
