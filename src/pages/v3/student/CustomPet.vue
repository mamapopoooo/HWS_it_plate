<template>
  <main class="creation-preview" aria-labelledby="creation-title">
    <h1 id="creation-title">造物预览</h1>
    <p>投稿暂未开放。</p>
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
.creation-preview {
  max-width: 42rem;
  margin: auto;
  padding: 1.5rem;
}
.creation-preview section {
  margin: 1.25rem 0;
  padding: 1rem;
  border: 1px solid currentColor;
  border-radius: .75rem;
}
.creation-preview dd {
  margin: 0 0 .75rem;
  overflow-wrap: anywhere;
}
</style>
