<script setup lang="ts">
/**
 * 学生端主界面 · 太极盘大厅（M1 视觉切片）
 *
 * 当前数据为种子/占位：M2 接 /api/v2/trainer/me 与 /api/v2/pets/my 后，
 * 只需替换 buildDemoState 部分，模板与组件不动（00-总纲 P1）。
 */
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { fetchCharacter, fetchProfile, fetchTitleStatus, type TitleStatus } from '@/api/adapter'
import { DEMO_PROFILE } from '@/api/demo'
import type { CharacterState, Profile } from '@/api/types'
import { SKINS } from '@/config/contentConfig'
import { v3Events, v3Pets } from '@/api/v3'
import type { V3PlayerPet } from '@/stores/game'
import LobbySettings from '@/components/layout/LobbySettings.vue'
import GameHud from '@/components/layout/GameHud.vue'
import GameDock, { type DockItem } from '@/components/layout/GameDock.vue'
import TaijiAltar from '@/components/pet/TaijiAltar.vue'
import NamePlate from '@/components/pet/NamePlate.vue'
import {
  TIERS,
  calcPower,
  formImage,
  formName,
  getPet,
  getTier,
  styleName,
  tierName,
  trigramGlyphs,
  trigramLabel,
} from '@/config/gameConfig'

const router = useRouter()
const settingsOpen = ref(false)
const QAPlaza = import.meta.env.DEV && import.meta.env.VITE_MOJING_LOCAL_PLAZA === '1'
  ? defineAsyncComponent(() => import('@/pages/LocalPlazaQA.vue')) : null


/**
 * 背景模式（可用 URL 参数对比效果）：
 *   ?bg=breath  静态图 + 镜头呼吸
 *   ?bg=video   循环视频（默认）
 *   ?bg=still   纯静态
 * 背景切换条常显，可用键盘操作。
 */
const bgMode = ref<'breath' | 'still' | 'video'>('video')
const backgroundVideo = ref<HTMLVideoElement | null>(null)
const backgroundNeedsPlay = ref(false)
async function playBackgroundVideo() {
  const video = backgroundVideo.value
  if (!video || bgMode.value !== 'video') return
  video.muted = true
  try { await video.play(); if (backgroundVideo.value === video) backgroundNeedsPlay.value = false }
  catch { if (backgroundVideo.value === video) backgroundNeedsPlay.value = true }
}
const baseUrl = import.meta.env.BASE_URL
/**
 * 背景素材版本号：换视频/海报时 +1。
 *
 * 原因：vite 对静态资源发的是 Cache-Control: immutable（一年），
 * 同名替换文件后浏览器仍用旧缓存，会让人以为"改了没生效"。
 */
const BG_VERSION = '3'
const videoUrl = `${baseUrl}backgrounds/lobby.mp4?v=${BG_VERSION}`
const posterUrl = `${baseUrl}backgrounds/lobby.jpg?v=${BG_VERSION}`

/** 玩家档案：由 adapter 填充（真接口优先，未就绪回落占位） */
const profile = ref<Profile>(DEMO_PROFILE)
const titleStatus = ref<TitleStatus | null>(null)
const titleName = computed(() => titleStatus.value?.titles.find((title) =>
  title.name === titleStatus.value?.current && title.unlocked)?.name ?? '')
const character = ref<CharacterState | null>(null)
const portraitFailed = ref(false)
const portraitSrc = computed(() => {
  const skinId = character.value?.skinId ?? `skin_base_${profile.value.gender === 'male' ? 'm' : 'f'}`
  return SKINS.find((skin) => skin.id === skinId)?.image ?? ''
})

/** 进行中的活动（右侧榜文面板） */
const activeEventList = ref<Array<{ id: string; name: string; description?: unknown }>>([])
const activeEventState = ref<'loading' | 'ready' | 'error'>('loading')

const eventRequestPending = ref(false)

async function loadActiveEventNotices() {
  if (eventRequestPending.value) return
  eventRequestPending.value = true
  try {
    const { events }: { events: Array<{ id: string; name: string; description?: unknown }> } = await v3Events.getActive()
    if (!Array.isArray(events)) throw new Error('Invalid active events')
    activeEventList.value = events.filter(event => typeof event?.id === 'string' && typeof event.name === 'string')
    activeEventState.value = 'ready'
  } catch {
    activeEventState.value = 'error'
  } finally {
    eventRequestPending.value = false
  }
}

