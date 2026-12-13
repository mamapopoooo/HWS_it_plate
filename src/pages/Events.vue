<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { v3Events } from '@/api/v3'

const events = ref<Array<{ id: string; name: string; description: string }>>([])
const state = ref<'loading' | 'ready' | 'error'>('loading')

onMounted(async () => {
  try {
    const data = await v3Events.getActive()
    if (!Array.isArray(data.events)) throw new Error('Invalid active events')
    events.value = data.events
      .filter((event: any) => typeof event?.id === 'string' && typeof event.name === 'string')
      .map((event: any) => ({ id: event.id, name: event.name, description: typeof event.description === 'string' ? event.description : '' }))
    state.value = 'ready'
  } catch {
    state.value = 'error'
  }
})
</script>

<template>
  <main class="ev gw-paper">
    <header class="ev__head">
      <h1>节气榜文</h1>
      <p>仅展示当前活动，奖励暂未开放。</p>
    </header>
    <p v-if="state === 'loading'" role="status">正在加载活动…</p>
    <p v-else-if="state === 'error'" role="status">活动暂不可用。</p>
    <p v-else-if="events.length === 0" role="status">当前暂无活动。</p>
    <article v-for="event in events" :key="event.id">
      <h2>{{ event.name }}</h2>
      <p>{{ event.description }}</p>
    </article>
    <router-link to="/lobby">返回大厅</router-link>
  </main>
</template>

<style scoped>
.ev { max-width: 50rem; margin: auto; padding: 1.5rem; }
.ev__head { margin-bottom: 1.25rem; }
.ev article { margin-bottom: 1rem; padding: 1rem; border: 1px solid currentColor; border-radius: .75rem; }
</style>
