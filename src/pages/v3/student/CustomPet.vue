<template>
  <main class="creation-preview" aria-labelledby="creation-title">
    <header class="creation-preview__head">
      <h1 id="creation-title">造物预览</h1>
      <p>投稿暂未开放。</p>
    </header>
    <section aria-labelledby="creation-record">
      <h2 id="creation-record">当前可查记录</h2>
      <p>这里只显示系统当前返回的一条记录，不是完整历史。</p>
      <p v-if="state === 'loading'" role="status">正在读取记录…</p>
      <p v-else-if="state === 'error'" role="status">记录暂不可用。</p>
      <p v-else-if="!record">暂无可查记录。</p>
      <dl v-else>
        <dt>造物名称</dt>
        <dd>{{ record.name }}</dd>
        <dt>审核状态</dt>
        <dd>{{ record.status }}</dd>
      </dl>
    </section>
    <router-link to="/collection">返回图鉴</router-link>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { API_ROOT, request } from '@/api'

const state = ref<'loading' | 'ready' | 'error'>('loading')
const record = ref<{ name: string; status: string } | null>(null)

onMounted(async () => {
  try {
    const { pet } = await request<{ pet: { name?: unknown; status?: unknown } | null }>(`${API_ROOT}/v3/custom-pets/my`, { cache: 'no-store' })
    if (pet !== null) {
      if (typeof pet?.name !== 'string') throw new Error('Invalid creation preview')
      const status = pet.status === 'pending' ? '审核中'
        : pet.status === 'approved' ? '已通过'
        : pet.status === 'rejected' ? '已驳回' : '状态未知'
      record.value = { name: pet.name, status }
    }
    state.value = 'ready'
  } catch {
    state.value = 'error'
  }
})
</script>

<style scoped>
.creation-preview{width:min(100%,860px);min-width:0;margin-inline:auto;padding:32px clamp(12px,3vw,36px) 44px;color:var(--ink)}
.creation-preview__head{margin-bottom:18px;padding-bottom:16px;border-bottom:1px solid var(--line)}
h1{margin:0;font:clamp(28px,4vw,42px)/1.3 var(--font-title);letter-spacing:.08em}
.creation-preview__head p{margin:8px 0 0;color:var(--ink-3);font-size:.86rem}
h2{margin:0;font:1.15rem var(--font-title)}
.creation-preview a{display:inline-flex;align-items:center;min-height:44px;padding:6px 12px;color:var(--accent);border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);text-decoration:none}
.creation-preview a:hover{background:var(--accent-soft);border-color:var(--accent)}
@media(max-width:640px){.creation-preview{padding-top:22px}}
.creation-preview section{padding:clamp(12px,3vw,22px);margin:0 0 14px;border:1px solid var(--line);border-radius:var(--r-md);background:var(--surface);box-shadow:var(--sh-paper)}
.creation-preview section p{color:var(--ink-2)}
.creation-preview dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 18px;margin:0;padding-top:12px;border-top:1px solid var(--line)}
.creation-preview dt{color:var(--ink-3)}.creation-preview dd{margin:0;overflow-wrap:anywhere}
</style>
