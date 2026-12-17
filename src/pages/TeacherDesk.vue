<script setup lang="ts">
/**
 * 教师工作台（v3 国风皮肤）
 *
 * 与学生在的游戏大厅不同：教师端要的是「找到人 → 点一下加分」，
 * 所以保留卡片网格与信息密度，只把外壳换成国风（00-总纲 §3.6）。
 *
 * 路由暂挂 /teacher（免登录便于验收），M2 迁到 /admin 并加 role 守卫。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { fetchClassStudents, fetchClasses, fetchEvaluations, importStudents, syncPoints, updateStudent, deleteStudent } from '@/api/adapter'
import { DEMO_CLASSES } from '@/api/demo'
import { withQueueReview } from '@/utils/teacherQueueReview'
import type { ClassRow, EvaluationRow, ImportRow, PointsRecord, TeacherStudent } from '@/api/types'

const router = useRouter()

const classes = ref<ClassRow[]>(DEMO_CLASSES)
const activeClassId = ref(DEMO_CLASSES[0]?.id ?? '')
const students = ref<TeacherStudent[]>([])
const todayDelta = ref(0)
function currentTeacherId(): string {
  try { return JSON.parse(localStorage.getItem('user') || '{}').id || 'anonymous' } catch { return 'anonymous' }
}
const teacherId = currentTeacherId()
const teacherToken = localStorage.getItem('token')
const queueKey = 'mojing-teacher-points-' + teacherId
const rejectionKey = queueKey + '-rejection'
function restoreQueue(): PointsRecord[] {
  try { const rows = JSON.parse(localStorage.getItem(queueKey) || '[]'); return Array.isArray(rows) ? rows : [] } catch { return [] }
}
const pending = ref<PointsRecord[]>(restoreQueue())
const isBoundEvent = (record: PointsRecord) => record.version === 2 && Boolean(record.studentId && record.userId)
const legacyRecords = computed(() => pending.value.filter(record => !isBoundEvent(record)))
const legacyChecked = ref<string>()
const legacyReviewRecord = computed(() => legacyRecords.value.find(row => row.eventId === legacyChecked.value))
const syncing = ref(false)
const flash = ref<string | null>(null)
const signedOut = teacherId === 'anonymous' || teacherId === 'guest'
const demoPreview = import.meta.env.DEV && signedOut && new URLSearchParams(location.search).get('preview') === '1'
const sessionChanged = ref(signedOut)
const rejectedEventId = ref<string>()
let rejectionProof = ''
const rejectedRecord = computed(() => pending.value.find((record) => record.eventId === rejectedEventId.value))

function isOriginalSession() {
  return currentTeacherId() === teacherId && localStorage.getItem('token') === teacherToken
}

function checkTeacherSession() {
  if (!isOriginalSession()) sessionChanged.value = true
  if (!sessionChanged.value) return true
  studentError.value = '登录身份已改变，请重新打开教师页面'
  flash.value = null
  return false
}

function onStorage(event: StorageEvent) {
  if ((event.key === 'user' || event.key === 'token' || event.key === null) && !(demoPreview && isOriginalSession())) checkTeacherSession()
  if (event.key === queueKey && !sessionChanged.value) pending.value = restoreQueue()
}

onMounted(() => window.addEventListener('storage', onStorage))
onUnmounted(() => window.removeEventListener('storage', onStorage))

/** 导入面板 */
const showImport = ref(false)
const importText = ref('')
const importMsg = ref('')
const importing = ref(false)

const className = computed(
  () => classes.value.find((c) => c.id === activeClassId.value)?.name ?? '未选择班级',
)

async function loadClasses() {
  if (demoPreview) return
  classes.value = await fetchClasses()
  if (!activeClassId.value || !classes.value.some((c) => c.id === activeClassId.value)) {
    activeClassId.value = classes.value[0]?.id ?? ''
  }
}

