<template>
  <div class="v3-quests">
    <!-- 水墨山水背景 -->
    <div class="bg-scene">
      <div class="cloud cloud-1"></div>
      <div class="cloud cloud-2"></div>
      <div class="mountain"></div>
    </div>

    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">任务</h1>
      <span class="page-subtitle">日积月累，功不唐捐</span>
    </div>

    <!-- 标签页切换 -->
    <div class="tab-bar">
      <button
        :class="['tab-btn', { active: activeTab === 'daily' }]"
        @click="activeTab = 'daily'"
      >
        每日
        <span v-if="unclaimedDaily > 0" class="tab-badge">{{ unclaimedDaily }}</span>
      </button>
      <button
        :class="['tab-btn', { active: activeTab === 'weekly' }]"
        @click="activeTab = 'weekly'"
      >
        每周
        <span v-if="unclaimedWeekly > 0" class="tab-badge">{{ unclaimedWeekly }}</span>
      </button>
    </div>

    <!-- 任务卷轴列表 -->
    <div class="quest-list" v-if="currentQuests.length > 0">
      <div
        v-for="quest in currentQuests"
        :key="quest.id"
        class="scroll-frame"
      >
        <div class="scroll-top-bar"></div>
        <div class="scroll-body">
          <div class="quest-content">
            <!-- 任务信息 -->
            <div class="quest-info">
              <div class="quest-name-row">
                <span class="quest-name">{{ quest.name }}</span>
                <span v-if="quest.claimed" class="claimed-stamp">已领取</span>
              </div>
              <div class="quest-desc">{{ quest.description }}</div>
            </div>

            <!-- 进度条 -->
            <div class="progress-section">
              <div class="progress-bar-wrap">
                <div
                  class="progress-bar"
                  :style="{ width: getProgressPercent(quest) + '%' }"
                ></div>
              </div>
              <div class="progress-text">
                <span>{{ quest.current_progress }} / {{ quest.target ?? "未设目标" }}</span>
                <span class="progress-percent">{{ getProgressPercent(quest) }}%</span>
              </div>
            </div>

            <!-- 奖励 + 领取按钮 -->
            <div class="quest-bottom">
              <div class="reward-info">
                <span class="reward-item reward-points">+{{ quest.reward_points || 0 }} 积分</span>
                <span class="reward-item reward-exp">+{{ quest.reward_exp || 0 }} 经验</span>
              </div>
              <button
                v-if="quest.completed && !quest.claimed"
                class="claim-btn"
                type="button"
                disabled
              >
                已完成 · 奖励暂未开放
              </button>
              <div v-else-if="quest.claimed" class="claimed-hint">已完成</div>
              <div v-else class="incomplete-hint">未完成</div>
            </div>
          </div>
        </div>
        <div class="scroll-bottom-bar"></div>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-else class="empty-state">
      <div v-if="!loading" class="empty-icon"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" aria-hidden="true" focusable="false" style="width:72px;height:48px;margin:0 auto 5px;display:block"><ellipse cx="48" cy="55" rx="34" ry="3" fill="#708675" opacity=".24"/><path d="M18 47 33 29l10 11 14-17 21 24" fill="none" stroke="#768d7e" stroke-width="1.2" opacity=".55"/><path d="M28 15h39l-5 8v22H29V20Z" fill="#f6edd6" stroke="#47685d" stroke-width="1.8"/><path d="M29 15c-7 0-7 8 0 8h32M30 44c0 7-9 7-9 0s9-7 9 0h36c0 6-5 8-9 8H26" fill="none" stroke="#47685d" stroke-width="1.6"/><path d="M36 28h17m-17 5h21m-21 5h12" stroke="#557569" stroke-width="1.2" opacity=".8"/><path d="M57 34h8v8h-8z" fill="#a65345"/><path d="M59 36h4m-2-1v6" stroke="#f6edd6" stroke-width=".7"/></svg></div>
      <div class="empty-text">{{ loading ? '加载中...' : '暂无任务' }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { api } from '@/api'

interface Quest {
  id: string
  name: string
  description: string
  target: number | null
  current_progress: number
  completed: boolean
  reward_points: number
  reward_exp: number
  claimed: boolean
  type: 'daily' | 'weekly'
}

const activeTab = ref<'daily' | 'weekly'>('daily')
const dailyQuests = ref<Quest[]>([])
const weeklyQuests = ref<Quest[]>([])
const loading = ref(false)

const currentQuests = computed(() => {
  return activeTab.value === 'daily' ? dailyQuests.value : weeklyQuests.value
})

const unclaimedDaily = computed(() => {
  return dailyQuests.value.filter(q => q.completed && !q.claimed).length
})

const unclaimedWeekly = computed(() => {
  return weeklyQuests.value.filter(q => q.completed && !q.claimed).length
})

function getProgressPercent(quest: Quest): number {
  const current = quest.current_progress || 0
  if (!quest.target) return 0
  return Math.min(100, Math.round((current / quest.target) * 100))
}

type QuestTemplate = Omit<Quest, 'target' | 'current_progress' | 'completed' | 'claimed'> & { condition_json?: string }
type QuestProgress = { quest_id: string; progress: number; completed: number; claimed: number }

function readTarget(template: QuestTemplate): number | null {
  try {
    const condition = JSON.parse(template.condition_json || '{}')
    const value = condition.count ?? condition.value
    if (Number.isSafeInteger(value) && value > 0) return value
    if (value == null && ['login', 'view_ranking'].includes(condition.type)) return 1
  } catch {
    // Unknown legacy condition: show the server progress, but do not invent a threshold.
  }
  return null
}

function mergeQuests(data: { quests?: QuestTemplate[]; progress?: QuestProgress[] }): Quest[] {
  const progress = new Map((data.progress || []).map(row => [row.quest_id, row]))
  return (data.quests || []).map(template => {
    const row = progress.get(template.id)
    return {
      ...template,
      target: readTarget(template),
      current_progress: row && Number.isSafeInteger(row.progress) && row.progress >= 0 ? row.progress : 0,
      completed: row?.completed === 1,
      claimed: row?.claimed === 1,
    }
  })
}

async function loadDailyQuests() {
  try {
    const data = await api.getDailyQuests()
    dailyQuests.value = mergeQuests(data)
  } catch (e) {
    console.error('加载每日任务失败:', e)
  }
}

async function loadWeeklyQuests() {
  try {
    const data = await api.getWeeklyQuests()
    weeklyQuests.value = mergeQuests(data)
  } catch (e) {
    console.error('加载每周任务失败:', e)
  }
}

watch(activeTab, () => {
  // 切换标签时确保数据已加载
  if (activeTab.value === 'daily' && dailyQuests.value.length === 0) {
    loadDailyQuests()
  } else if (activeTab.value === 'weekly' && weeklyQuests.value.length === 0) {
    loadWeeklyQuests()
  }
})

onMounted(async () => {
  loading.value = true
  await Promise.all([loadDailyQuests(), loadWeeklyQuests()])
  loading.value = false
})
</script>

<style scoped>
.v3-quests{width:min(100%,1140px);margin-inline:auto;padding:32px clamp(12px,3vw,36px) 44px;color:var(--ink);min-width:0}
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
@media(max-width:640px){.v3-quests{padding-top:22px}.tab-btn{flex-grow:1;padding-inline:9px}}
.quest-list{display:grid;gap:12px}
.quest-content,.quest-info,.progress-section{display:grid;gap:7px}
.quest-content{gap:14px}
.quest-name-row,.quest-bottom,.reward-info,.progress-text{display:flex;flex-wrap:wrap;gap:7px 12px;align-items:center}
.quest-name{font:clamp(17px,3vw,23px)/1.25 var(--font-title);overflow-wrap:anywhere}
.quest-desc,.progress-text,.incomplete-hint{color:var(--ink-2);overflow-wrap:anywhere}
.progress-text,.quest-bottom{justify-content:space-between}
.progress-bar-wrap{height:9px;overflow:hidden;border-radius:99px;background:var(--accent-soft)}
.progress-bar{height:100%;background:var(--accent);border-radius:99px}
.progress-percent,.reward-points,.claimed-hint{color:var(--accent);font-weight:700}
.reward-exp{color:var(--ink-2)}
.tab-badge,.claimed-stamp{padding:2px 7px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--accent-soft);color:var(--accent);font-size:.8rem}
.claim-btn{max-width:100%;min-height:44px;padding:7px 11px;color:var(--ink-2);font:inherit;background:var(--paper);border:1px solid var(--line);border-radius:var(--r-sm)}
.claim-btn:disabled{cursor:not-allowed}
.empty-state{border:1px dashed var(--line);border-radius:var(--r-md);background:var(--surface)}
@media(max-width:640px){.quest-bottom{align-items:flex-start}.quest-bottom .claim-btn{width:100%}}
</style>
