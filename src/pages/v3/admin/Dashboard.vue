<template>
  <div class="admin-dashboard">
    <!-- 页面标题 -->
    <div class="page-header">
      <h2 class="page-title">管理概览</h2>
      <span class="page-sub">墨境 · 教师管理台</span>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="loading-state">
      <div class="loading-icon">墨</div>
      <div class="loading-text">载入中…</div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-state">
      <div class="error-icon">✕</div>
      <div class="error-text">{{ error }}</div>
      <button class="retry-btn" @click="loadData">重试</button>
    </div>

    <template v-else>
      <!-- 四象统计卡片 -->
      <div class="stat-grid">
        <div v-for="s in statCards" :key="s.label" class="stat-card">
          <div class="scroll-frame">
            <div class="scroll-body">
              <div class="stat-icon">{{ s.icon }}</div>
              <div class="stat-value">{{ s.value }}</div>
              <div class="stat-label">{{ s.label }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 待审造物 + 快捷入口 -->
      <div class="bottom-row">
        <!-- 待审造物 -->
        <div class="review-card">
          <div class="scroll-frame">
            <div class="scroll-body">
              <h3 class="section-title">待审造物</h3>
              <div v-if="reviewLoading" class="inline-loading">加载中…</div>
              <div v-else-if="reviewError" class="inline-error">{{ reviewError }}</div>
              <div v-else class="review-count">
                <span class="review-num">{{ pendingCount }}</span>
                <span class="review-unit">件待审</span>
              </div>
              <router-link to="/admin/review" class="review-link">前往审核 →</router-link>
            </div>
          </div>
        </div>

        <!-- 快捷入口 -->
        <div class="links-card">
          <div class="scroll-frame">
            <div class="scroll-body">
              <h3 class="section-title">快捷入口</h3>
              <div class="link-grid">
                <router-link to="/admin/students" class="link-item">
                  <span class="link-icon">📋</span>
                  <span class="link-text">学生管理</span>
                </router-link>
                <router-link to="/admin/points" class="link-item">
                  <span class="link-icon">💰</span>
                  <span class="link-text">积分同步</span>
                </router-link>
                <router-link to="/admin/pets" class="link-item">
                  <span class="link-icon">🐾</span>
                  <span class="link-text">宠物管理</span>
                </router-link>
                <router-link to="/admin/skins" class="link-item">
                  <span class="link-icon">👘</span>
                  <span class="link-text">皮肤管理</span>
                </router-link>
                <router-link to="/admin/review" class="link-item">
                  <span class="link-icon">📜</span>
                  <span class="link-text">造物审核</span>
                </router-link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { api } from '@/api'
import { v3Admin } from '@/api/v3'

const loading = ref(true)
const error = ref('')
const stats = ref<any>(null)

const reviewLoading = ref(true)
const reviewError = ref('')
const pendingCount = ref(0)

const statCards = computed(() => [
  { icon: '🎓', label: '学生数', value: stats.value?.students ?? '-' },
  { icon: '🐾', label: '宠物数', value: stats.value?.pets ?? '-' },
  { icon: '⚔️', label: '战斗数', value: stats.value?.battles ?? '-' },
  { icon: '💰', label: '总积分', value: stats.value?.totalPoints ?? '-' }
])

async function loadData() {
  loading.value = true
  error.value = ''
  try {
    stats.value = await api.getStats()
  } catch (e: any) {
    error.value = e.message || '加载统计数据失败'
  } finally {
    loading.value = false
  }
}

async function loadPending() {
  reviewLoading.value = true
  reviewError.value = ''
  try {
    const data = await v3Admin.getPendingCustomPets()
    pendingCount.value = Array.isArray(data) ? data.length : (data?.count ?? 0)
  } catch (e: any) {
    reviewError.value = e.message || '加载待审数据失败'
  } finally {
    reviewLoading.value = false
  }
}

onMounted(() => {
  loadData()
  loadPending()
})
</script>

<style scoped>
.admin-dashboard{color:var(--ink);font-family:var(--font-body)}
.page-header{margin:0 0 20px;padding:4px 0 14px;border-bottom:1px solid var(--line)}
.page-title{margin:0;font:clamp(23px,3.1vw,34px)/1.35 var(--font-title);letter-spacing:.08em}
.page-sub,.stat-label,.review-unit,.inline-loading,.loading-text{color:var(--ink-3);font-size:13px}
.stat-grid,.bottom-row,.link-grid{display:grid;gap:12px}
.stat-grid{grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:16px}
.bottom-row{grid-template-columns:minmax(0,1fr) minmax(0,1.7fr)}
.link-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.scroll-frame,.loading-state,.error-state{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
.scroll-body{padding:clamp(11px,2vw,20px)}
.stat-icon,.link-icon{filter:grayscale(1);font-size:14px}
.stat-value,.review-num{font:clamp(23px,3vw,34px)/1.25 Georgia,serif;font-variant-numeric:tabular-nums}
.stat-value{color:var(--accent)}
.review-num,.error-icon,.inline-error{color:var(--seal)}
.review-unit{margin-left:6px}
.section-title{margin:0 0 11px;padding-bottom:8px;border-bottom:1px solid var(--line);font:18px var(--font-title)}
.review-link,.link-item,.retry-btn{color:var(--accent);background:var(--paper);border:1px solid var(--line);border-radius:var(--r-sm);text-decoration:none}
.review-link,.retry-btn{display:inline-block;margin-top:12px;padding:6px 12px}
.link-item{display:flex;align-items:center;gap:6px;padding:7px 8px;min-height:36px;font-size:13px}
.review-link:hover,.link-item:hover,.retry-btn:hover{background:var(--accent-soft)}
.retry-btn{cursor:pointer}
.loading-state,.error-state{padding:36px 18px;text-align:center}
.loading-icon,.error-icon{font:30px var(--font-title)}
@media(max-width:720px){.stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bottom-row{grid-template-columns:minmax(0,1fr)}.link-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