onMounted(async () => {
  const q = new URLSearchParams(window.location.search)
  const bg = q.get('bg')
  if (bg === 'video' || bg === 'still' || bg === 'breath') bgMode.value = bg
  void fetchTitleStatus().then((status) => { titleStatus.value = status }).catch(() => {
    titleStatus.value = null
  })

  void loadActiveEventNotices()
  void loadLobbyPets()
  const [nextProfile, nextCharacter] = await Promise.all([fetchProfile(), fetchCharacter()])
  profile.value = nextProfile
  character.value = nextCharacter
  portraitFailed.value = false
})

// 大厅品阶槽只展示已确认的本人灵宠。
interface PetView {
  id: string
  name: string
  pinyin: string
  style: string
  tier: number
  trigram: string
  level: number
  awaken: number
  image: string
}

/** 宠物库 + 玩家实例合并；库中缺 id 时自动跳过，不产生半成品数据 */
// Only request released assets for the owned pet and exact form. Missing art uses the altar glyph.
const releasedLobbyArt = new Set([
  'baihu/form1.png','baihu/form4.png','luwu/form1.webp','qinglong/form1.png',
  'xuanwu/form1.png','yangyu/form1.png','yingzhao/form1.webp','yinyu/form1.png',
  'zheng/form1.webp','zhuque/form1.png',
])
function ownedPortrait(pet: NonNullable<ReturnType<typeof getPet>>, form: number): string {
  const src = formImage(pet, form)
  const base = '/pet-garden/pets/'
  const relative = src.startsWith(base) ? src.slice(base.length) : ''
  const exact = pet.id.replace(/^pet_/, '') + '/form' + form + '.'
  return relative.startsWith(exact) && releasedLobbyArt.has(relative) ? src : ''
}

const ownedByTier = computed<Record<number, PetView>>(() => {
  const map: Record<number, PetView> = {}
  for (const slot of ownedPets.value) {
    const tpl = getPet(slot.template_id)
    if (!tpl || map[tpl.tier]) continue
    map[tpl.tier] = {
      id: tpl.id,
      name: tpl.name,
      pinyin: tpl.pinyin,
      style: tpl.style,
      tier: tpl.tier,
      trigram: tpl.trigram,
      level: slot.level,
      awaken: slot.awakening_level || 0,
      // 形态 = 觉醒 + 1，不超过品阶上限；阴鱼首形态不会冒充高阶形态
      image: ownedPortrait(tpl, slot.form || 1),
    }
  }
  return map
})

const ownedPets = ref<V3PlayerPet[]>([])
const petState = ref<'loading' | 'ready' | 'error'>('loading')
const activeTier = ref(1)
let tierSelected = false
const hasPets = computed(() => petState.value === 'ready' && ownedPets.value.length > 0)
const emptyRoster = computed(() => petState.value === 'ready' && ownedPets.value.length === 0)

const petRequestPending = ref(false)

async function loadLobbyPets() {
  if (petRequestPending.value) return
  petRequestPending.value = true
  try {
    const { pets } = await v3Pets.getMyPets()
    if (!Array.isArray(pets) || !pets.every(pet => typeof pet?.template_id === 'string')) throw Error('Unable to confirm inventory')
    ownedPets.value = pets
    petState.value = 'ready'
    const first = ownedPets.value.map(pet => getPet(pet.template_id)).find(Boolean)
    if (first && !tierSelected) activeTier.value = first.tier
  } catch {
    petState.value = 'error'
  } finally {
    petRequestPending.value = false
  }
}

const dockItems = computed<DockItem[]>(() => [
  { key: 'battle', label: hasPets.value ? '演练' : '阵容', glyph: '战', disabled: petState.value !== 'ready' },
  { key: 'collection', label: '图鉴', glyph: '册' },
  { key: 'ranking', label: '封神榜', glyph: '榜' },
  { key: 'shop', label: '集市', glyph: '市' },
  { key: 'quests', label: '课业', glyph: '课' },
  { key: 'achievements', label: '功名册', glyph: '印' },
  { key: 'pets', label: '灵宠', glyph: '宠' },
])

