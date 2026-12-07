<script setup lang="ts">
import { computed } from 'vue'
import realmsSeed from '../../../docs/seeds/realms.json'

const props = defineProps<{
  realmKey: string | null
  lifetimePoints: number | null
}>()

const name = computed(() => props.lifetimePoints === null
  ? '未定'
  : realmsSeed.realms.find((realm) => realm.key === props.realmKey)?.name ?? '未定')
</script>

<template>
  <span :title="lifetimePoints === null ? '累计获得积分暂无证据' : `累计获得 ${lifetimePoints} 积分`">
    修行境界 <em>{{ name }}</em>
  </span>
</template>
