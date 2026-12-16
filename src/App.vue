<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import GachaAnnouncementMount from '@/components/gacha/GachaAnnouncementMount.vue'
import { rareNoticePackOpen } from '@/components/gacha/pack-state'
const route=useRoute()
const studentRoute=computed(()=>route.meta.requiresAuth===true&&route.meta.role==='student'&&route.query.preview!=='1')
</script>
<template>
  <RouterView />
  <GachaAnnouncementMount :student-route="studentRoute" :paused="rareNoticePackOpen" />
</template>