/** 只给已建好的页面跳转，未建的按钮保持禁用（不留死链） */
const DOCK_ROUTES: Record<string, string> = {
  collection: '/collection',
  ranking: '/ranking',
  shop: '/shop',
  quests: '/quests',
  achievements: '/achievements',
  pets: '/student/pets',
}

function onDock(key: string) {
  if (key === 'battle') return goBattle()
  const path = DOCK_ROUTES[key]
  if (path) void router.push(path)
}

const quests = [
  { text: '入馆签到', reward: '+5', done: true },
  { text: '喂食一次', reward: '+20', done: true },
  { text: '览封神榜', reward: '+10', done: true },
  { text: '斗法三场（1/3）', reward: '+30', done: false },
]

/* ---------------- 交互状态 ---------------- */

const happy = ref(false)
let happyTimer: ReturnType<typeof setTimeout> | undefined

const current = computed<PetView | null>(() => ownedByTier.value[activeTier.value] ?? null)
const currentTier = computed(() => getTier(activeTier.value))
const accent = computed(() => currentTier.value?.bezelColor ?? '#a0a0a0')
const aura = computed(() => Math.min(1, 0.2 + activeTier.value * 0.16))
const power = computed(() =>
  current.value ? calcPower(current.value.tier, current.value.level, current.value.awaken) : 0,
)

function selectTier(tier: number) {
  tierSelected = true
  activeTier.value = tier
}

function onTouch() {
  happy.value = false
  void requestAnimationFrame(() => {
    happy.value = true
    if (happyTimer) clearTimeout(happyTimer)
    happyTimer = setTimeout(() => (happy.value = false), 1500)
  })
}

function goBattle() {
  if (petState.value === 'ready') void router.push(hasPets.value ? '/duel' : '/student/battle')
}

function goGacha() {
  void router.push('/gacha')
}

onUnmounted(() => {
  if (happyTimer) clearTimeout(happyTimer)
})
</script>

