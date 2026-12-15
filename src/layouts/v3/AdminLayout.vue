<template>
  <div class="v3-admin-layout">
    <!-- 侧边栏 -->
    <aside class="sidebar">
      <div class="sidebar-header">
        <div class="sidebar-brand">墨境</div>
        <div class="sidebar-subtitle">教师管理</div>
      </div>
      <nav class="sidebar-nav">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          :class="['sidebar-link', { active: isActive(item.path) }]"
        >
          <span class="link-icon">{{ item.icon }}</span>
          <span class="link-label">{{ item.label }}</span>
        </router-link>
      </nav>
      <div class="sidebar-footer">
        <div class="footer-user">{{ authStore.user?.realName || '管理员' }}</div>
        <button class="footer-logout" @click="handleLogout">退出</button>
      </div>
    </aside>

    <!-- 主内容区 -->
    <div class="main-area">
      <header class="top-bar">
        <h1 class="page-title">{{ currentPageTitle }}</h1>
        <div class="top-right">
          <span class="points-display">💰 {{ pointsStore.totalPoints }}</span>
        </div>
      </header>
      <main class="main-content">
        <router-view />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { usePointsStore } from '@/stores/points'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const pointsStore = usePointsStore()

const navItems = [
  { path: '/admin', icon: '📊', label: '概览' },
  { path: '/admin/students', icon: '👥', label: '学生' },
  { path: '/admin/points', icon: '💰', label: '积分' },
  { path: '/admin/pets', icon: '🐾', label: '宠物' },
  { path: '/admin/skins', icon: '👘', label: '皮肤' },
  { path: '/admin/review', icon: '📝', label: '审核' }
]

const currentPageTitle = computed(() => {
  const item = navItems.find(i => isActive(i.path))
  return item?.label || '管理'
})

function isActive(path: string) {
  if (path === '/admin') return route.path === '/admin'
  return route.path.startsWith(path)
}

function handleLogout() {
  authStore.logout()
  router.push('/login')
}

pointsStore.loadPoints()
</script>

<style scoped>
.v3-admin-layout{display:grid;grid-template-columns:190px minmax(0,1fr);min-height:100dvh;background:var(--paper);color:var(--ink);font-family:var(--font-body)}
.sidebar{position:sticky;top:0;align-self:start;height:100dvh;display:flex;flex-direction:column;background:var(--surface);border-right:1px solid var(--line)}
.sidebar-header,.sidebar-footer{padding:18px 16px}
.sidebar-header{border-bottom:1px solid var(--line)}
.sidebar-brand{font:24px var(--font-title);letter-spacing:.12em}
.sidebar-subtitle,.footer-user{color:var(--ink-3);font-size:12px}
.sidebar-nav{flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px;padding:10px}
.sidebar-link{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:var(--r-sm);border:1px solid transparent;color:var(--ink);text-decoration:none;font-size:14px}
.sidebar-link:hover,.sidebar-link.active{background:var(--accent-soft);color:var(--accent)}
.sidebar-link.active{border-color:var(--line);font-weight:700}
.link-icon{filter:grayscale(1);font-size:13px}
.sidebar-footer{border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:8px}
.footer-logout{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:var(--r-sm);padding:5px 10px;cursor:pointer}
.footer-logout:hover{background:var(--accent-soft)}
.main-area{min-width:0}
.top-bar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px clamp(14px,3vw,36px);background:var(--surface);border-bottom:1px solid var(--line)}
.page-title{margin:0;font:19px var(--font-title);letter-spacing:.08em}
.points-display{font-variant-numeric:tabular-nums;color:var(--accent)}
.main-content{padding:clamp(14px,3vw,36px)}
@media(max-width:720px){
 .v3-admin-layout{grid-template-columns:minmax(0,1fr)}
 .sidebar{height:auto;position:static;border-right:0;border-bottom:1px solid var(--line)}
 .sidebar-header{padding:8px 14px;display:flex;align-items:baseline;gap:10px}
 .sidebar-brand{font-size:19px}
 .sidebar-nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:8px 14px}
 .sidebar-link{gap:5px;justify-content:center;padding:7px 4px;font-size:13px}
 .sidebar-footer{padding:6px 14px}
}
</style>
