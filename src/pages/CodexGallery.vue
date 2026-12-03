<script setup lang="ts">
/**
 * 全灵宠图鉴（全部物种 · 全部形态 · 不受拥有状态限制）
 *
 * 用途：美术验收与学生浏览。图鉴主页只对"已获得"展示立绘，这里是完整陈列：
 * - 每个物种一张卡，卡内可切换形态（初相/化相/法相/真形/…）
 * - 所有图片走 formImage 正式路径，缺图退回卦象占位，不出破图
 * - 支持按品阶、风格筛选，按名称/注音搜索
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { PETS, TIERS, formImage, formName, getTier, styleName, tierName, trigramLabel, trigramGlyphs } from '@/config/gameConfig'
import type { PetTemplate } from '@/config/gameConfig'

const router = useRouter()

const STYLES = [
  { key: '', name: '全部风格' },
  { key: 'moe', name: '萌系' },
  { key: 'jun', name: '俊逸' },
  { key: 'ya', name: '雅致' },
  { key: 'qi', name: '奇诡' },
]

const tierFilter = ref<number | null>(null)
const styleFilter = ref('')
const keyword = ref('')

/** 每张卡当前展示的形态；默认首形态 */
const formByPet = ref<Record<string, number>>({})

function currentForm(pet: PetTemplate): number {
  return formByPet.value[pet.id] ?? 1
}

function setForm(pet: PetTemplate, form: number) {
  formByPet.value = { ...formByPet.value, [pet.id]: form }
}

function formCountOf(pet: PetTemplate): number {
  return getTier(pet.tier)?.formCount ?? 2
}

/** 剪影模式：所有立绘变纯黑，用来比较"形态结构差异"，也是学生逐阶解锁时的预览 */
const silhouette = ref(false)
/** 一览模式：一张卡里平铺该物种的全部形态，横向对比进阶感 */
const showAllForms = ref(false)

const list = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return PETS.filter((p) => {
    if (tierFilter.value !== null && p.tier !== tierFilter.value) return false
    if (styleFilter.value && p.style !== styleFilter.value) return false
    if (!kw) return true
    return (
      p.name.toLowerCase().includes(kw) ||
      p.pinyin.toLowerCase().includes(kw) ||
      p.id.toLowerCase().includes(kw)
    )
  }).sort((a, b) => (a.tier === b.tier ? a.id.localeCompare(b.id) : a.tier - b.tier))
})

const tierCounts = computed(() => {
  const map: Record<number, number> = {}
  for (const p of PETS) map[p.tier] = (map[p.tier] ?? 0) + 1
  return map
})

function back() {
  void router.push('/collection')
}

function openDetail(pet: PetTemplate) {
  void router.push(`/pet/${pet.id}`)
}
</script>

<template>
  <div class="codex gw-paper">
    <header class="codex__head">
      <button class="codex__back" @click="back">← 图鉴</button>
      <div class="codex__title">
        <h1>全灵宠图鉴</h1>
        <p>共 {{ PETS.length }} 只 · 每只可逐形态查看（不受是否拥有限制）</p>
      </div>
      <div class="codex__search">
        <input v-model="keyword" type="search" placeholder="搜名称 / 注音" />
      </div>
    </header>

    <nav class="codex__filters">
      <button
        class="codex__chip"
        :class="{ 'is-on': tierFilter === null }"
        @click="tierFilter = null"
      >
        全部 {{ PETS.length }}
      </button>
      <button
        v-for="t in TIERS"
        :key="t.tier"
        class="codex__chip"
        :class="{ 'is-on': tierFilter === t.tier }"
        @click="tierFilter = t.tier"
      >
        {{ t.name }} {{ tierCounts[t.tier] ?? 0 }}
      </button>
      <span class="codex__divider" />
      <button
        v-for="s in STYLES"
        :key="s.key"
        class="codex__chip codex__chip--soft"
        :class="{ 'is-on': styleFilter === s.key }"
        @click="styleFilter = s.key"
      >
        {{ s.name }}
      </button>
      <span class="codex__divider" />
      <button
        class="codex__chip codex__chip--view"
        :class="{ 'is-on': silhouette }"
        @click="silhouette = !silhouette"
      >
        剪影模式
      </button>
      <button
        class="codex__chip codex__chip--view"
        :class="{ 'is-on': showAllForms }"
        @click="showAllForms = !showAllForms"
      >
        全形态一览
      </button>
    </nav>

    <p v-if="list.length === 0" class="codex__empty">没有匹配的灵宠，换个关键词试试。</p>

    <main class="codex__grid" :class="{ 'is-silhouette': silhouette, 'is-all-forms': showAllForms }">
      <article v-for="pet in list" :key="pet.id" class="card" :class="`card--tier-${pet.tier}`">
        <div class="card__head">
          <span class="card__tier">{{ tierName(pet.tier) }}</span>
          <span class="card__style">{{ styleName(pet.style) }}</span>
          <button class="card__more" @click="openDetail(pet)">详情 →</button>
        </div>

        <div class="card__art">
          <img :src="formImage(pet, currentForm(pet))" :alt="pet.name" loading="lazy" />
          <span class="card__glyph">{{ trigramGlyphs(pet.trigram) }}</span>
        </div>

        <!-- 全形态一览：同一物种所有阶段平铺，直接看进阶差异 -->
        <div v-if="showAllForms" class="card__strip">
          <figure
            v-for="n in formCountOf(pet)"
            :key="n"
            class="card__cell"
            :class="{ 'is-on': currentForm(pet) === n }"
            @click="setForm(pet, n)"
          >
            <img :src="formImage(pet, n)" :alt="`${pet.name} ${formName(n)}`" loading="lazy" />
            <figcaption>{{ formName(n) }}</figcaption>
          </figure>
        </div>

        <div class="card__name-row">
          <b class="card__name">{{ pet.name }}</b>
          <span class="card__pinyin">{{ pet.pinyin }}</span>
        </div>
        <p class="card__trigram">{{ trigramLabel(pet.trigram) }}</p>

        <div class="card__forms">
          <button
            v-for="n in formCountOf(pet)"
            :key="n"
            class="card__form"
            :class="{ 'is-on': currentForm(pet) === n }"
            @click="setForm(pet, n)"
          >
            {{ formName(n) }}
          </button>
        </div>
      </article>
    </main>
  </div>
