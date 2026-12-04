<script setup lang="ts">
// 两个现有路由共用同一求签页面与已验证的服务端回执流程，避免演出和交易状态漂移。
import Gacha from '@/pages/Gacha.vue';
import { usePointsStore } from '@/stores/points';
const points = usePointsStore();
</script>

<template>
  <Gacha @wallet="points.totalPoints = $event" />
</template>
