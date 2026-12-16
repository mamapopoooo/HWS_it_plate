<template>
  <div class="admin-review">
    <!-- 水墨山水背景 -->
    <div class="bg-scene">
      <div class="cloud cloud-1"></div>
      <div class="cloud cloud-2"></div>
      <div class="mountain"></div>
    </div>

    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">造物审核</h1>
      <span class="page-subtitle" v-if="!loading && !error">
        待审核 {{ pendingItems.filter(item => item.status === 'pending').length }} 件
      </span>
    </div>

    <!-- 加载 / 错误 -->
    <div v-if="loading" class="state-box">
      <div class="ink-spinner"></div>
      <span>载入审核队列…</span>
    </div>
    <div v-else-if="error" class="state-box error" role="alert">
      <span>⚠ {{ error }}</span>
      <button class="retry-btn" @click="loadData">重试</button>
    </div>

    <!-- 空态 -->
    <div v-else-if="pendingItems.length === 0" class="empty-state">
      <div class="empty-scroll">
        <div class="scroll-top"></div>
        <div class="scroll-body">
          <div class="empty-content">
            <span class="empty-icon">📜</span>
            <p class="empty-text">暂无待审核造物</p>
            <p class="empty-hint">学生提交的自定义宠物将在此显示</p>
          </div>
        </div>
        <div class="scroll-bottom"></div>
      </div>
    </div>

    <!-- 审核卡片列表 -->
    <div v-else class="review-list">
      <div
        v-for="item in pendingItems"
        :key="item.id"
        class="review-card"
      >
        <!-- 状态徽章 -->
        <div class="status-badge" :class="item.status">
          {{ statusLabel(item.status) }}
        </div>

        <div class="card-body">
          <!-- 左侧：宠物图片 -->
          <div class="card-image">
            <img v-if="canDisplayImage(item) && !imageFailed[item.id]" class="review-portrait" :src="item.image"
              :alt="item.name + '的提交立绘'" @load="imageReady[item.id] = true" @error="imageReady[item.id] = false; imageFailed[item.id] = true" />
            <div v-else class="image-placeholder">
              <span class="placeholder-glyph" aria-hidden="true">{{ getTrigramGlyph(item.trigram) }}</span>
              <span>立绘不可核对，暂不能通过</span>
            </div>
          </div>

          <!-- 右侧：信息 -->
          <div class="card-info">
            <div class="info-header">
              <span class="student-name">{{ item.student_name || '未知学生' }}</span>
              <span class="submit-time">{{ formatTime(item.created_at) }}</span>
            </div>
            <div class="pet-name-row">
              <span class="pet-name">{{ item.name }}</span>
              <span class="trigram-tag">
                {{ getTrigramGlyph(item.trigram) }} {{ getTrigramName(item.trigram) }}
              </span>
            </div>

            <!-- 技能列表 -->
            <div v-if="item.skills && item.skills.length" class="skills-section">
              <span class="skills-label">技能：</span>
              <span
                v-for="(skill, idx) in item.skills"
                :key="idx"
                class="skill-chip"
              >{{ skill.name }}</span>
            </div>

            <!-- 战力点数 -->
            <div class="power-row">
              <span class="power-label">消耗点数</span>
              <span class="power-value">{{ item.power_points ?? '待核对' }} / {{ CUSTOM_BUDGET }}</span>
            </div>
          </div>
        </div>

        <!-- 审核操作区 -->
        <p v-if="item.status === 'pending' && !skillBudgetVerified(item)" class="review-budget-warning" role="status">
          技能明细或消耗未核对，或已超出上限；暂不能通过。
        </p>
        <fieldset v-if="item.status === 'pending'" class="review-checks">
          <legend>内容合规检查（全部核对后才能通过）</legend>
          <label v-for="(check, index) in safetyChecks" :key="check">
            <input v-model="checks[item.id][index]" type="checkbox" :disabled="processing[item.id] || !imageReady[item.id]" />
            {{ check }}
          </label>
        </fieldset>
        <div v-if="item.status === 'pending'" class="card-actions">
          <div class="note-input-wrap">
            <input
              v-model="notes[item.id]"
              class="note-input"
              aria-label="审核备注"
              placeholder="驳回必须填写理由"
            />
          </div>
          <div class="action-btns">
            <button
              class="btn btn-approve"
              :disabled="processing[item.id] || !canApprove(item)"
              @click="handleReview(item, true)"
            >
              {{ processing[item.id] ? '…' : '✓ 通过' }}
            </button>
            <button
              class="btn btn-reject"
              :disabled="processing[item.id] || !notes[item.id]?.trim()"
              @click="handleReview(item, false)"
            >
              {{ processing[item.id] ? '…' : '✕ 驳回' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { v3Admin } from '@/api/v3'
import { getTrigram } from '@/config/gameConfig'
import { CUSTOM_BUDGET, CUSTOM_SKILL_COUNT, SKILL_EFFECTS } from '@/config/contentConfig'

// ========== 类型 ==========
interface PendingPet {
  id: string
  student_name?: string
  name: string
  trigram?: string
  image?: string
  skills: Array<{ name: string; cost: number | null }>
  power_points: number | null
  status: 'pending' | 'approved' | 'rejected'
  created_at?: string
  review_note?: string
}

// ========== 状态 ==========
const loading = ref(false)
const error = ref('')
const pendingItems = ref<PendingPet[]>([])
const notes = reactive<Record<string, string>>({})
const processing = reactive<Record<string, boolean>>({})
const checks = reactive<Record<string, boolean[]>>({})
const imageReady = reactive<Record<string, boolean>>({})
const imageFailed = reactive<Record<string, boolean>>({})
const safetyChecks = ['不含色情或性暗示', '不含血腥或暴力', '不含惊悚或恐怖画面', '不含个人隐私']
const canDisplayImage = (item: PendingPet) => Boolean(item.image?.startsWith('/pet-garden/'))
const effectCatalog = new Map(SKILL_EFFECTS.map(effect => [effect.code, effect]))
function readReviewSkills(value: unknown): PendingPet['skills'] {
  if (!Array.isArray(value)) return []
  return value.map(row => {
    const code = row && typeof row.effect_code === 'string' ? row.effect_code : ''
    const effect = effectCatalog.get(code)
    return effect && Number.isSafeInteger(effect.cost) && effect.cost >= 0
      ? { name: effect.name, cost: effect.cost } : { name: '未知技能', cost: null }
  })
}
function skillBudgetVerified(item: PendingPet): boolean {
  if (item.power_points === null || item.power_points > CUSTOM_BUDGET ||
      !item.skills.length || item.skills.length > CUSTOM_SKILL_COUNT || item.skills.some(skill => skill.cost === null)) return false
  return item.skills.reduce((sum, skill) => sum + (skill.cost ?? 0), 0) === item.power_points
}
const canApprove = (item: PendingPet) => skillBudgetVerified(item) && canDisplayImage(item) && imageReady[item.id] === true &&
  checks[item.id]?.length === safetyChecks.length && checks[item.id].every(Boolean)

// ========== 辅助函数 ==========
function statusLabel(status: string): string {
  switch (status) {
    case 'pending': return '待审核'
    case 'approved': return '已通过'
    case 'rejected': return '已驳回'
    default: return status
  }
}

function getTrigramName(code?: string): string {
  if (!code) return '—'
  const first = code.split(',')[0]
  return getTrigram(first)?.name || first
}

function getTrigramGlyph(code?: string): string {
  if (!code) return '·'
  if (code === 'all') return '☯'
  return code
    .split(',')
    .map(c => getTrigram(c)?.symbol || '·')
    .join('')
}

function formatTime(dateStr?: string): string {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    const month = d.getMonth() + 1
    const day = d.getDate()
    const h = String(d.getHours()).padStart(2, '0')
    const m = String(d.getMinutes()).padStart(2, '0')
    return `${month}/${day} ${h}:${m}`
  } catch {
    return ''
  }
}

// ========== 数据加载 ==========
async function loadData() {
  loading.value = true
  error.value = ''
  try {
    const data = await v3Admin.getPendingCustomPets()
    const items = data?.pets
    if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || !item.id || item.status !== 'pending')) {
      throw new Error('审核队列未确认')
    }
    pendingItems.value = items.map((p: any) => {
      checks[p.id] = safetyChecks.map(() => false)
      imageReady[p.id] = false
      imageFailed[p.id] = false
      return ({
      id: p.id,
      student_name: p.student_name || p.studentName || p.user_name || '',
      name: p.name || '未命名',
      trigram: p.trigram || p.element || '',
      image: p.image || p.image_url || '',
      skills: readReviewSkills(p.skills),
      power_points: Number.isSafeInteger(p.power_points_used) && p.power_points_used >= 0 ? p.power_points_used : null,
      status: p.status || 'pending',
      created_at: p.created_at || p.createdAt || '',
      review_note: p.review_note || '',
      })
    })
  } catch (e: any) {
    error.value = e.message || '加载审核队列失败'
  } finally {
    loading.value = false
  }
}