let rosterRequest = 0
const canReadRoster = () => demoPreview ? isOriginalSession() : checkTeacherSession()
async function loadStudents() {
  const classId = activeClassId.value
  const request = ++rosterRequest
  if (!classId || !canReadRoster()) return
  const rows = await fetchClassStudents(classId, { demoOnly: demoPreview })
  if (request === rosterRequest && classId === activeClassId.value && canReadRoster()) students.value = rows
}

onMounted(async () => {
  await loadClasses()
  await loadStudents()
})

watch(activeClassId, () => {
  students.value = []
  void loadStudents()
})

/**
 * 解析粘贴名单：每行「学号 姓名」或只有「姓名」。
 * 用空白或逗号分隔，忽略空行与 # 开头的注释行。
 */
function parseRows(text: string): ImportRow[] {
  const rows: ImportRow[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/[\s,，、\t]+/).filter(Boolean)
    if (parts.length === 0) continue
    // 学号一般是数字；若第一段是纯数字就当学号，否则整行都是姓名
    const [first, rest] = parts
    if (/^\d{4,}$/.test(first)) {
      rows.push({ studentNo: first, name: rest })
    } else {
      rows.push({ name: parts.join(' ') })
    }
  }
  return rows
}

async function doImport() {
  if (importing.value || !checkTeacherSession()) return
  const rows = parseRows(importText.value)
  if (rows.length === 0) {
    importMsg.value = '没解析出学生，请每行一个「学号 姓名」'
    return
  }
  importing.value = true
  importMsg.value = ''
  try {
    const count = await importStudents(activeClassId.value, rows)
    importMsg.value = count > 0 ? `成功导入 ${count} 人` : '本次未新增学生，请核对名单'
    importText.value = ''
    await loadStudents()
  } catch (err) {
    const response = err as { response?: { data?: { error?: string } }; message?: string }
    importMsg.value = response?.response?.data?.error || response?.message || '导入未确认，请先刷新核对名单，不要重复提交'
  } finally {
    importing.value = false
  }
}

const totalPoints = computed(() => students.value.reduce((s, x) => s + x.points, 0))
const avgPoints = computed(() =>
  students.value.length === 0 ? 0 : Math.round(totalPoints.value / students.value.length),
)
const maxPoints = computed(() => (students.value.length ? Math.max(...students.value.map((s) => s.points)) : 0))
const minPoints = computed(() => (students.value.length ? Math.min(...students.value.map((s) => s.points)) : 0))

/* ---------- 积分流水 ---------- */

const showFlow = ref(false)
const flow = ref<EvaluationRow[]>([])
const flowLoading = ref(false)

async function toggleFlow() {
  showFlow.value = !showFlow.value
  if (!showFlow.value) return
  flowLoading.value = true
  flow.value = await fetchEvaluations(activeClassId.value, 12)
  flowLoading.value = false
}