<template>
  <div class="lobby gw-paper">
    <!-- 背景层：静态图 / 镜头呼吸 / 循环视频，三选一（?bg=breath|still|video） -->
    <div class="lobby__bg" :class="`is-${bgMode}`" aria-hidden="true">
      <video
        v-if="bgMode === 'video'"
        ref="backgroundVideo"
        class="lobby__bg-video"
        @canplay="playBackgroundVideo"
        @playing="backgroundNeedsPlay = false"
        :src="videoUrl"
        :poster="posterUrl"
        autoplay
        muted
        loop
        playsinline
        preload="auto"
      />
    </div>

    <button v-if="backgroundNeedsPlay && bgMode === 'video'" class="lobby__play-background" @click="playBackgroundVideo">播放动态背景</button>

    <!-- 云气层：两团极淡的云以不同速度横移，营造"云在走"的呼吸感（纯 CSS，无额外素材） -->
    <div class="lobby__fx" aria-hidden="true">
      <i class="cloud cloud--a" />
      <i class="cloud cloud--b" />
    </div>

    <GameHud
      :display-name="profile.displayName"
      :grade="profile.grade"
      :class-name="profile.className"
      :realm-key="titleStatus?.realmKey ?? null"
      :lifetime-points="titleStatus?.lifetimePoints ?? null"
      :title-name="titleName"
      :level="profile.trainerLevel"
      :points="profile.points"
      :today-points="profile.todayPoints"
      :duels-today="profile.duelsToday"
      :shards="profile.shards"
      :gender="profile.gender"
      @settings="settingsOpen = true"
      @avatar="() => router.push('/character')"
    />

    <LobbySettings v-if="settingsOpen" @close="settingsOpen = false" />

    <div class="lobby__body">
      <GameDock :items="dockItems" active="battle" @select="onDock" />

      <main class="stage">
        <component :is="QAPlaza" v-if="QAPlaza" />
        <header class="stage__intro">
          <p class="ink-eyebrow">一卷山海 · 一日新境</p>
          <h1>山海有灵，皆可相逢。</h1>
          <p>把日常的点滴成长，写进你的山海。</p>
        </header>
        <!-- 品阶切换（配置驱动，加第六阶会自动出现） -->
        <div class="stage__tabs">
          <button
            v-for="tier in TIERS"
            :key="tier.tier"
            class="stage__tab"
            :class="{ 'is-on': tier.tier === activeTier }"
            @click="selectTier(tier.tier)"
          >
            {{ tier.name }}
          </button>
        </div>

        <!-- 以主角为主体；宠物在右前脚边，共用地面透视，不扭曲平面立绘。 -->
        <div class="stage__scene" :aria-label="current ? '修行者与灵宠并肩站立' : '修行者'">
          <div class="stage__ground" aria-hidden="true" />
          <div class="stage__contact-shadow stage__contact-shadow--character" aria-hidden="true" />
          <div v-if="current" class="stage__contact-shadow stage__contact-shadow--pet" aria-hidden="true" />
          <button class="stage__character" aria-label="查看角色与换装" @click="router.push('/character')">
            <img v-if="portraitSrc && !portraitFailed" :src="portraitSrc" :alt="`${profile.displayName}的角色`" @error="portraitFailed = true" />
            <span v-else class="stage__character-fallback">{{ profile.displayName.slice(-1) || '生' }}</span>
          </button>
          <TaijiAltar
            v-if="current"
            class="stage__pet"
            :image="current.image"
            :alt="`${current.name} · ${formName(current.awaken + 1)}`"
            :tier="current.tier"
            :accent="accent"
            :aura="aura"
            :fallback-glyph="trigramGlyphs(current.trigram)"
            :happy="happy"
          />
        </div>
        <!-- 有宠物 -->
        <template v-if="current">
          <NamePlate
            :name="current.name"
            :pinyin="current.pinyin"
            :tier-name="tierName(current.tier)"
            :trigram-text="`${trigramGlyphs(current.trigram)} ${trigramLabel(current.trigram)}`"
            :form-text="formName(current.awaken + 1)"
            :level="current.level"
            :accent="accent"
          />
          <div class="stage__meta">
            <span class="stage__style" :data-style="current.style">{{ styleName(current.style) }}</span>
            <span class="stage__power num">战力 {{ power }}</span>
            <button class="stage__touch" @click="onTouch">摸头</button>
          </div>
        </template>

        <!-- 无极：尚未造物 -->
        <template v-else>
          <div class="stage__empty" role="status">
            <p v-if="petState === 'loading'" class="stage__empty-title">正在读取我的灵宠…</p>
            <template v-else-if="petState === 'error'">
              <p class="stage__empty-title">暂时无法确认灵宠持有情况。</p>
              <button type="button" class="lobby__retry" :disabled="petRequestPending" @click="loadLobbyPets">
                {{ petRequestPending ? '正在重新读取灵宠…' : '重新读取灵宠' }}
              </button>
            </template>
            <template v-else-if="emptyRoster">
              <p class="stage__empty-title">还没有自己的灵宠</p>
              <p class="stage__empty-desc">可以先看图鉴和阵容准备。正式对战尚未开放，这两处不扣积分。</p>
              <RouterLink to="/collection" class="gw-seal">先看图鉴</RouterLink>
              <RouterLink to="/student/battle" class="gw-seal">查看阵容准备</RouterLink>
            </template>
            <p v-else class="stage__empty-title">这一阶暂无已持有灵宠。</p>
          </div>
        </template>
      </main>

      <!-- 右侧卷轴 -->
      <aside class="side">
        <section class="gw-scroll side__panel">
          <div class="gw-scroll-head">
            <span>每日课业</span>
            <em class="side__reset num">03:21</em>
          </div>
          <div
            v-for="q in quests"
            :key="q.text"
            class="side__quest"
            :class="{ 'is-done': q.done }"
          >
            <i class="side__dot" />
            <span class="side__qtext">{{ q.text }}</span>
            <span class="side__reward num">{{ q.reward }}</span>
          </div>
          <div class="side__bar"><i style="width: 75%" /></div>
        </section>

        <section class="gw-scroll side__panel side__panel--activity">
          <div class="gw-scroll-head">
            <span>节气榜文</span>
            <em>
              <a class="side__more" @click="router.push('/events')">全部 {{ activeEventList.length }} 个 →</a>
            </em>
          </div>
          <p v-if="activeEventState === 'ready' && activeEventList.length === 0" class="side__notice">暂无进行中的活动。</p>
          <p v-if="activeEventState === 'loading'" class="side__notice">正在加载活动…</p>
          <div v-if="activeEventState === 'error'" class="lobby__retry-state">
            <p class="side__notice" role="status">活动暂不可用。</p>
            <button type="button" class="lobby__retry" :disabled="eventRequestPending" @click="loadActiveEventNotices">
              {{ eventRequestPending ? '正在重新加载活动…' : '重新加载活动' }}
            </button>
          </div>
          <p v-for="e in activeEventList.slice(0, 2)" :key="e.id" class="side__notice side__event">
            <b>{{ e.name }}</b>
            <span class="side__edesc">{{ typeof e.description === 'string' ? e.description : '' }}</span>
          </p>
        </section>

        <section class="gw-scroll side__panel side__panel--grow">
          <div class="gw-scroll-head"><span>同道</span><em>在线 6</em></div>
          <div class="side__quest"><i class="side__dot side__dot--green" /><span class="side__qtext">王小二 化相觉醒</span></div>
          <div class="side__quest"><i class="side__dot side__dot--purple" /><span class="side__qtext">张三 求签得八卦</span></div>
          <div class="side__quest"><i class="side__dot side__dot--blue" /><span class="side__qtext">赵六 升筑基五层</span></div>
        </section>
      </aside>
    </div>

    <footer class="cta">
      <button v-if="hasPets" class="gw-seal" type="button" @click="goBattle">斗法演练</button>
      <RouterLink class="gw-seal gw-seal--primary" to="/student/battle">对战状态与阵容</RouterLink>
      <button class="gw-seal" @click="goGacha">求签<span class="gw-seal__hint">查看报价</span></button>
      <button class="gw-seal" @click="() => router.push('/ranking')">封神榜</button>
    </footer>

    <div class="bg-switch" role="group" aria-label="背景效果">
      <button :aria-pressed="bgMode === 'breath'" :class="{ 'is-on': bgMode === 'breath' }" @click="bgMode = 'breath'">镜头呼吸</button>
      <button :aria-pressed="bgMode === 'video'" :class="{ 'is-on': bgMode === 'video' }" @click="bgMode = 'video'">循环视频</button>
      <button :aria-pressed="bgMode === 'still'" :class="{ 'is-on': bgMode === 'still' }" @click="bgMode = 'still'">纯静态</button>
    </div>
  </div>
