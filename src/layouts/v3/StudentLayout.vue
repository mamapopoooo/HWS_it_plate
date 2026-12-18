<template>
  <div class="v3-student-layout">
    <!-- 水墨背景 -->
    <div class="ink-bg">
      <div class="ink-mountain"></div>
      <div class="ink-cloud c1"></div>
      <div class="ink-cloud c2"></div>
    </div>

    <!-- 顶部导航栏 -->
    <nav class="top-nav" aria-label="学生导航">
      <div class="nav-inner">
        <div class="nav-left">
          <router-link to="/student" class="nav-brand">墨境</router-link>
          <span class="nav-divider">·</span>
          <span class="nav-user">{{ authStore.user?.realName || '修行者' }}</span>
        </div>
        <div class="nav-center">
          <router-link
            v-for="item in navItems"
            :key="item.path"
            :to="item.path"
            :class="['nav-link', { active: isActive(item.path) }]"
            :aria-current="isActive(item.path) ? 'page' : undefined"
          >
            <span class="nav-icon">{{ item.icon }}</span>
            <span class="nav-label">{{ item.label }}</span>
          </router-link>
        </div>
        <div class="nav-right">
          <span class="nav-points">💰 {{ pointsStore.totalPoints }}</span>
          <a href="/" class="platform-return">返回课程平台</a>
          <button class="nav-logout" @click="handleLogout">退出</button>
        </div>
      </div>
    </nav>

    <!-- 内容区 -->
    <main class="main-content">
      <router-view />
    </main>

    <!-- 底部印章 -->
    <div class="footer-seal">
      <div class="seal-stamp">宏文</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { usePointsStore } from '@/stores/points'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const pointsStore = usePointsStore()

const navItems = [
  { path: '/student', icon: '🏠', label: '首页' },
  { path: '/student/pets', icon: '🐾', label: '宠物' },
  { path: '/student/gacha', icon: '🎋', label: '求签' },
  { path: '/student/collection', icon: '📜', label: '图鉴' },
  { path: '/student/battle', icon: '⚔️', label: '斗法' },
  { path: '/student/shop', icon: '🏪', label: '集市' },
  { path: '/student/ranking', icon: '🏆', label: '封神榜' },
  { path: '/student/character', icon: '👘', label: '角色' },
  { path: '/student/quests', icon: '📋', label: '任务' },
  { path: '/student/achievements', icon: '🎖️', label: '功名' }
]

function isActive(path: string) {
  if (path === '/student') return route.path === '/student'
  return route.path.startsWith(path)
}

function handleLogout() {
  authStore.logout()
  router.push('/login')
}

pointsStore.loadPoints()
</script>

<style scoped>
.v3-student-layout {
  min-height: 100vh;
  background: #f2f2f2;
  font-family: 'Songti SC', 'STSong', 'Noto Serif SC', Georgia, serif;
  color: #111111;
  position: relative;
}

/* 水墨背景 */
.ink-bg {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}
.ink-mountain {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 30%;
  background: linear-gradient(to top, rgba(28,28,36,0.05), transparent);
  clip-path: polygon(0% 100%, 15% 55%, 30% 75%, 50% 35%, 70% 65%, 85% 40%, 100% 60%, 100% 100%);
}
.ink-cloud {
  position: absolute;
  width: 250px;
  height: 50px;
  background: radial-gradient(ellipse, rgba(28,28,36,0.03) 0%, transparent 70%);
  border-radius: 50%;
  animation: cloud-drift 35s linear infinite;
}
.c1 { top: 12%; left: -250px; }
.c2 { top: 25%; left: -250px; width: 350px; animation-delay: 18s; animation-duration: 45s; }
@keyframes cloud-drift {
  from { transform: translateX(0); }
  to { transform: translateX(calc(100vw + 500px)); }
}

