<template>
  <div class="v3-ranking">
    <!-- 水墨山水背景 -->
    <div class="bg-scene">
      <div class="cloud cloud-1"></div>
      <div class="cloud cloud-2"></div>
      <div class="mountain"></div>
    </div>

    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">封神榜</h1>
      <p class="page-subtitle">群英荟萃，谁与争锋</p>
    </div>

    <!-- 三个标签页 -->
    <div class="tab-bar" role="group" aria-label="榜单筛选">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        :class="['tab-btn', { active: activeTab === tab.id }]"
        type="button"
        :aria-pressed="activeTab === tab.id"
        @click="switchTab(tab.id)"
      >
        <span class="tab-icon" aria-hidden="true">{{ tab.icon }}</span>
        <span class="tab-label">{{ tab.label }}</span>
      </button>
    </div>

    <!-- 卷轴榜单 -->
    <p class="rank__sr-only" role="status" aria-live="polite" aria-atomic="true">{{ rankingStatus }}</p>
    <div class="scroll-frame" :aria-busy="loading">
      <div class="scroll-top"></div>
      <div class="scroll-body">
        <!-- 加载态 -->
        <div v-if="loading" class="state-box">
          <div class="loading-circle" aria-hidden="true"></div>
          <div class="state-text">榜单加载中...</div>
        </div>

        <!-- 错误态 -->
        <div v-else-if="error" class="state-box">
          <div class="state-icon" aria-hidden="true">⚠️</div>
          <div class="state-text error-text">{{ error }}</div>
          <button type="button" class="retry-btn" @click="loadRankingData">重新加载</button>
        </div>

        <!-- 空态 -->
        <div v-else-if="rankingList.length === 0" class="state-box">
          <div class="state-icon" aria-hidden="true">📜</div>
          <div class="state-text">{{ emptyMessage }}</div>
          <p class="state-text state-hint">可以切换其他榜单查看。</p>
        </div>

        <!-- 榜单内容 -->
        <template v-else>
          <!-- 前三名领奖台 -->
          <div v-if="topThree.length > 0" class="podium">
            <div
              v-for="(entry, idx) in topThree"
              :key="idx"
              :class="['podium-item', 'podium-' + entry.rank]"
            >
              <div class="podium-badge">{{ rankBadge(entry.rank) }}</div>
              <div class="podium-name">{{ rankingLabel(entry, idx) }}</div>
              <div class="podium-value">{{ formatValue(entry.value) }}</div>
            </div>
          </div>

          <!-- 分隔线 -->
          <div v-if="topThree.length > 0" class="divider">
            <span class="divider-line"></span>
            <span class="divider-text">每项展示前100名</span>
            <span class="divider-line"></span>
          </div>

          <!-- 完整排行列表 -->
          <div class="ranking-list">
            <div
              v-for="(entry, idx) in rankingList"
              :key="idx"
              :class="['rank-row', { 'is-me': entry.isMe }, { 'is-top3': entry.rank <= 3 }]"
            >
              <div class="rank-num-wrap">
                <span v-if="entry.rank <= 3" class="rank-medal">{{ rankBadge(entry.rank) }}</span>
                <span v-else class="rank-number">{{ entry.rank }}</span>
              </div>
              <div class="rank-info">
                <span class="rank-name">
                  {{ rankingLabel(entry, idx) }}
                </span>
              </div>
              <div class="rank-value">{{ formatValue(entry.value) }}</div>
            </div>
          </div>
        </template>
      </div>
      <div class="scroll-bottom"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useGameStore } from '@/stores/game'
import { v3Rankings } from '@/api/v3'

const gameStore = useGameStore()

// --- 标签页配置 ---
const tabs = [
  { id: 'points', label: '积分榜', icon: '🏅' },
  { id: 'power', label: '战力榜', icon: '⚔️' },
  { id: 'collection', label: '收集榜', icon: '📖' },
]

const activeTab = ref('points')
const loading = ref(true)
const error = ref('')
type RankingEntry = { value: number, rank: number, isMe: boolean, nickname?: string }

