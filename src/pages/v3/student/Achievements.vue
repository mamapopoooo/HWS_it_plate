<template>
  <div class="v3-achievements">
    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">功名册</h1>
      <span class="page-subtitle">功成名就，青史留名</span>
    </div>

    <!-- 统计概览 -->
    <div v-if="!loading && !unavailable" class="stats-bar">
      <div class="stat-item">
        <span class="stat-value">{{ unlockedCount }}</span>
        <span class="stat-label">已解锁</span>
      </div>
      <div class="stat-divider"></div>
      <div class="stat-item">
        <span class="stat-value">{{ totalCount }}</span>
        <span class="stat-label">全部成就</span>
      </div>
    </div>

    <!-- 分类筛选 -->
    <div class="category-bar" v-if="categories.length > 1">
      <button
        v-for="cat in categories"
        :key="cat.value"
        :class="['cat-btn', { active: activeCategory === cat.value }]"
        :aria-pressed="activeCategory === cat.value"
        @click="activeCategory = cat.value"
      >{{ cat.label }}</button>
    </div>

    <!-- 成就网格 -->
    <div class="achievement-grid" v-if="filteredAchievements.length > 0">
      <div
        v-for="ach in filteredAchievements"
        :key="ach.id"
        :class="[
          'achievement-card',
          {
            locked: !ach.unlocked,
            unlocked: ach.unlocked
          }
        ]"
      >
        <!-- 卡片头部 -->
        <div class="ach-header">
          <div class="ach-icon-wrap" :class="{ 'icon-locked': !ach.unlocked }">
            <span class="ach-icon">{{ getCategoryIcon(ach.category) }}</span>
          </div>
          <div class="ach-title-area">
            <div class="ach-name">{{ ach.name }}</div>
            <div class="ach-category">{{ getCategoryName(ach.category) }}</div>
          </div>
        </div>

        <!-- 描述 -->
        <div class="ach-desc">{{ ach.description }}</div>

        <!-- 奖励信息 -->
        <div class="ach-reward">
          <span class="reward-tag" v-if="ach.reward_points">
            +{{ ach.reward_points }} 积分
          </span>
          <span class="reward-tag reward-tag-exp" v-if="ach.reward_exp">
            +{{ ach.reward_exp }} 经验
          </span>
        </div>

        <!-- 状态区 -->
        <div class="ach-footer">
          <!-- 进度（如果有） -->
          <div v-if="ach.target > 0" class="ach-progress">
            <div class="ach-progress-bar-wrap">
              <div
                class="ach-progress-bar"
                :style="{ width: getAchProgress(ach) + '%' }"
              ></div>
            </div>
            <span class="ach-progress-text">
              {{ ach.current_progress || 0 }}/{{ ach.target }}
            </span>
          </div>

          <!-- 已领取印章 -->
          <button v-if="ach.unlocked" type="button" class="claim-btn" disabled>
            奖励暂未开放
          </button>

          <div v-else-if="!ach.unlocked" class="locked-hint">未解锁</div>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-else class="empty-state" role="status">
      <div class="empty-icon">🏅</div>
      <div class="empty-text">{{ loading ? '加载中...' : unavailable ? '成就暂不可用' : '暂无成就' }}</div>
      <button v-if="unavailable" class="cat-btn" type="button" @click="loadMyAchievements">重新读取成就</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { api } from '@/api'

interface Achievement {
  id: string
  name: string
  description: string
  category: string
  reward_points: number
  reward_exp: number
  target: number
  current_progress?: number
  unlocked: boolean
  completed_at?: number | null
}

const allAchievements = ref<Achievement[]>([])
const myAchievementIds = ref<Set<string>>(new Set())
const unavailable = ref(false)
const loading = ref(true)
const activeCategory = ref('all')

// 合并成就数据
const achievements = computed(() => {
  return allAchievements.value.map(ach => {
    const unlocked = myAchievementIds.value.has(ach.id)
    return { ...ach, unlocked }
  })
})

// 分类列表
const categories = computed(() => {
  const cats = new Set<string>()
  for (const ach of allAchievements.value) {
    if (ach.category) cats.add(ach.category)
  }
  const list = [{ value: 'all', label: '全部' }]
  for (const c of cats) {
    list.push({ value: c, label: getCategoryName(c) })
  }
  return list
})

// 筛选后的成就
const filteredAchievements = computed(() => {
  if (activeCategory.value === 'all') return achievements.value
  return achievements.value.filter(a => a.category === activeCategory.value)
})