</template>

<style scoped>
.codex {
  min-height: 100dvh;
  padding-bottom: 40px;
}
.codex__head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 20px;
  border-bottom: 1px solid rgba(28, 28, 36, 0.18);
}
.codex__back {
  padding: 7px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  color: var(--ink);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  cursor: pointer;
}
.codex__title h1 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 20px;
  letter-spacing: 0.12em;
}
.codex__title p {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--ink-2);
}
.codex__search {
  margin-left: auto;
}
.codex__search input {
  width: 200px;
  padding: 6px 10px;
  font-size: 12px;
  border: 1px solid rgba(28, 28, 36, 0.25);
  border-radius: var(--r-sm);
  background: var(--paper-light);
}

.codex__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 20px 0;
}
.codex__chip {
  padding: 5px 12px;
  font-size: 12px;
  color: var(--ink-2);
  background: var(--paper-light);
  border: 1px solid rgba(28, 28, 36, 0.2);
  border-radius: 999px;
  cursor: pointer;
}
.codex__chip.is-on {
  color: #f7f7f7;
  background: var(--ink);
  border-color: var(--ink);
}
.codex__chip--soft.is-on {
  background: var(--ink-2);
  border-color: var(--ink-2);
}
.codex__divider {
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: rgba(28, 28, 36, 0.2);
}
.codex__empty {
  padding: 40px 20px;
  text-align: center;
  color: var(--ink-3);
}

.codex__grid {
  display: grid;
  gap: 14px;
  padding: 16px 20px 0;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
}
.card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-md);
  box-shadow: var(--sh-paper);
}
.card__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: var(--ink-3);
}
.card__tier {
  padding: 1px 7px;
  color: #f7f7f7;
  background: #2b2b2b;
  border-radius: 999px;
}
.card__more {
  margin-left: auto;
  padding: 0 2px;
  font-size: 10px;
  color: var(--ink-2);
  background: none;
  border: 0;
  border-bottom: 1px dotted var(--ink-3);
  cursor: pointer;
  white-space: nowrap;
}
.card__art {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1 / 1;
  border-radius: var(--r-sm);
  background: radial-gradient(circle at 50% 60%, rgba(255, 255, 255, 0.9), rgba(230, 230, 230, 0.35));
  overflow: hidden;
}
.card__art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.card__glyph {
  position: absolute;
  font-family: var(--font-title);
  font-size: 26px;
  color: var(--ink-3);
  opacity: 0.25;
  pointer-events: none;
}
.card__name-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.card__name {
  font-family: var(--font-title);
  font-size: 16px;
  white-space: nowrap;
}
.card__pinyin {
  font-size: 11px;
  color: var(--ink-3);
}
.card__trigram {
  margin: 0;
  font-size: 11px;
  color: var(--ink-2);
}
/* 剪影模式：只看轮廓，用来看"形态是否真的进阶" */
.is-silhouette .card__art img,
.is-silhouette .card__strip img {
  filter: brightness(0) saturate(100%) opacity(0.86);
}
.is-silhouette .card__art {
  background: #f7f7f7;
}

/* 全形态一览：一张卡平铺所有阶段 */
.card__strip {
  display: flex;
  gap: 6px;
  padding: 6px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px dashed rgba(28, 28, 36, 0.18);
  border-radius: var(--r-sm);
}
.card__cell {
  margin: 0;
  flex: 1 1 0;
  min-width: 0;
  display: grid;
  place-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 4px;
  cursor: pointer;
}
.card__cell img {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: contain;
}
.card__cell figcaption {
  font-size: 9px;
  color: var(--ink-3);
}
.card__cell.is-on {
  background: rgba(28, 28, 36, 0.1);
  outline: 1px solid rgba(28, 28, 36, 0.35);
}
.is-all-forms .card {
  grid-column: span 2;
}
@media (max-width: 640px) {
  .is-all-forms .card {
    grid-column: span 1;
  }
}
.is-all-forms .card__art {
  display: none;
}
.codex__chip--view {
  font-weight: 600;
}
.codex__chip--view.is-on {
  background: var(--ink);
  color: #f7f7f7;
  border-color: var(--ink);
}

.card__forms {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: auto;
}
.card__form {
  padding: 2px 8px;
  font-size: 11px;
  color: var(--ink-2);
  background: rgba(255, 255, 255, 0.6);
  border: 1px solid rgba(28, 28, 36, 0.18);
  border-radius: 999px;
  cursor: pointer;
}
.card__form.is-on {
  color: #f7f7f7;
  background: var(--ink);
  border-color: var(--ink);
}

@media (max-width: 640px) {
  .codex__head {
    flex-wrap: wrap;
  }
  .codex__search input {
    width: 100%;
  }
  .codex__grid {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  }
}
</style>
