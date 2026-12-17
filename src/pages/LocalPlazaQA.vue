<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
const route = useRoute()
const enabled = computed(() => location.hostname === '127.0.0.1' && route.query.preview === '1')
const open = ref(false)
const preview = import.meta.env.BASE_URL + '__qa/cloud-plaza/index.html'
</script>
<template>
  <section v-if="enabled" aria-label="云阶广场本机预览" class="qa-plaza">
    <button v-if="!open" type="button" @click="open = true">试玩云阶广场（本机）</button>
    <template v-else>
      <button type="button" @click="open = false">返回原大厅</button>
      <iframe title="云阶广场（离线）" sandbox="allow-scripts" :src="preview" />
    </template>
  </section>
</template>
<style scoped>
.qa-plaza{position:relative;z-index:8;width:100%;min-width:0;padding:8px}
.qa-plaza iframe{display:block;width:100%;height:min(72vh,720px);border:1px solid #aaaf94;background:#e8e4d5}
.qa-plaza button{min-height:38px;margin-bottom:6px}
</style>