function rankingLabel(entry: RankingEntry, index: number) {
  return entry.nickname || (entry.isMe ? '我' : '榜友 ' + (index + 1))
}
const rankingList = ref<RankingEntry[]>([])
const activeLabel = computed(() => tabs.find(tab => tab.id === activeTab.value)?.label ?? '榜单')
const emptyMessage = computed(() => activeLabel.value + '暂时没有排名。')
const rankingStatus = computed(() => {
  if (loading.value) return '正在加载' + activeLabel.value + '。'
  if (error.value) return activeLabel.value + '加载失败：' + error.value
  if (!rankingList.value.length) return emptyMessage.value
  return activeLabel.value + '已更新，显示' + rankingList.value.length + '条排名。'
})

// --- 计算 ---
const topThree = computed(() => rankingList.value.filter(e => e.rank <= 3))

function rankBadge(rank: number): string {
  if (rank === 1) return '🥇'
  if (rank === 2) return '🥈'
  if (rank === 3) return '🥉'
  return String(rank)
}

function formatValue(value: any): string {
  if (typeof value === 'number') {
    return value.toLocaleString()
  }
  return String(value || '0')
}

// --- 数据加载 ---
let requestVersion = 0
async function loadRankingData() {
  const version = ++requestVersion
  loading.value = true
  error.value = ''
  rankingList.value = []
  try {
    const data = await v3Rankings.get(activeTab.value)
    if (version !== requestVersion) return
    rankingList.value = Array.isArray(data?.rankings) ? data.rankings : []
  } catch (e: any) {
    if (version !== requestVersion) return
    error.value = e.message || '加载榜单失败'
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

function switchTab(tabId: string) {
  if (activeTab.value === tabId) return
  activeTab.value = tabId
  loadRankingData()
}

// --- 生命周期 ---
onMounted(async () => {
  await gameStore.loadConfig()
  loadRankingData()
})
</script>

<style scoped>
.rank__sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.state-hint{margin:6px 0 0}

.v3-ranking{box-sizing:border-box;width:min(100%,1140px);margin-inline:auto;padding:32px clamp(12px,3vw,36px) 44px;color:var(--ink);min-width:0}
.bg-scene,.scroll-top,.scroll-bottom,.scroll-top-bar,.scroll-bottom-bar{display:none}
.page-header{padding-block:0 18px;border-bottom:1px solid var(--line)}
.page-title{margin:0;font:clamp(28px,4vw,42px)/1.3 var(--font-title);letter-spacing:.08em}
.page-subtitle{display:block;margin:.5rem 0 0;color:var(--ink-3);font-size:.86rem}
.tab-bar{display:flex;flex-wrap:wrap;gap:7px;margin:18px 0 14px}
.tab-btn,.retry-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 14px;min-height:44px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:var(--r-sm);font:inherit;cursor:pointer}
.tab-btn:hover,.retry-btn:hover{border-color:var(--accent);background:var(--accent-soft)}
.tab-btn.active{background:var(--accent-soft);color:var(--accent);border-color:var(--accent);font-weight:700}
.scroll-frame{min-width:0;border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper);background:var(--surface)}
.scroll-body{padding:clamp(12px,3vw,24px)}
.state-box,.empty-state{text-align:center;padding:30px 16px;color:var(--ink-2)}
@media(max-width:640px){.v3-ranking{padding-top:22px}.tab-btn{flex-grow:1;padding-inline:9px}}
.state-icon{margin-bottom:8px}.error-text{color:var(--bad)}.retry-btn{margin-top:12px}
.podium{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.podium-item{min-width:0;display:grid;gap:6px;padding:14px 8px;text-align:center;border:1px solid var(--line);border-radius:var(--r-md);background:var(--paper)}
.podium-1{border-color:var(--accent);background:var(--accent-soft)}
.podium-badge,.rank-num-wrap{font-size:1.2rem}.podium-name{font:1rem var(--font-title)}
.podium-value,.rank-value{font-variant-numeric:tabular-nums;font-weight:700;overflow-wrap:anywhere}
.divider{display:flex;align-items:center;gap:8px;color:var(--ink-3);font-size:.8rem;margin:18px 0 5px}
.divider-line{flex:1;border-top:1px solid var(--line)}
.rank-row{display:grid;grid-template-columns:38px minmax(0,1fr) minmax(0,auto);gap:8px;align-items:center;padding:10px 8px;border-bottom:1px solid var(--line)}
.rank-row:last-child{border-bottom:0}.rank-row.is-me{background:var(--accent-soft);border-radius:var(--r-sm);border-inline-start:2px solid var(--accent)}
.rank-info{min-width:0;overflow-wrap:anywhere}.rank-value{text-align:right}
</style>