</template>

<style scoped>
.lobby {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  overflow: hidden;
}

/* ---------- 背景层 ---------- */
.lobby__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  background-image: url('/pet-garden/backgrounds/lobby.jpg');
  background-size: cover;
  background-position: center 46%;
  background-repeat: no-repeat;
  filter: grayscale(1) contrast(1.06) brightness(1.02);
}
/* 遮罩：左侧压亮保功能坞可读，右侧留出山水 */
.lobby__bg::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(
      90deg,
      rgba(244, 244, 244, 0.9) 0%,
      rgba(244, 244, 244, 0.7) 18%,
      rgba(244, 244, 244, 0.34) 38%,
      rgba(244, 244, 244, 0.14) 62%,
      rgba(244, 244, 244, 0.38) 100%
    ),
    linear-gradient(180deg, rgba(244, 244, 244, 0.6) 0%, rgba(244, 244, 244, 0) 26%);
}

/* 镜头呼吸：极缓推近 + 微移，28s 一个来回，肉眼几乎察觉不到跳动 */
.lobby__bg.is-breath {
  animation: lobby-breathe 28s ease-in-out infinite alternate;
  transform-origin: 52% 46%;
  will-change: transform;
}
@keyframes lobby-breathe {
  from {
    transform: scale(1) translate3d(0, 0, 0);
  }
  to {
    transform: scale(1.045) translate3d(-1.1%, -0.7%, 0);
  }
}