function fmtTime(ts: number): string {
  if (!ts) return '—'
  const d = new Date(ts)
  const today = new Date()
  const sameDay =
    d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate()
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return sameDay ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`
}

/* ---------- 编辑 / 删除学生 ---------- */

const editingId = ref<string | null>(null)
const editName = ref('')
const editNo = ref('')
const confirmDeleteId = ref<string | null>(null)
const studentSaving = ref(false)
const studentError = ref('')

function showStudentError(err: unknown) {
  const response = err as { response?: { data?: { error?: string } }; message?: string }
  studentError.value = response?.response?.data?.error || response?.message || '请求未确认，请刷新核对后再操作'
}

function startEdit(s: TeacherStudent) {
  if (!checkTeacherSession()) return
  studentError.value = ''
  editingId.value = s.id
  editName.value = s.name
  editNo.value = s.studentNo
  confirmDeleteId.value = null
}

function cancelEdit() {
  editingId.value = null
  confirmDeleteId.value = null
}

async function saveEdit(s: TeacherStudent) {
  if (studentSaving.value || !checkTeacherSession()) return
  const name = editName.value.trim()
  if (!name) return
  const studentNo = editNo.value.trim()
  studentSaving.value = true
  studentError.value = ''
  try {
    if (!await updateStudent(s.id, { name, studentNo })) throw new Error('修改未确认')
    s.name = name
    s.studentNo = studentNo
    cancelEdit()
  } catch (err) {
    showStudentError(err)
  } finally {
    studentSaving.value = false
  }
}

async function removeStudent(s: TeacherStudent) {
  if (studentSaving.value || !checkTeacherSession()) return
  // 第一下只做确认，第二下才删，避免误触
  if (confirmDeleteId.value !== s.id) {
    confirmDeleteId.value = s.id
    return
  }
  studentSaving.value = true
  studentError.value = ''
  try {
    if (!await deleteStudent(s.id)) throw new Error('删除未确认')
    students.value = students.value.filter((x) => x.id !== s.id)
    cancelEdit()
  } catch (err) {
    showStudentError(err)
  } finally {
    studentSaving.value = false
  }
}

/** 加减分：本地即时反馈 + 进待同步队列 */
async function addPoints(s: TeacherStudent, delta: number) {
  if (!checkTeacherSession() || !s.studentNo) return
  if (!s.studentId || !s.userId) {
    studentError.value = '名单没有有效学生身份绑定，请刷新核对；演示或回退数据不能记分'
    return
  }
  const eventId = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
  const record: PointsRecord = { version: 2, studentId: s.studentId, userId: s.userId, eventId, studentNo: s.studentNo, amount: delta, reason: delta > 0 ? '课堂表现' : '扣分' }
  try {
    await withQueueReview(teacherId, () => {
      if (!checkTeacherSession()) return
      const next = [...restoreQueue(), record]
      localStorage.setItem(queueKey, JSON.stringify(next))
      pending.value = next
      flash.value = `${s.name} ${delta > 0 ? '+' : ''}${delta} 待提交`
    })
  } catch (err) {
    showStudentError(err)
  }
}

async function removeRejectedRecord(eventId: string) {
  if (syncing.value || !checkTeacherSession() || rejectedEventId.value !== eventId) return
  try {
    const removed = await withQueueReview(teacherId, () => {
      if (!checkTeacherSession() || !rejectionProof || localStorage.getItem(rejectionKey) !== rejectionProof) return false
      const remaining = restoreQueue().filter((record) => record.eventId !== eventId)
      localStorage.removeItem(rejectionKey)
      localStorage.setItem(queueKey, JSON.stringify(remaining))
      pending.value = remaining
      return true
    })
    rejectedEventId.value = undefined
    if (!removed && checkTeacherSession()) studentError.value = '提交状态已变化，请先核对待同步记录'
  } catch {
    studentError.value = '暂时无法移除待提交记录，请稍后重试'
  }
}

async function flush() {
  if (syncing.value || !checkTeacherSession()) return
  const eligibleIds = new Set(restoreQueue().filter(isBoundEvent).slice(0, 200).map((record) => record.eventId))
  if (!eligibleIds.size) return
  syncing.value = true
  studentError.value = ''
  rejectedEventId.value = undefined
  rejectionProof = ''
  try {
    const shouldRefresh = await withQueueReview(teacherId, async () => {
      if (!checkTeacherSession()) return false
      const batch = restoreQueue().filter((record) => eligibleIds.has(record.eventId))
      // 等锁期间另一页可能已处理这批记录，余额仍需与服务端核对。
      if (!batch.length) return true
      localStorage.removeItem(rejectionKey)
      try {
        if (!await syncPoints(batch, { expectedTeacherId: teacherId })) throw new Error('积分回执不完整，队列保留供核对')
      } catch (err) {
        if (!checkTeacherSession()) return false
        const response = (err as { response?: { status?: number; data?: { success?: boolean; rejectedEventId?: string; code?: string } } })?.response
        const eventId = response?.data?.rejectedEventId
        if (response?.status === 409 && response.data?.success === false && eventId && !['LEGACY_REVIEW_REQUIRED', 'IDENTITY_CHANGED', 'EVENT_CONFLICT'].includes(response.data.code || '') && batch.some((record) => record.eventId === eventId)) {
          rejectionProof = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
          localStorage.setItem(rejectionKey, rejectionProof)
          rejectedEventId.value = eventId
        }
        throw err
      }
      const ids = new Set(batch.map(r => r.eventId))
      const remaining = restoreQueue().filter(r => !ids.has(r.eventId))
      localStorage.setItem(queueKey, JSON.stringify(remaining))
      pending.value = remaining
      return true
    })
    if (shouldRefresh && checkTeacherSession()) await loadStudents()
  } catch (err) {
    if (checkTeacherSession()) showStudentError(err)
  } finally {
    syncing.value = false
  }
}

function goReview() {
  void router.push('/review')
}

async function checkLegacyQueue() {
  if (syncing.value || !checkTeacherSession()) return
  syncing.value = true
  studentError.value = ''
  legacyChecked.value = undefined
  try {
    await withQueueReview(teacherId, async () => {
      const record = restoreQueue().find(row => !isBoundEvent(row))
      if (!record || !checkTeacherSession()) return
      try {
        if (!await syncPoints([record], { duplicateOnly: true, expectedTeacherId: teacherId })) throw new Error('旧事件尚未取得明确的已入账回执，保留待核对')
        if (!checkTeacherSession()) return
        const remaining = restoreQueue().filter(row => row.eventId !== record.eventId)
        localStorage.setItem(queueKey, JSON.stringify(remaining))
        pending.value = remaining
      } catch (err) {
        if (!checkTeacherSession()) return
        const response = (err as { response?: { status?: number; data?: { code?: string } } })?.response
        if (response?.status === 409 && response.data?.code === 'LEGACY_REVIEW_REQUIRED') legacyChecked.value = record.eventId
        throw err
      }
    })
    if (checkTeacherSession()) await loadStudents()
  } catch (err) { showStudentError(err) } finally { syncing.value = false }
}

async function archiveLegacyRecord() {
  if (syncing.value || !checkTeacherSession() || !legacyChecked.value) return
  const eventId = legacyChecked.value
  try {
    await withQueueReview(teacherId, () => {
      if (!checkTeacherSession()) return
      const records = restoreQueue()
      const record = records.find(row => row.eventId === eventId && !isBoundEvent(row))
      if (!record) return
      const archiveKey = queueKey + '-reviewed-legacy'
      const archive = JSON.parse(localStorage.getItem(archiveKey) || '[]')
      if (!Array.isArray(archive)) throw new Error('旧事件核对档案格式异常，记录未移除')
      if (!archive.some((row: { record?: PointsRecord }) => row.record?.eventId === eventId)) {
        archive.push({ record, status: 'manually-reviewed', reviewedAt: Date.now() })
        localStorage.setItem(archiveKey, JSON.stringify(archive))
      }
      const remaining = records.filter(row => row.eventId !== eventId)
      localStorage.setItem(queueKey, JSON.stringify(remaining))
      pending.value = remaining
      legacyChecked.value = undefined
    })
  } catch (err) { showStudentError(err) }
}

function back() {
  void router.push('/lobby')
}
</script>

<template>
  <div class="td gw-paper">
    <p v-if="studentError" role="alert">{{ studentError }}</p>
    <header class="td__head">
      <button class="td__back" @click="back">← 学生端</button>
      <div class="td__title">
        <h1>{{ className }}</h1>
        <p>教师工作台 · 加减分先存待提交，提交确认后刷新余额</p>
      </div>
      <div class="td__stats">
        <span class="td__stat">人数 <b class="num">{{ students.length }}</b></span>
        <span class="td__stat">人均 <b class="num">{{ avgPoints }}</b></span>
        <span class="td__stat">最高 <b class="num">{{ maxPoints }}</b></span>
        <span class="td__stat">最低 <b class="num">{{ minPoints }}</b></span>
        <span class="td__stat td__stat--hot">今日 <b class="num">{{ todayDelta > 0 ? '+' : '' }}{{ todayDelta }}</b></span>
        <button v-if="!sessionChanged" class="gw-seal td__flush" :disabled="syncing || pending.length === 0" @click="flush">
          待同步 <span class="num">{{ pending.length }}</span>
        </button>
        <button class="gw-seal" @click="toggleFlow">{{ showFlow ? '收起流水' : '积分流水' }}</button>
        <button v-if="!sessionChanged" class="gw-seal" @click="showImport = true">导入学生</button>
        <!-- 名单管理复用现有 /admin/students 页，不新建第二份名单页（Codex 2026-11-13 指示） -->
        <button class="gw-seal" @click="router.push('/admin/students')">名单管理</button>
        <button class="gw-seal" @click="goReview">造物审核</button>
        <button class="gw-seal" @click="router.push('/teacher/content')">内容台账</button>
      </div>
    </header>

    <!-- 班级切换 -->
    <section v-if="!sessionChanged && legacyRecords.length" class="flow gw-scroll" aria-label="旧积分队列核对">
      <div class="gw-scroll-head">旧积分记录待核对（{{ legacyRecords.length }}）</div>
      <p>旧记录不进入正常提交，不自动改学号或绑定新生。每次核对一条；只有服务端确认已入账才自动移出。</p>
      <button :disabled="syncing" @click="checkLegacyQueue">核对下一条旧记录</button>
      <template v-if="legacyChecked">
        <p v-if="legacyReviewRecord">事件 {{ legacyReviewRecord.eventId }} · 学号 {{ legacyReviewRecord.studentNo }} · {{ legacyReviewRecord.amount }} 分 · {{ legacyReviewRecord.reason }}</p>
        <p>此旧事件没有入账记录。请先人工核对；需要补记时，核对后对当前选定学生独立记分，系统不会自动补记。</p>
        <button :disabled="syncing" @click="archiveLegacyRecord">已人工核对，保留原记录并归档</button>
      </template>
    </section>
    <section v-if="!sessionChanged && rejectedRecord" class="flow gw-scroll" aria-label="被拒绝的积分批次">
      <div class="gw-scroll-head">被拒绝的积分批次</div>
      <p class="flow__empty">按学号和分值核对后移除有误的记录，再提交其余记录。移除只影响本机待同步队列。</p>
      <div class="flow__row">
        <span>{{ rejectedRecord.studentNo }} · {{ rejectedRecord.amount > 0 ? '+' : '' }}{{ rejectedRecord.amount }} 分</span>
        <button class="stu__btn" :disabled="syncing" @click="removeRejectedRecord(rejectedRecord.eventId)">移除待提交记录</button>
      </div>
    </section>

    <nav class="td__classes" aria-label="班级切换">
      <span class="td__classes-label">班级</span>
      <button
        v-for="c in classes"
        :key="c.id"
        class="td__class"
        :class="{ 'is-on': c.id === activeClassId }"
        :aria-pressed="c.id === activeClassId"
        @click="activeClassId = c.id"
      >
        {{ c.name }}
        <span class="num">{{ c.id === activeClassId ? students.length : '' }}</span>
      </button>
    </nav>

    <!-- 导入面板 -->
    <section v-if="showImport && !sessionChanged" class="import gw-scroll">
      <div class="gw-scroll-head">
        <span>批量导入学生 · {{ className }}</span>
        <em class="import__hint">每行一个「学号 姓名」，也可只写姓名</em>
      </div>
      <textarea
        v-model="importText"
        rows="6"
        placeholder="20260101 李四&#10;20260102 王小二&#10;张三"
      />
      <div class="import__ops">
        <button class="gw-seal gw-seal--primary" :disabled="importing" @click="doImport">
          {{ importing ? '导入中…' : '确认导入' }}
        </button>
        <button class="gw-seal" @click="showImport = false; importMsg = ''">取消</button>
        <span v-if="importMsg" class="import__msg">{{ importMsg }}</span>
      </div>
    </section>

    <!-- 积分流水 -->
    <section v-if="showFlow" class="flow gw-scroll">
      <div class="gw-scroll-head">
        <span>最近积分流水 · {{ className }}</span>
        <em class="flow__hint">{{ flowLoading ? '加载中…' : `共 ${flow.length} 条` }}</em>
      </div>
      <p v-if="flow.length === 0" class="flow__empty">这个班还没有加分记录。</p>
      <div v-for="r in flow" :key="r.id" class="flow__row">
        <span class="flow__time num">{{ fmtTime(r.timestamp) }}</span>
        <span class="flow__name">{{ r.studentName }}</span>
        <span class="flow__reason">{{ r.reason }}</span>
        <span class="flow__points num" :class="r.points >= 0 ? 'is-plus' : 'is-minus'">
          {{ r.points > 0 ? '+' : '' }}{{ r.points }}
        </span>
      </div>
    </section>

    <main class="td__grid">
      <article v-for="s in students" :key="s.id" class="stu">
        <div class="stu__top">
          <span class="stu__seal">{{ s.name.slice(-1) }}</span>
          <button class="stu__who" :disabled="sessionChanged" title="点击编辑学生" @click="startEdit(s)">
            <span class="stu__name">{{ s.name }}</span>
            <span class="stu__no num">{{ s.studentNo || '—' }}</span>
          </button>
          <span class="stu__points num">{{ s.points }}</span>
        </div>

        <!-- 编辑态：改名 / 改学号 / 删除 -->
        <div v-if="editingId === s.id && !sessionChanged" class="stu__edit">
          <input v-model="editName" class="stu__input" placeholder="姓名" />
          <input v-model="editNo" class="stu__input num" placeholder="学号" />
          <div class="stu__edit-ops">
            <button class="stu__btn" @click="saveEdit(s)">保存</button>
            <button class="stu__btn" @click="cancelEdit">取消</button>
            <button class="stu__btn stu__btn--danger" @click="removeStudent(s)">
              {{ confirmDeleteId === s.id ? '确认删除？' : '删除' }}
            </button>
          </div>
        </div>

        <template v-else>
          <div class="stu__pet">
            <span class="stu__pet-name">{{ s.petName }}</span>
            <span class="stu__pet-lv num">Lv.{{ s.petLevel }}</span>
          </div>

          <div v-if="!sessionChanged" class="stu__ops">
            <button class="stu__btn stu__btn--minus" @click="addPoints(s, -1)">−1</button>
            <button class="stu__btn" @click="addPoints(s, 1)">+1</button>
            <button class="stu__btn" @click="addPoints(s, 3)">+3</button>
            <button class="stu__btn stu__btn--plus" @click="addPoints(s, 5)">+5</button>
          </div>
        </template>
      </article>
    </main>

    <transition name="fade">
      <div v-if="flash" class="td__flash">{{ flash }}</div>
    </transition>
  </div>
</template>

<style scoped>
.td {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  padding-bottom: 30px;
}

.td__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 12px 20px;
  border-bottom: 1px solid rgba(28, 28, 36, 0.18);
  box-shadow: 0 2px 10px rgba(28, 28, 36, 0.07);
}
.td__back {
  padding: 7px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  color: var(--ink);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  cursor: pointer;
}
.td__title h1 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 20px;
  letter-spacing: 0.12em;
}
.td__title p {
  margin: 1px 0 0;
  font-size: 11px;
  color: var(--ink-2);
}
.td__stats {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.td__stat {
  padding: 5px 12px;
  font-size: 12px;
  color: var(--ink-2);
  background: rgba(255, 253, 246, 0.75);
  border: 1px solid rgba(28, 28, 36, 0.18);
  border-radius: var(--r-sm);
  white-space: nowrap;
}
.td__stat--hot {
  color: var(--cinnabar);
  border-color: rgba(96, 96, 96, 0.35);
  background: rgba(96, 96, 96, 0.08);
}
.td__flush {
  min-height: 32px;
  padding: 4px 12px;
  font-size: 12px;
}

/* 班级切换 */
.td__classes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 10px 20px 0;
}
.td__classes-label {
  font-family: var(--font-title);
  font-size: 12px;
  color: var(--ink-3);
  letter-spacing: 0.1em;
}
.td__class {
  padding: 5px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  color: var(--ink-2);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.18);
  border-radius: 999px;
  cursor: pointer;
}
.td__class.is-on {
  color: #f7f7f7;
  background: linear-gradient(180deg, #2b2b2b, var(--cinnabar-d));
  border-color: var(--cinnabar-d);
}
.td__class .num {
  margin-left: 4px;
  font-size: 11px;
  opacity: 0.8;
}

/* 导入面板 */
.import {
  margin: 12px 20px 0;
  padding: 12px 14px;
}
.import__hint {
  font-style: normal;
  font-family: var(--font-body);
  font-size: 11px;
  color: var(--ink-3);
}
.import textarea {
  width: 100%;
  padding: 10px 12px;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink);
  background: rgba(255, 253, 246, 0.9);
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  resize: vertical;
}
.import__ops {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.import__msg {
  font-size: 12px;
  color: var(--cinnabar);
}

.stu__who {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
  text-align: left;
}
.stu__who:hover .stu__name {
  color: var(--cinnabar);
}

/* 编辑态 */
.stu__edit {
  display: grid;
  gap: 4px;
}
.stu__input {
  padding: 5px 8px;
  font-family: var(--font-body);
  font-size: 13px;
  color: var(--ink);
  background: rgba(255, 253, 246, 0.92);
  border: 1px solid rgba(28, 28, 36, 0.24);
  border-radius: var(--r-sm);
}
.stu__edit-ops {
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  gap: 4px;
}
.stu__btn--danger {
  color: var(--cinnabar);
  border-color: rgba(96, 96, 96, 0.45);
}

/* 积分流水面板 */
.flow {
  margin: 12px 20px 0;
  padding: 12px 14px;
}
.flow__hint {
  font-style: normal;
  font-family: var(--font-body);
  font-size: 11px;
  color: var(--ink-3);
}
.flow__row {
  display: grid;
  grid-template-columns: 62px 76px 1fr 44px;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
  font-size: 12px;
  color: var(--ink-2);
  border-bottom: 1px dashed rgba(28, 28, 36, 0.1);
}
.flow__time {
  font-size: 11px;
  color: var(--ink-3);
}
.flow__name {
  font-family: var(--font-title);
  color: var(--ink);
}
.flow__reason {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.flow__points {
  text-align: right;
  font-weight: 700;
}
.flow__points.is-plus {
  color: var(--stone-green);
}
.flow__points.is-minus {
  color: var(--cinnabar);
}
.flow__empty {
  margin: 0;
  padding: 10px 0;
  font-size: 12px;
  color: var(--ink-3);
}

/* 卡片网格：保留教师端的信息密度 */
.td__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(188px, 1fr));
  gap: 10px;
  padding: 14px 20px 0;
}

.stu {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.18);
  border-radius: var(--r-md);
  box-shadow: var(--sh-inset), var(--sh-paper);
  transition: transform var(--d-quick) var(--e-out);
}
.stu:hover {
  transform: translateY(-2px);
  box-shadow: var(--sh-lift);
}

.stu__top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.stu__seal {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  font-family: var(--font-title);
  font-size: 14px;
  color: #f7f7f7;
  background: linear-gradient(160deg, #2b2b2b, var(--cinnabar-d));
  border-radius: 4px;
  transform: rotate(-3deg);
}
.stu__who {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.stu__name {
  font-family: var(--font-title);
  font-size: 15px;
  color: var(--ink);
}
.stu__no {
  font-size: 10px;
  color: var(--ink-3);
}
.stu__points {
  margin-left: auto;
  font-size: 17px;
  font-weight: 700;
  color: var(--cinnabar);
}

.stu__pet {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  color: var(--ink-2);
}
.stu__pet-lv {
  color: var(--ink-3);
}

.stu__ops {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.stu__btn {
  padding: 6px 0;
  font-family: var(--font-num);
  font-size: 13px;
  color: var(--ink);
  background: rgba(255, 253, 246, 0.85);
  border: 1px solid rgba(28, 28, 36, 0.2);
  border-radius: var(--r-sm);
  cursor: pointer;
  transition: transform var(--d-instant) var(--e-out), background var(--d-quick);
}
.stu__btn:active {
  transform: scale(0.95);
}
.stu__btn--plus {
  color: #f7f7f7;
  background: linear-gradient(180deg, #2b2b2b, var(--cinnabar-d));
  border-color: var(--cinnabar-d);
}
.stu__btn--minus {
  color: var(--stone-blue);
  border-color: rgba(83, 83, 83, 0.35);
}

/* 飘字反馈 */
.td__flash {
  position: fixed;
  left: 50%;
  top: 18%;
  transform: translateX(-50%);
  padding: 8px 20px;
  font-family: var(--font-title);
  font-size: 18px;
  color: #f7f7f7;
  background: rgba(71, 71, 71, 0.92);
  border-radius: 999px;
  box-shadow: 0 8px 20px rgba(71, 71, 71, 0.35);
  pointer-events: none;
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--d-quick) var(--e-out);
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 720px) {
  .td__head {
    padding: 10px 12px;
    gap: 8px;
  }
  .td__stats {
    margin-left: 0;
    width: 100%;
    flex-wrap: wrap;
  }
  .td__grid {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    padding: 12px;
  }
}
/* Paper hierarchy and compact, touch-friendly classroom controls. */
.td__head { margin: 16px clamp(12px,3vw,32px) 0; padding: clamp(14px,2.5vw,25px); border: 1px solid var(--line); border-top: 2px solid var(--cinnabar); border-radius: var(--r-md); background: var(--surface); box-shadow: var(--sh-paper); }
.td__title { min-width: 0; overflow-wrap: anywhere; }
.td__title h1 { font-size: clamp(24px,3.5vw,34px); line-height: 1.3; }
.td__title p { margin-top: 5px; font-size: 13px; }
.td__stats { flex-wrap: wrap; flex: 1 0 100%; margin-left: 0; padding-top: 12px; border-top: 1px solid var(--line); }
.td__stat { border-color: var(--line); min-width: 0; max-width: 100%; white-space: normal; }
.td__class,.td__head button { min-height: 40px; }
.td__classes { padding: 14px clamp(12px,3vw,32px) 0; }
.td__class.is-on { background: var(--cinnabar-d); }
.td__grid { padding-inline: clamp(12px,3vw,32px); }
.stu { min-width: 0; border-color: var(--line); background: var(--surface); box-shadow: var(--sh-paper); }
.stu__name,.flow__reason,.flow__name { overflow-wrap: anywhere; }
.stu__btn { min-width: 0; min-height: 40px; }
.import textarea { box-sizing: border-box; }
.import__ops { flex-wrap: wrap; }
.td button:focus-visible,.td textarea:focus-visible,.td input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 420px) {
 .td__head { gap: 10px; }
 .td__stats { gap: 6px; }
 .td__class,.td__head button,.stu__btn { min-height: 44px; }
 .td__grid { grid-template-columns: minmax(0,1fr); }
}
</style>