/* 顶部导航 */
.top-nav {
  position: sticky;
  top: 0;
  z-index: 50;
  background: linear-gradient(to bottom, #e4e4e4, #e4e4e4ee);
  border-bottom: 2px solid #8a8a8a;
  backdrop-filter: blur(8px);
}
.nav-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 8px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.nav-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.nav-brand {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 18px;
  font-weight: bold;
  color: #1f1f1f;
  text-decoration: none;
  letter-spacing: 0.1em;
}
.nav-divider { color: #8a8a8a; }
.nav-user {
  font-size: 13px;
  color: #3a3a3a;
}
.nav-center {
  display: flex;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
}
.nav-center::-webkit-scrollbar { display: none; }
.nav-link {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 4px 10px;
  border-radius: 6px;
  text-decoration: none;
  color: #3a3a3a;
  font-size: 12px;
  transition: all 0.15s;
  white-space: nowrap;
  border: 1px solid transparent;
}
.nav-link:hover {
  background: rgba(201,162,39,0.1);
  color: #111111;
}
.nav-link.active {
  background: #8a8a8a;
  color: white;
  border-color: #2b2b2b;
}
.nav-icon { font-size: 16px; line-height: 1; }
.nav-label {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 11px;
  margin-top: 1px;
}
.nav-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.nav-points {
  font-family: Georgia, serif;
  font-size: 14px;
  font-weight: bold;
  color: #8a8a8a;
}
.nav-logout {
  padding: 4px 12px;
  background: transparent;
  border: 1px solid #1f1f1f;
  border-radius: 4px;
  color: #1f1f1f;
  font-size: 12px;
  cursor: pointer;
  font-family: 'KaiTi', 'STKaiti', serif;
  transition: all 0.12s;
}
.nav-logout:hover {
  background: #1f1f1f;
  color: white;
}

/* 内容区 */
.main-content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
  position: relative;
  z-index: 1;
}

/* 底部印章 */
.footer-seal {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 10;
  pointer-events: none;
}
.seal-stamp {
  width: 40px;
  height: 40px;
  background: #1f1f1f;
  color: #f2f2f2;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 16px;
  font-weight: bold;
  transform: rotate(-6deg);
  opacity: 0.6;
  box-shadow: 0 2px 4px rgba(192,57,43,0.3);
}

@media (max-width: 768px) {
  .nav-left { display: none; }
  .nav-right { gap: 6px; }
  .nav-points { font-size: 12px; }
  .nav-link { padding: 4px 6px; }
}
.v3-student-layout { background:var(--paper,#f5f6f3); color:var(--ink,#20342d); font-family:var(--font-body,serif); }
.ink-bg { display:none; }
.top-nav { background:var(--surface,#fcfdfa); border-bottom:1px solid var(--line,#dce3da); backdrop-filter:none; }
.nav-inner { max-width:1240px; padding:12px 24px; display:grid; grid-template-columns:minmax(120px,auto) minmax(0,1fr) auto; gap:16px; }
.nav-left { min-width:0; display:flex; }
.nav-brand { font:22px var(--font-title,serif); color:var(--ink,#20342d); border-left:2px solid var(--seal,#87564e); padding-left:10px; }
.nav-user { max-width:110px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--ink-2,#52665b); }
.nav-center { justify-content:center; gap:2px; min-width:0; }
.nav-link { flex:0 0 auto; min-height:44px; justify-content:center; padding:4px 9px; color:var(--ink-2,#52665b); border-radius:4px; }
.nav-link:hover,.nav-link.active { background:var(--accent-soft,#e9efe8); color:var(--accent,#38584a); border-color:var(--line,#dce3da); }
.nav-label { font:inherit; font-size:12px; }
.nav-points { color:var(--accent,#38584a); white-space:nowrap; }
.nav-logout { border-color:var(--line,#dce3da); color:var(--accent,#38584a); min-height:36px; }
.nav-logout:hover { background:var(--accent-soft,#e9efe8); color:var(--ink,#20342d); }
.main-content { max-width:1240px; min-width:0; padding:24px; }
.footer-seal { position:static; display:flex; justify-content:center; padding:8px 0 24px; }
.seal-stamp { background:transparent; color:var(--seal,#87564e); border:1px solid currentColor; box-shadow:none; transform:none; }
@media(max-width:1100px){ .nav-center { justify-content:flex-start; } }
@media(max-width:768px){ .nav-inner { grid-template-columns:minmax(0,1fr) auto; gap:7px 9px; padding:8px 12px; } .nav-center { grid-area:2 / 1 / 3 / -1; display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); overflow:visible; } .nav-link { min-width:0; padding:3px 1px; } .nav-label { font-size:11px; } .nav-right { grid-column:2; grid-row:1; } .main-content {padding:14px 10px;} }


.platform-return { display: inline-flex; align-items: center; min-height: 34px; flex: none; white-space: nowrap; color: var(--ink, #244139); text-underline-offset: 3px; font-size: 12px; }
.platform-return:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>
