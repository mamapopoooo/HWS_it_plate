<script setup lang="ts">
/**
 * 灵宠图鉴 · 五阶分卷（P2）
 *
 * 分卷数量由配置决定（TIERS.map），加第六阶不需要改本文件 —— 这是 00-总纲 §10 的验收点。
 * 数据：宠物库 PETS（含名称/注音/风格/卦属/出处）；持有情况走 api/adapter（仅使用当前账号真实持有数据）。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import PetCard from '@/components/pet/PetCard.vue'
import { PETS, TIERS, getTier, styleName } from '@/config/gameConfig'
import type { PetTemplate } from '@/config/gameConfig'
import { fetchConfirmedOwned } from '@/api/adapter'
import type { OwnedMap } from '@/api/types'

const router = useRouter()

/** 读取未完成时不代入演示持有状态。 */
const owned = ref<OwnedMap>({})
const ownership = ref<'loading' | 'ready' | 'error'>('loading')

async function loadOwnership() {
  ownership.value = 'loading'
  try {
    owned.value = await fetchConfirmedOwned()
    ownership.value = 'ready'
  } catch {
    ownership.value = 'error'
  }
}

const activeTier = ref(1)

/** 筛选：风格 + 只看已获得 */
const styleFilter = ref<'all' | 'meng' | 'jun' | 'ya' | 'qi'>('all')
const onlyOwned = ref(false)

const STYLE_FILTERS: Array<{ key: typeof styleFilter.value; name: string }> = [
  { key: 'all', name: '全部风格' },
  { key: 'meng', name: '萌系' },
  { key: 'jun', name: '俊逸' },
  { key: 'ya', name: '雅致' },
  { key: 'qi', name: '奇诡' },
]

/** These are per-entry UI preferences, not account data. Fresh entries start blank. */
const initial = window.history.state?.mojingCollection
if (typeof initial?.tier === 'number' && TIERS.some(tier => tier.tier === initial.tier)) {
  activeTier.value = initial.tier
}
const initialStyle = STYLE_FILTERS.find(item => item.key === initial?.style)
if (initialStyle) styleFilter.value = initialStyle.key
onlyOwned.value = initial?.owned === true

function saveView() {
  window.history.replaceState({
    ...window.history.state,
    mojingCollection: {
      tier: activeTier.value,
      style: styleFilter.value,
      owned: onlyOwned.value,
      y: window.scrollY,
    },
  }, '')
}
watch([activeTier, styleFilter, onlyOwned], saveView, { flush: 'sync' })

let inView = true
onMounted(async () => {
  await loadOwnership()
  await nextTick()
  if (!inView) return
  if (typeof initial?.y === 'number' && Number.isFinite(initial.y) && initial.y > 0) {
    window.scrollTo({ top: Math.min(initial.y, document.documentElement.scrollHeight), behavior: 'instant' })
  }
  window.addEventListener('scroll', saveView, { passive: true })
})
onBeforeUnmount(() => {
  inView = false
  window.removeEventListener('scroll', saveView)
})

const tierList = computed(() => TIERS)

const list = computed<PetTemplate[]>(() =>
  PETS.filter((p) => p.tier === activeTier.value)
    .filter((p) => styleFilter.value === 'all' || p.style === styleFilter.value)
    .filter((p) => !onlyOwned.value || Boolean(owned.value[p.id]))
    .sort((a, b) => a.sortOrder - b.sortOrder),
)

function ownedLevel(id: string): number | undefined {
  return owned.value[id]
}

function tierOwned(tier: number): number {
  return PETS.filter((p) => p.tier === tier && owned.value[p.id]).length
}

function tierTotal(tier: number): number {
  return PETS.filter((p) => p.tier === tier).length
}

const totalOwned = computed(() => PETS.filter((pet) => Boolean(owned.value[pet.id])).length)
const totalAll = computed(() => PETS.length)
const percent = computed(() => Math.round((totalOwned.value / totalAll.value) * 100))

const currentTier = computed(() => getTier(activeTier.value))

/** 风格分布：让"图鉴里萌俊雅奇都有"变成可见的事实 */
const styleSummary = computed(() => {
  const map: Record<string, number> = {}
  for (const p of list.value) map[p.style] = (map[p.style] ?? 0) + 1
  return Object.entries(map).map(([code, n]) => ({ code, name: styleName(code), count: n }))
})

function back() {
  void router.push('/lobby')
}

function goCreate() {
  void router.push('/custom')
}

function onSelect(pet: PetTemplate) {
  saveView()
  void router.push({ name: 'pet-detail', params: { id: pet.id }, state: { fromMojingCollection: true } })
}
</script>