.lobby__bg-video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 竖屏：遮罩改成上下渐变 */
@media (max-width: 760px) {
  .lobby__bg {
    background-position: center 40%;
  }
  .lobby__bg::after {
    background-image: linear-gradient(
      180deg,
      rgba(244, 244, 244, 0.9) 0%,
      rgba(244, 244, 244, 0.45) 45%,
      rgba(244, 244, 244, 0.9) 100%
    );
  }
}

/* ---------- 云气层 ---------- */
.lobby__fx {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;
}
.cloud {
  position: absolute;
  border-radius: 50%;
  filter: blur(30px);
  background: radial-gradient(closest-side, rgba(255, 253, 246, 0.92), rgba(255, 253, 246, 0));
  will-change: transform;
}
.cloud--a {
  width: 46%;
  height: 24%;
  left: -12%;
  top: 20%;
  opacity: 0.55;
  animation: cloud-drift-a 110s linear infinite;
}
.cloud--b {
  width: 34%;
  height: 16%;
  right: -10%;
  top: 54%;
  opacity: 0.38;
  animation: cloud-drift-b 150s linear infinite;
}
@keyframes cloud-drift-a {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(34vw, -2vh, 0);
  }
}
@keyframes cloud-drift-b {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(-28vw, 1.5vh, 0);
  }
}

/* 减少动态：关掉云气与呼吸动画（系统级无障碍设置） */
@media (prefers-reduced-motion: reduce) {
  .cloud {
    animation: none;
  }
  .lobby__bg.is-breath {
    animation: none;
  }
}

/* 背景对比切换条 */
.bg-switch {
  position: fixed;
  right: 14px;
  bottom: 14px;
  z-index: 50;
  display: flex;
  gap: 4px;
  padding: 4px;
  background: rgba(255, 253, 246, 0.92);
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: 999px;
  box-shadow: var(--sh-paper);
}
.bg-switch button {
  padding: 5px 12px;
  font-family: var(--font-title);
  font-size: 12px;
  color: var(--ink-2);
  background: transparent;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
}
.bg-switch button.is-on {
  color: #f7f7f7;
  background: linear-gradient(180deg, #2b2b2b, var(--cinnabar-d));
}
.bg-switch button:focus-visible {
  outline: 2px solid var(--cinnabar);
  outline-offset: 2px;
}

.lobby__body {
  position: relative;
  z-index: 2;
  flex: 1;
  display: grid;
  grid-template-columns: var(--dock-w) 1fr var(--side-w);
  min-height: 0;
}

/* ---------- 中央舞台 ---------- */
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 14px 12px 18px;
  min-width: 0;
}

