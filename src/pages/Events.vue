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
.ev{width:min(100%,860px);min-width:0;margin-inline:auto;padding:32px clamp(12px,3vw,36px) 44px;color:var(--ink)}
.ev__head{margin-bottom:18px;padding-bottom:16px;border-bottom:1px solid var(--line)}
h1{margin:0;font:clamp(28px,4vw,42px)/1.3 var(--font-title);letter-spacing:.08em}
.ev__head p{margin:8px 0 0;color:var(--ink-3);font-size:.86rem}
h2{margin:0;font:1.15rem var(--font-title)}
.ev a{display:inline-flex;align-items:center;min-height:44px;padding:6px 12px;color:var(--accent);border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);text-decoration:none}
.ev a:hover{background:var(--accent-soft);border-color:var(--accent)}
@media(max-width:640px){.ev{padding-top:22px}}
.ev article,.ev > [role=status]{margin:0 0 12px;padding:clamp(12px,3vw,22px);border:1px solid var(--line);border-radius:var(--r-md);background:var(--surface);box-shadow:var(--sh-paper);overflow-wrap:anywhere}
.ev article p{margin:8px 0 0;color:var(--ink-2)}
.ev article p:empty{display:none}
</style>