<template>
  <div class="col gw-paper">
    <header class="col__head">
      <button class="col__back" @click="back">← 大厅</button>
      <div class="col__title">
        <h1>灵宠图鉴</h1>
        <p role="status">
          <template v-if="ownership === 'ready'">共 {{ totalAll }} 只 · 已收集 <b class="num">{{ totalOwned }}</b> 只（{{ percent }}%）</template>
          <template v-else>{{ ownership === 'loading' ? '正在读取持有状态…' : '暂时无法读取持有状态。' }}</template>
        </p>
        <button v-if="ownership === 'error'" class="col__retry" type="button" @click="loadOwnership">重新读取</button>
      </div>
      <div v-if="ownership === 'ready'" class="col__bar">
        <i :style="{ width: percent + '%' }" />
      </div>
    </header>

    <!-- 五阶分卷：由配置生成，不写死卷数 -->
    <nav class="col__tabs" aria-label="图鉴分卷">
      <button
        v-for="(tier, index) in tierList"
        :key="tier.tier"
        class="col__tab"
        type="button"
        :aria-pressed="tier.tier === activeTier"
        :class="{ 'is-on': tier.tier === activeTier }"
        @click="activeTier = tier.tier"
      >
        <span class="col__tab-name">卷{{ ['一', '二', '三', '四', '五', '六'][index] ?? index + 1 }} · {{ tier.name }}</span>
        <span v-if="ownership === 'ready' || tier.tier === 5" class="col__tab-sub num">
          {{ tier.tier === 5 ? '本命' : `${tierOwned(tier.tier)}/${tierTotal(tier.tier)}` }}
        </span>
      </button>
    </nav>

    <main class="col__body">
      <!-- 一至四阶：常规宫格 -->
      <div v-if="activeTier !== 5 && ownership === 'ready'" class="col__filters" role="group" aria-label="图鉴筛选">
        <button
          v-for="f in STYLE_FILTERS"
          :key="f.key"
          class="col__filter"
          type="button"
          :aria-pressed="styleFilter === f.key"
          :class="{ 'is-on': styleFilter === f.key }"
          @click="styleFilter = f.key"
        >
          {{ f.name }}
        </button>
        <label class="col__owned">
          <input v-model="onlyOwned" type="checkbox" :disabled="ownership !== 'ready'" />
          只看已获得
        </label>
        <span class="col__count num">{{ list.length }} 只</span>
      </div>

      <p v-if="activeTier !== 5 && ownership !== 'ready'" class="col__empty">
        <template v-if="ownership === 'error'">无法确认收集记录时，不会把灵宠标成「未获得」。</template>
        <template v-else>读取完成后会显示本卷灵宠和收集记录。</template>
      </p>
      <div v-else-if="activeTier !== 5 && list.length" class="col__grid">
        <PetCard
          v-for="pet in list"
          :key="pet.id"
          :pet="pet"
          :owned="Boolean(ownedLevel(pet.id))"
          :level="ownedLevel(pet.id) ?? 1"
          @select="onSelect"
        />
      </div>

      <p v-else-if="activeTier !== 5" class="col__empty" role="status">
        {{ onlyOwned ? '这个筛选范围内没有已获得的灵宠。' : '本卷没有符合这个风格的灵宠。' }}
      </p>

      <!-- 五阶：本命位（学生自造） -->
      <div v-else class="col__custom">
        <div class="col__custom-glyph">☯</div>
        <h2>本命位 · 造物预览</h2>
        <p>可以查看当前可查记录；造物投稿暂未开放。</p>
        <button class="gw-seal gw-seal--primary" @click="goCreate">
          预览造物界面
        </button>
      </div>

      <footer class="col__foot">
        <span>{{ currentTier?.subtitle }}</span>
        <span v-if="activeTier !== 5 && ownership === 'ready' && list.length" class="col__styles">
          本卷风格：
          <em v-for="s in styleSummary" :key="s.code" :data-style="s.code">{{ s.name }} {{ s.count }}</em>
        </span>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.col {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}