// ========== 审核操作 ==========
async function handleReview(item: PendingPet, approved: boolean) {
  const note = notes[item.id]?.trim() || ''
  if (item.status !== 'pending' || processing[item.id] || (approved ? !canApprove(item) : !note)) return
  processing[item.id] = true
  try {
    const status = approved ? 'approved' : 'rejected'
    const receipt = await v3Admin.reviewCustomPet(item.id, approved, note || undefined)
    if (receipt?.success !== true || receipt.status !== status) throw new Error('审核回执未确认，重新读取后再操作')
    item.status = status
    item.review_note = note
  } catch (e: any) {
    error.value = e.message || '审核操作失败'
  } finally {
    processing[item.id] = false
  }
}

// ========== 生命周期 ==========
onMounted(() => {
  loadData()
})
</script>

<style scoped>
.admin-review {
  position: relative;
  min-height: 100vh;
  padding: 24px 20px;
  font-family: 'Songti SC', 'STSong', 'Noto Serif SC', Georgia, serif;
  color: #1C1C24;
  background: var(--paper);
}

/* 水墨山水背景 */
.bg-scene {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}
.mountain {
  position: absolute;
  bottom: 0; left: 0; right: 0;
  height: 40%;
  background: linear-gradient(to top, rgba(28,28,36,0.06), transparent);
  clip-path: polygon(0% 100%, 10% 60%, 25% 80%, 40% 40%, 55% 70%, 70% 30%, 85% 65%, 100% 45%, 100% 100%);
}
.cloud {
  position: absolute;
  width: 200px; height: 60px;
  background: radial-gradient(ellipse, rgba(28,28,36,0.04) 0%, transparent 70%);
  border-radius: 50%;
  animation: drift 30s linear infinite;
}
.cloud-1 { top: 15%; left: -200px; }
.cloud-2 { top: 30%; left: -200px; animation-delay: 15s; width: 300px; }
@keyframes drift {
  from { transform: translateX(0); }
  to { transform: translateX(calc(100vw + 400px)); }
}