// 统计
const totalCount = computed(() => allAchievements.value.length)
const unlockedCount = computed(() => achievements.value.filter(a => a.unlocked).length)

// 分类图标
const categoryIcons: Record<string, string> = {
  battle: '⚔️',
  collection: '📜',
  social: '🤝',
  pet: '🐾',
  quest: '📋',
  special: '✨',
  default: '🏅'
}

function getCategoryIcon(category: string): string {
  return categoryIcons[category] || categoryIcons.default
}

const categoryNames: Record<string, string> = {
  battle: '战斗',
  collection: '收集',
  social: '社交',
  pet: '宠物',
  quest: '任务',
  special: '特殊',
  default: '通用'
}

function getCategoryName(category: string): string {
  return categoryNames[category] || categoryNames.default || category
}

function getAchProgress(ach: Achievement): number {
  if (!ach.target) return 0
  return Math.min(100, Math.round(((ach.current_progress || 0) / ach.target) * 100))
}

async function loadMyAchievements() {
  loading.value = true
  unavailable.value = false
  try {
    const { achievements: rows } = await api.getMyAchievements()
    if (!Array.isArray(rows)) throw new Error('成就数据不可用')
    allAchievements.value = rows
    myAchievementIds.value = new Set(rows
      .filter((row: Achievement) => typeof row.completed_at === 'number' && Number.isFinite(row.completed_at))
      .map((row: Achievement) => row.id))
  } catch {
    unavailable.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadMyAchievements)
</script>

<style scoped>
.v3-achievements{width:min(100%,1140px);min-width:0;margin-inline:auto;padding:32px clamp(12px,3vw,36px) 44px;color:var(--ink)}
.page-header{padding-block:0 18px;border-bottom:1px solid var(--line);margin-bottom:18px}
.page-title{margin:0;font:clamp(28px,4vw,42px)/1.3 var(--font-title);letter-spacing:.08em}
.page-subtitle{display:block;margin-top:.5rem;color:var(--ink-3);font-size:.86rem}
.stats-bar,.achievement-card,.empty-state{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
.stats-bar{display:flex;align-items:center;padding:12px 0;margin-bottom:16px}
.stat-item{flex:1;display:grid;justify-items:center;gap:2px}.stat-value{font-size:1.35rem;color:var(--accent);font-variant-numeric:tabular-nums;font-weight:700}
.stat-label,.ach-category,.locked-hint{color:var(--ink-3);font-size:.8rem}.stat-divider{height:30px;border-left:1px solid var(--line)}
.category-bar{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 16px}
.cat-btn{min-height:44px;padding:6px 14px;font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-sm);cursor:pointer}
.cat-btn:hover,.cat-btn.active{color:var(--accent);background:var(--accent-soft);border-color:var(--accent)}
.cat-btn.active{font-weight:700}
.achievement-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.achievement-card{min-width:0;display:flex;flex-direction:column;gap:10px;padding:clamp(12px,2vw,18px);overflow-wrap:anywhere}
.achievement-card.unlocked{border-inline-start:3px solid var(--accent)}
.ach-header{display:flex;align-items:center;gap:10px}
.ach-icon-wrap{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:var(--r-sm);background:var(--accent-soft);font-size:1.1rem}
.ach-icon-wrap.icon-locked{border:1px solid var(--line);background:var(--paper)}
.ach-name{font:1.12rem var(--font-title)}.ach-desc{font-size:.87rem;color:var(--ink-2)}
.ach-reward,.ach-footer{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.reward-tag,.claim-btn{padding:3px 8px;color:var(--accent);background:var(--accent-soft);border:1px solid var(--line);border-radius:var(--r-sm);font-size:.78rem}
.ach-footer{margin-top:auto;padding-top:9px;border-top:1px solid var(--line)}
.ach-progress{flex:1 1 100px;display:flex;align-items:center;gap:6px}
.ach-progress-bar-wrap{flex:1;min-width:24px;height:6px;background:var(--paper-2);border-radius:4px;overflow:hidden}
.ach-progress-bar{height:100%;background:var(--accent)}
.ach-progress-text{font-size:.76rem;font-variant-numeric:tabular-nums;white-space:nowrap}
.claim-btn:disabled{cursor:not-allowed}.empty-state{padding:28px 12px;text-align:center;color:var(--ink-2)}
@media(max-width:640px){.v3-achievements{padding-top:22px}.achievement-grid{grid-template-columns:minmax(0,1fr)}}
</style>