/* ---------- 头部 ---------- */
.col__head {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(28, 28, 36, 0.18);
  box-shadow: 0 2px 10px rgba(28, 28, 36, 0.07);
}
.col__back {
  padding: 8px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  letter-spacing: 0.08em;
  color: var(--ink);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  cursor: pointer;
}
.col__retry {
  margin-top: 8px;
  padding: 6px 12px;
  min-height: 40px;
  border: 1px solid var(--stone-green);
  border-radius: var(--r-sm);
  color: var(--ink);
  background: var(--paper-light);
  cursor: pointer;
}
.col button:focus-visible {
  outline: 2px solid var(--stone-green);
  outline-offset: -2px;
}
.col__empty {
  padding: 16px;
  border-radius: var(--r-sm);
  color: var(--ink-2);
  border: 1px dashed var(--stone-green);
}
.col__back:hover {
  box-shadow: var(--sh-lift);
}
.col__title h1 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 22px;
  letter-spacing: 0.14em;
}
.col__title p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--ink-2);
}
.col__title b {
  color: var(--cinnabar);
}
.col__bar {
  width: 180px;
  height: 8px;
  border-radius: 999px;
  background: rgba(28, 28, 36, 0.12);
  overflow: hidden;
}
.col__bar > i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--stone-green), var(--jade));
  transition: width var(--d-slow) var(--e-out);
}

/* ---------- 分卷 ---------- */
.col__tabs {
  display: flex;
  gap: 8px;
  padding: 12px 20px 0;
  overflow-x: auto;
}
.col__tab {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 16px;
  white-space: nowrap;
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.2);
  border-bottom: 0;
  border-radius: var(--r-sm) var(--r-sm) 0 0;
  cursor: pointer;
  transition: transform var(--d-quick) var(--e-out);
}
.col__tab:hover {
  transform: translateY(-2px);
}
.col__tab-name {
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 0.08em;
  color: var(--ink-2);
}
.col__tab-sub {
  font-size: 11px;
  color: var(--ink-3);
}
.col__tab.is-on {
  background: linear-gradient(180deg, #fbfbfb, var(--paper-light));
  border-color: var(--cinnabar);
  box-shadow: inset 0 3px 0 var(--cinnabar);
}
.col__tab.is-on .col__tab-name {
  color: var(--ink);
}

/* ---------- 筛选条 ---------- */
.col__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
}
.col__filter {
  padding: 4px 12px;
  font-family: var(--font-title);
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--ink-2);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.18);
  border-radius: 999px;
  cursor: pointer;
}
.col__filter.is-on {
  color: #f7f7f7;
  background: linear-gradient(180deg, #2b2b2b, var(--cinnabar-d));
  border-color: var(--cinnabar-d);
}
.col__owned {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: 4px;
  font-size: 12px;
  color: var(--ink-2);
  cursor: pointer;
}
.col__owned input {
  accent-color: var(--cinnabar);
}
.col__count {
  margin-left: auto;
  font-size: 11px;
  color: var(--ink-3);
}

/* ---------- 宫格 ---------- */
.col__body {
  box-sizing: border-box;
  flex: 1;
  padding: 16px 20px 24px;
  background: linear-gradient(180deg, rgba(255, 253, 246, 0.5), transparent);
  border-top: 1px solid rgba(28, 28, 36, 0.14);
}
.col__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 12px;
}

/* ---------- 本命位 ---------- */
.col__custom {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 40px 16px;
  text-align: center;
}
.col__custom-glyph {
  font-size: 88px;
  line-height: 1;
  color: rgba(28, 28, 36, 0.16);
  animation: gw-float 4.2s ease-in-out infinite;
}
.col__custom-glyph.is-on {
  color: var(--gold);
}
.col__custom h2 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 20px;
  letter-spacing: 0.14em;
}
.col__custom p {
  margin: 0 0 6px;
  max-width: 460px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-2);
}
.col__custom b {
  color: var(--cinnabar);
}

/* ---------- 页脚 ---------- */
.col__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  font-size: 12px;
  color: var(--ink-2);
  border-top: 1px solid rgba(28, 28, 36, 0.12);
}
.col__styles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
}
.col__styles em {
  font-style: normal;
  padding: 1px 8px;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 11px;
}
.col__styles em[data-style='meng'] {
  color: #7e7e7e;
}
.col__styles em[data-style='jun'] {
  color: var(--stone-blue);
}
.col__styles em[data-style='ya'] {
  color: var(--stone-green);
}
.col__styles em[data-style='qi'] {
  color: var(--trigram-zhen);
}

@media (max-width: 720px) {
  .col__head {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px;
    padding: 10px 12px;
  }
  .col__bar {
    display: none;
  }
  .col__tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding: 8px 12px;
    overflow: visible;
  }
  .col__tab {
    min-height: 44px;
    padding: 5px 7px;
    white-space: normal;
    border-bottom: 1px solid var(--stone-green);
    border-radius: var(--r-sm);
  }
  .col__tab-name {
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .col__filter {
    min-height: 38px;
  }
  .col__title h1 {
    font-size: 18px;
  }
  .col__grid {
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 8px;
  }
  .col__body {
    padding: 12px;
  }
}
</style>