.stage__tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  background: rgba(255, 253, 246, 0.78);
  border: 1px solid rgba(28, 28, 36, 0.18);
  border-radius: 999px;
  box-shadow: var(--sh-inset);
}
.stage__tab {
  padding: 6px 15px;
  font-family: var(--font-title);
  font-size: 13px;
  letter-spacing: 0.1em;
  color: var(--ink-2);
  background: transparent;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  transition: color var(--d-quick), background var(--d-quick), box-shadow var(--d-quick);
}
.stage__tab:hover {
  color: var(--ink);
}
.stage__tab.is-on {
  color: #f7f7f7;
  background: linear-gradient(180deg, #2b2b2b, var(--cinnabar-d));
  box-shadow: 0 2px 6px rgba(71, 71, 71, 0.3);
}

.stage__meta {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.stage__power {
  font-size: 13px;
  color: var(--cinnabar);
  font-weight: 700;
}

/* 风格标签：萌/俊/雅/奇 各一色，让学生一眼分得清路线 */
.stage__style {
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  border-radius: 999px;
  border: 1px solid currentColor;
  color: var(--ink-2);
}
.stage__style[data-style='meng'] {
  color: #7e7e7e;
  background: rgba(125, 125, 125, 0.1);
}
.stage__style[data-style='jun'] {
  color: var(--stone-blue);
  background: rgba(83, 83, 83, 0.1);
}
.stage__style[data-style='ya'] {
  color: var(--stone-green);
  background: rgba(101, 101, 101, 0.1);
}
.stage__style[data-style='qi'] {
  color: var(--trigram-zhen);
  background: rgba(95, 95, 95, 0.1);
}
.stage__touch {
  padding: 5px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  letter-spacing: 0.1em;
  color: var(--ink);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  cursor: pointer;
  transition: transform var(--d-instant) var(--e-out);
}
.stage__touch:active {
  transform: scale(0.96);
}
.stage__tip {
  font-size: 11px;
  color: var(--ink-3);
}

/* 无极空位 */
.stage__empty {
  flex: 1;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  text-align: center;
}
.stage__empty-glyph {
  font-size: 76px;
  line-height: 1;
  color: rgba(28, 28, 36, 0.18);
  animation: gw-float 4.2s ease-in-out infinite;
}
.lobby__retry-state { display: grid; justify-items: start; gap: 6px; }
.lobby__retry {
  min-height: 44px; max-width: 100%; padding: 5px 12px;
  border: 1px solid var(--ink-2); border-radius: 4px;
  color: var(--ink-2); background: transparent; font: inherit; font-size: 13px;
  overflow-wrap: anywhere; cursor: pointer;
}
.lobby__retry:disabled { opacity: .62; cursor: wait; }
.lobby__retry:focus-visible { outline: 2px solid var(--ink-2); outline-offset: 2px; }
.stage__empty-title {
  font-family: var(--font-title);
  font-size: 18px;
  letter-spacing: 0.12em;
  margin: 0;
}
.stage__empty-desc {
  max-width: 300px;
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--ink-2);
}

/* ---------- 右栏 ---------- */
.side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 14px 18px 0;
  min-width: 0;
}
.side__panel {
  padding: 10px 12px;
}
.side__panel--grow {
  flex: 1;
}
.side__reset {
  font-style: normal;
  font-family: var(--font-num);
  font-size: 12px;
  color: var(--cinnabar);
}
.side__quest {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 0;
  font-size: 12px;
  color: var(--ink-2);
}
.side__dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid rgba(28, 28, 36, 0.35);
}
.side__quest.is-done .side__dot {
  background: var(--stone-green);
  border-color: var(--stone-green);
}
.side__dot--green {
  background: var(--stone-green);
}
.side__dot--purple {
  background: var(--trigram-zhen);
}
.side__dot--blue {
  background: var(--stone-blue);
}
.side__qtext {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.side__quest.is-done .side__qtext {
  color: var(--ink-3);
  text-decoration: line-through;
}
.side__reward {
  font-size: 11px;
  font-weight: 700;
  color: var(--cinnabar);
}
.side__bar {
  height: 5px;
  margin-top: 7px;
  border-radius: 999px;
  background: rgba(28, 28, 36, 0.12);
  overflow: hidden;
}
.side__bar > i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--stone-green), var(--jade));
}
.side__notice {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink-2);
}
.side__notice b {
  color: var(--cinnabar);
}
.side__event {
  display: block;
  margin: 0 0 6px;
  line-height: 1.5;
}
.side__dates {
  margin-left: 6px;
  font-size: 10px;
  color: var(--ink-3);
}
.side__edesc {
  display: block;
  font-size: 11px;
  color: var(--ink-2);
}
.side__more {
  font-size: 11px;
  color: var(--stone-blue);
  cursor: pointer;
  border-bottom: 1px dotted rgba(83, 83, 83, 0.5);
}

/* ---------- 底部 ---------- */
.cta {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 12px 18px;
  background: linear-gradient(0deg, rgba(220, 220, 214, 0.94), rgba(244, 244, 244, 0.4));
  border-top: 1px solid rgba(28, 28, 36, 0.16);
}

/* ---------- 窄屏 ---------- */
@media (max-width: 900px) {
  .lobby__body {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr auto auto;
  }
  #app .lobby .side {
    display: block;
    padding: 0 14px 12px;
  }
  .side__panel:not(.side__panel--activity) { display: none; }
  .cta {
    flex-direction: column;
    gap: 8px;
    padding: 10px 14px 14px;
  }
  .cta .gw-seal {
    width: 100%;
  }
  .stage__tip {
    display: none;
  }
}
.lobby__play-background{position:absolute;right:24px;top:110px;z-index:5;padding:8px 14px;border:1px solid var(--line);border-radius:24px;background:var(--paper-light);color:var(--ink);cursor:pointer;}
</style>