/* 页面标题 */
.page-header {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 20px;
}
.page-title {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 26px;
  font-weight: bold;
  letter-spacing: 0.08em;
  color: #1C1C24;
}
.page-subtitle {
  font-size: 14px;
  color: #8A8577;
}

/* 状态提示 */
.state-box {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 60px 20px;
  color: #8A8577;
  font-size: 15px;
}
.state-box.error { color: #C0392B; }
.ink-spinner {
  width: 32px; height: 32px;
  border: 3px solid var(--surface);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.retry-btn {
  padding: 6px 20px;
  border: 1px solid #C0392B;
  border-radius: 4px;
  background: transparent;
  color: #C0392B;
  cursor: pointer;
  font-size: 13px;
}

/* 空态 */
.empty-state {
  position: relative;
  z-index: 1;
  display: flex;
  justify-content: center;
  padding: 40px 20px;
}
.empty-scroll {
  width: 100%;
  max-width: 400px;
}
.empty-scroll .scroll-top,
.empty-scroll .scroll-bottom {
  height: 14px;
  background: linear-gradient(to bottom, var(--ink-2), var(--accent), var(--ink-2));
  border-radius: 7px;
  box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
.empty-scroll .scroll-body {
  background: var(--surface);
  border-left: 3px solid var(--accent);
  border-right: 3px solid var(--accent);
  padding: 40px 24px;
}
.empty-content {
  text-align: center;
}
.empty-icon {
  font-size: 48px;
  display: block;
  margin-bottom: 12px;
  opacity: 0.5;
}
.empty-text {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 18px;
  font-weight: bold;
  color: #4A4A5A;
  margin: 0 0 6px;
}
.empty-hint {
  font-size: 13px;
  color: #8A8577;
  margin: 0;
}

/* ========== 审核卡片列表 ========== */
.review-list {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.review-card {
  background: var(--surface);
  border: 2px solid var(--accent);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0,0,0,0.08);
  position: relative;
}

/* 状态徽章 */
.status-badge {
  position: absolute;
  top: 12px; right: 12px;
  padding: 3px 12px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: bold;
  letter-spacing: 0.04em;
  z-index: 2;
}
.status-badge.pending {
  background: rgba(201,162,39,0.2);
  color: var(--accent);
  border: 1px solid rgba(201,162,39,0.4);
}
.status-badge.approved {
  background: rgba(127,168,138,0.2);
  color: #5A8A64;
  border: 1px solid rgba(127,168,138,0.4);
}
.status-badge.rejected {
  background: rgba(192,57,43,0.15);
  color: #C0392B;
  border: 1px solid rgba(192,57,43,0.3);
}

/* 卡片主体 */
.card-body {
  display: flex;
  gap: 16px;
  padding: 16px;
}

/* 图片占位 */
.card-image {
  width: 80px; height: 80px;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid rgba(201,162,39,0.3);
}
.image-placeholder {
  width: 100%; height: 100%;
  background: linear-gradient(135deg, rgba(138,133,119,0.12), rgba(138,133,119,0.05));
  display: flex;
  align-items: center;
  justify-content: center;
}
.placeholder-glyph {
  font-size: 32px;
  opacity: 0.5;
}

/* 信息区 */
.card-info {
  flex: 1;
  min-width: 0;
}
.info-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}
.student-name {
  font-size: 13px;
  color: #8A8577;
}
.submit-time {
  font-size: 12px;
  color: #8A8577;
  font-family: Georgia, serif;
}
.pet-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.pet-name {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 18px;
  font-weight: bold;
  letter-spacing: 0.04em;
}
.trigram-tag {
  padding: 2px 8px;
  border-radius: 3px;
  color: #fff;
  font-size: 11px;
  font-weight: bold;
}

/* 技能 */
.skills-section {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.skills-label {
  font-size: 12px;
  color: #4A4A5A;
}
.skill-chip {
  padding: 2px 8px;
  border-radius: 3px;
  background: rgba(28,28,36,0.06);
  font-size: 11px;
  color: #4A4A5A;
  border: 1px solid rgba(28,28,36,0.1);
}

/* 战力点数 */
.power-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.power-label {
  font-size: 12px;
  color: #8A8577;
}
.power-value {
  font-family: Georgia, serif;
  font-size: 16px;
  font-weight: bold;
  color: var(--accent);
}

/* ========== 审核操作区 ========== */
.card-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-top: 1px solid rgba(201,162,39,0.2);
  background: rgba(242,232,213,0.5);
}
.note-input-wrap { flex: 1; }
.note-input {
  width: 100%;
  padding: 6px 12px;
  border: 1px solid rgba(201,162,39,0.3);
  border-radius: 6px;
  background: var(--paper);
  font-family: 'Songti SC', serif;
  font-size: 13px;
  color: #1C1C24;
  outline: none;
  transition: border-color 0.15s;
}
.note-input:focus {
  border-color: var(--accent);
}
.note-input::placeholder {
  color: #8A8577;
}
.action-btns {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.btn {
  padding: 6px 18px;
  border-radius: 6px;
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 14px;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.15s;
  border: 2px solid transparent;
  letter-spacing: 0.04em;
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn-approve {
  background: #7FA88A;
  border-color: #7FA88A;
  color: #fff;
}
.btn-approve:hover:not(:disabled) {
  background: #6d9677;
}
.btn-reject {
  background: transparent;
  border-color: #C0392B;
  color: #C0392B;
}
.btn-reject:hover:not(:disabled) {
  background: rgba(192,57,43,0.08);
}

@media (max-width: 640px) {
  .card-body { flex-direction: column; }
  .card-image { width: 100%; height: 100px; }
  .card-actions { flex-direction: column; }
  .action-btns { width: 100%; justify-content: flex-end; }
}

.admin-review{min-width:0;background:transparent;color:var(--ink);padding:clamp(12px,3vw,32px)}
.bg-scene{display:none}
.page-header{text-align:left;margin:0 0 18px;padding-bottom:16px;border-bottom:1px solid var(--line)}
.page-title{margin:0;color:var(--ink);font:clamp(26px,3.2vw,39px)/1.35 var(--font-title);letter-spacing:.08em;text-shadow:none}
.page-sub,.page-subtitle{color:var(--ink-3);font-size:.86rem}
:is(button,select,input,textarea):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.loading-icon,.ink-spinner{animation:none}}
.review-card,.empty-scroll .scroll-body,.state-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
.empty-scroll .scroll-top,.empty-scroll .scroll-bottom{display:none}
.review-card{overflow:hidden}.card-body,.card-info,.note-input-wrap{min-width:0}.card-image,.image-placeholder{background:var(--paper);border-color:var(--line)}
.pet-name,.placeholder-glyph{color:var(--ink);font-family:var(--font-title)}
.student-name,.submit-time,.skills-label,.power-label,.empty-hint{color:var(--ink-2);overflow-wrap:anywhere}
.skill-chip,.trigram-tag{color:var(--accent);background:var(--accent-soft);border-color:var(--line);white-space:normal;overflow-wrap:anywhere}
.status-badge.pending{background:var(--paper-light);color:var(--seal);border:1px solid var(--line)}
.status-badge.approved{background:var(--accent-soft);color:var(--accent);border:1px solid var(--accent)}
.status-badge.rejected,.state-box.error{color:var(--bad)}
.card-actions{border-color:var(--line);background:var(--paper)}.note-input{color:var(--ink);background:var(--surface);border-color:var(--line)}
.btn,.retry-btn{font:inherit;min-height:44px;border-radius:var(--r-sm);box-shadow:none}
.btn-approve,.btn-approve:hover:not(:disabled){background:var(--accent);color:var(--paper-light);border-color:var(--accent)}
.btn-reject,.btn-reject:hover:not(:disabled){background:var(--surface);color:var(--bad);border-color:var(--seal)}
@media(max-width:640px){.note-input-wrap{width:100%}.action-btns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.action-btns .btn{padding-inline:6px}}
.review-portrait{display:block;width:100%;height:auto;max-height:240px;object-fit:contain}
.review-checks{display:grid;gap:8px;min-width:0;margin:10px 0;padding:8px;border:1px solid var(--line)}
.review-checks label{display:flex;gap:8px;align-items:center;overflow-wrap:anywhere}
.review-checks input{accent-color:var(--accent)}
</style>
