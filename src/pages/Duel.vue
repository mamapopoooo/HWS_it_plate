<script setup lang="ts">
/**
 * 斗法（v3 重做）
 *
 * 外壳：Vue + CSS（国风水墨战场）；战斗逻辑在 utils/duel.ts（纯函数、可单测）。
 * 特效层目前用 CSS 实现，签名已按 docs/战斗引擎选型.md §5 预留，
 * 后续换 PixiJS / Rive 只替换特效层，不动本页流程。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { calcPower, formName, tierName, trigramGlyphs, trigramLabel } from '@/config/gameConfig'
import { fetchOpponent, reportBattle } from '@/api/adapter'
import { DEMO_OPPONENT } from '@/api/demo'
import { createDuelAudio } from '@/utils/duel-audio'
import {
  createFighter,
  endTurn,
  pickEnemySkill,
  resolveSkill,
  type DuelEvent,
  type DuelFighter,
  type Side,
} from '@/utils/duel'

const devTrainingLink = import.meta.env.DEV ? { to: { name: 'three-pet-training-dev' }, label: '三宠引擎演练（仅开发）' } : null
const devPracticeDestination = import.meta.env.DEV ? { name: 'ranked-practice-dev' } : null

const router = useRouter()
const shieldShowcase = import.meta.env.DEV && router.currentRoute.value.query.fx === 'shield'
const showcaseLabel = import.meta.env.DEV ? '护盾视觉演练（不匹配、不记战绩）' : ''
const audio = createDuelAudio()
const soundOn = ref(false)
const switchingSound = ref(false)
onBeforeUnmount(() => { void audio.close() })
async function toggleSound() {
  if (switchingSound.value) return
  if (soundOn.value) {
    audio.mute()
    soundOn.value = false
    return
  }
  switchingSound.value = true
  soundOn.value = await audio.enable()
  switchingSound.value = false
}
const shieldPercent = (fighter: DuelFighter) => Math.min(100, Math.max(0, fighter.shield / fighter.maxHp * 100))


const PLAYER_PET = 'pet_baihu'
const PLAYER_LEVEL = 7
const PLAYER_AWAKEN = 3

const player = ref<DuelFighter>(createFighter(PLAYER_PET, PLAYER_LEVEL, PLAYER_AWAKEN)!)
const enemy = ref<DuelFighter>(createFighter(DEMO_OPPONENT.petId, DEMO_OPPONENT.level, DEMO_OPPONENT.awakenLevel)!)

const turn = ref(1)
const log = ref<DuelEvent[]>([])
const busy = ref(false)
const over = ref(false)
const winner = ref<Side | null>(null)

/** 飘字与受击抖动（表现层） */
interface FloatText {
  id: number
  side: Side
  text: string
  kind: DuelEvent['kind']
}
const floats = ref<FloatText[]>([])
const shaking = ref<Side | null>(null)
let floatSeq = 0

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const playerHpPercent = computed(() => Math.max(0, (player.value.hp / player.value.maxHp) * 100))
const enemyHpPercent = computed(() => Math.max(0, (enemy.value.hp / enemy.value.maxHp) * 100))

function floatOf(e: DuelEvent) {
  const map: Record<DuelEvent['kind'], string> = {
    hit: `-${e.value}`,
    crit: `-${e.value}!`,
    miss: 'MISS',
    heal: `+${e.value}`,
    shield: `护盾 +${e.value}`,
    buff: `攻击 +${e.value}%`,
    ko: '倒下',
  }
  return map[e.kind]
}

/** 表现层：飘字 + 抖动（换引擎时只改这个函数） */
async function playFx(e: DuelEvent, absorbed: boolean, tear: boolean) {
  if (soundOn.value) audio.play(e, tear)
  if ((e.kind === 'hit' || e.kind === 'crit') && e.value === 0) return sleep(340)
  const own = e.kind === 'heal' || e.kind === 'buff' || (e.kind === 'shield' && !absorbed)
  const target: Side = own ? e.side : e.side === 'player' ? 'enemy' : 'player'
  const id = ++floatSeq
  floats.value.push({ id, side: target, text: absorbed ? '护盾吸收 ' + e.value : floatOf(e), kind: e.kind })
  if (e.kind === 'hit' || e.kind === 'crit' || e.kind === 'ko') {
    shaking.value = target
    setTimeout(() => (shaking.value = null), 260)
  }
  setTimeout(() => {
    floats.value = floats.value.filter((f) => f.id !== id)
  }, 900)
  await sleep(340)
}

async function runEvents(events: DuelEvent[], skillCode: string) {
  const tear = skillCode === 'damage_burn'
  for (const [index, e] of events.entries()) {
    log.value.push(e)
    // The engine emits absorbed shield immediately before the matching damage event.
    const next = events[index + 1]?.kind
    await playFx(e, e.kind === 'shield' && (next === 'hit' || next === 'crit'), tear)
  }
}

/** 对手参数：先按占位创建，匹配接口返回后替换 */
const opponentSpec = ref({
  petId: DEMO_OPPONENT.petId,
  level: DEMO_OPPONENT.level,
  awakenLevel: DEMO_OPPONENT.awakenLevel,
})

function makeEnemy(): DuelFighter {
  const s = opponentSpec.value
  return createFighter(s.petId, s.level, s.awakenLevel) ?? createFighter(DEMO_OPPONENT.petId, 7, 3)!
}

function setShowcaseShields() {
  if (!shieldShowcase) return
  player.value.shield = Math.round(player.value.maxHp * 0.2)
  enemy.value.shield = Math.round(enemy.value.maxHp * 0.08)
}

onMounted(async () => {
  if (shieldShowcase) return setShowcaseShields()
  const myPower = calcPower(player.value.tier, player.value.level, player.value.awaken)
  const opp = await fetchOpponent(myPower)
  opponentSpec.value = { petId: opp.petId, level: opp.level, awakenLevel: opp.awakenLevel }
  enemy.value = makeEnemy()
})

function checkOver() {
  if (enemy.value.hp <= 0) {
    over.value = true
    winner.value = 'player'
    if (!shieldShowcase) void reportBattle({ winner: 'player', turns: turn.value, playerPetId: PLAYER_PET })
    return true
  }
  if (player.value.hp <= 0) {
    over.value = true
    winner.value = 'enemy'
    if (!shieldShowcase) void reportBattle({ winner: 'enemy', turns: turn.value, playerPetId: PLAYER_PET })
    return true
  }
  return false
}

/** 玩家出手 → 敌方反击 → 回合结束 */
async function cast(skillCode: string) {
  if (busy.value || over.value) return
  busy.value = true

  const pEvents = resolveSkill(player.value, enemy.value, skillCode, 'player')
  await runEvents(pEvents, skillCode)

  if (!checkOver()) {
    await sleep(260)
    const enemySkill = pickEnemySkill(enemy.value)
    const eEvents = resolveSkill(enemy.value, player.value, enemySkill, 'enemy')
    await runEvents(eEvents, enemySkill)
    checkOver()
  }

  if (!over.value) {
    endTurn(player.value)
    endTurn(enemy.value)
    turn.value += 1
  }
  busy.value = false
}

function restart() {
  player.value = createFighter(PLAYER_PET, PLAYER_LEVEL, PLAYER_AWAKEN)!
  enemy.value = makeEnemy()
  setShowcaseShields()
  turn.value = 1
  log.value = []
  floats.value = []
  over.value = false
  winner.value = null
  busy.value = false
}

function back() {
  void router.push('/lobby')
}
</script>

<template>
  <div class="duel gw-paper">
    <RouterLink v-if="devTrainingLink" :to="devTrainingLink.to">{{ devTrainingLink.label }}</RouterLink>
    <RouterLink v-if="devPracticeDestination" :to="devPracticeDestination">六宠同段 AI 演练（仅开发）</RouterLink>

    <p v-if="shieldShowcase" class="duel__showcase">{{ showcaseLabel }}</p>
    <header class="duel__head">
      <button class="duel__back" @click="back">← 大厅</button>
      <div class="duel__turn">
        <span class="duel__turn-label">第</span>
        <b class="num">{{ turn }}</b>
        <span class="duel__turn-label">回合</span>
      </div>
      <div class="duel__hint">对宫互冲 ×1.3 · 暴击 12% · 闪避 8%</div>
      <button class="duel__back duel__sound" type="button" :aria-pressed="soundOn" :disabled="switchingSound" @click="toggleSound">
        音效{{ soundOn ? '开' : '关' }}
      </button>
    </header>

    <main class="duel__field">
      <!-- 敌方 -->
      <section class="fighter fighter--enemy" :class="{ 'is-hit': shaking === 'enemy' }">
        <div class="fighter__card">
          <div class="fighter__row">
            <span class="fighter__name">{{ enemy.name }}</span>
            <span class="fighter__tier">{{ tierName(enemy.tier) }}</span>
          </div>
          <div class="fighter__pinyin">{{ enemy.pinyin }}</div>
          <div class="fighter__bar">
            <i :style="{ width: enemyHpPercent + '%' }" />
          </div>
          <div v-if="enemy.shield > 0" class="fighter__shield-gauge" aria-hidden="true">
            <i :style="{ width: shieldPercent(enemy) + '%' }" />
          </div>
          <div class="fighter__nums num">{{ enemy.hp }}<span v-if="enemy.shield > 0" class="fighter__shield-value"> (+{{ enemy.shield }})</span>/{{ enemy.maxHp }}</div>
          <div class="fighter__tags">
            <span>{{ trigramGlyphs(enemy.trigram) }} {{ trigramLabel(enemy.trigram) }}</span>
          </div>
        </div>

        <div class="fighter__avatar">
          <span class="fighter__glyph">{{ trigramGlyphs(enemy.trigram) }}</span>
          <span v-if="enemy.shield > 0" class="fighter__shield-orb" aria-hidden="true" />
          <span class="fighter__form">{{ formName(enemy.awaken + 1) }}</span>
        </div>

        <div v-for="f in floats.filter((x) => x.side === 'enemy')" :key="f.id" class="float" :data-kind="f.kind">
          {{ f.text }}
        </div>
      </section>

      <!-- 场地中心 -->
      <div class="duel__center">
        <div class="duel__seal">斗</div>
        <div class="duel__ground" />
      </div>

      <!-- 我方 -->
      <section class="fighter fighter--player" :class="{ 'is-hit': shaking === 'player' }">
        <div class="fighter__avatar">
          <span class="fighter__glyph">{{ trigramGlyphs(player.trigram) }}</span>
          <span v-if="player.shield > 0" class="fighter__shield-orb" aria-hidden="true" />
          <span class="fighter__form">{{ formName(player.awaken + 1) }}</span>
        </div>

        <div class="fighter__card">
          <div class="fighter__row">
            <span class="fighter__name">{{ player.name }}</span>
            <span class="fighter__tier">{{ tierName(player.tier) }}</span>
          </div>
          <div class="fighter__pinyin">{{ player.pinyin }} · Lv.{{ player.level }}</div>
          <div class="fighter__bar fighter__bar--jade">
            <i :style="{ width: playerHpPercent + '%' }" />
          </div>
          <div v-if="player.shield > 0" class="fighter__shield-gauge" aria-hidden="true">
            <i :style="{ width: shieldPercent(player) + '%' }" />
          </div>
          <div class="fighter__nums num">{{ player.hp }}<span v-if="player.shield > 0" class="fighter__shield-value"> (+{{ player.shield }})</span>/{{ player.maxHp }}</div>
          <div class="fighter__tags">
            <span>{{ trigramGlyphs(player.trigram) }} {{ trigramLabel(player.trigram) }}</span>
            <span v-if="player.buffTurns > 0">攻击 +{{ Math.round(player.atkBuff * 100) }}%</span>
          </div>
        </div>

        <div v-for="f in floats.filter((x) => x.side === 'player')" :key="f.id" class="float" :data-kind="f.kind">
          {{ f.text }}
        </div>
      </section>
    </main>

    <!-- 操作与日志 -->
    <footer class="duel__foot">
      <div class="ops">
        <button
          v-for="s in player.skills"
          :key="s.code"
          class="gw-seal ops__skill"
          :disabled="busy || over || s.remain > 0"
          @click="cast(s.code)"
        >
          {{ s.name }}
          <span v-if="s.remain > 0" class="ops__cd num">CD {{ s.remain }}</span>
          <span v-else class="ops__cost num">{{ s.cost }} 灵力</span>
        </button>
        <button class="gw-seal ops__skill" disabled>切换（待开放）</button>
      </div>

      <div class="log gw-scroll">
        <div class="log__head">
          战况
          <span class="num">{{ log.length }} 条</span>
        </div>
        <div class="log__body">
          <p v-if="log.length === 0" class="log__empty">选一个技能开始斗法。</p>
          <p v-for="(e, i) in log" :key="i" :data-kind="e.kind">{{ e.message }}</p>
        </div>
      </div>
    </footer>

    <!-- 结算 -->
    <div v-if="over" class="result">
      <div class="result__card">
        <h2>{{ winner === 'player' ? '胜' : '败' }}</h2>
        <p>{{ winner === 'player' ? `${player.name} 站到了最后` : `${enemy.name} 赢了这一场` }}</p>
        <p class="result__fine">共 {{ turn }} 回合 · 本场为本地演练，暂不计入正式战绩或奖励。</p>
        <div class="result__ops">
          <button class="gw-seal gw-seal--primary" @click="restart">再来一局</button>
          <button class="gw-seal" @click="back">返回大厅</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.duel {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  overflow: hidden;
}


.duel__head {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 20px;
  border-bottom: 1px solid rgba(28, 28, 36, 0.16);
  background: linear-gradient(180deg, rgba(244, 244, 244, 0.96), rgba(244, 244, 244, 0.6));
}
.duel__back {
  padding: 7px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  color: var(--ink);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  cursor: pointer;
}
.duel__turn {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-family: var(--font-title);
  color: var(--ink);
}
.duel__turn b {
  font-size: 20px;
  color: var(--cinnabar);
}
.duel__turn-label {
  font-size: 12px;
  color: var(--ink-2);
}
.duel__hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--ink-3);
}

/* ---------- 战场 ---------- */
.duel__field {
  position: relative;
  z-index: 2;
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 200px 1fr;
  align-items: center;
  gap: 10px;
  padding: 18px 24px;
  min-height: 0;
}

.fighter {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
}
.fighter--enemy {
  flex-direction: row-reverse;
  text-align: right;
}
.fighter.is-hit {
  animation: duel-shake 0.26s ease-in-out;
}
@keyframes duel-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
}

/* 立绘位：缺图时用卦象字符，尺寸按正式立绘预留 */
.fighter__avatar {
  position: relative;
  display: grid;
  place-items: center;
  width: 168px;
  height: 200px;
  flex: none;
  background: radial-gradient(circle at 50% 45%, rgba(255, 253, 246, 0.9), rgba(228, 228, 228, 0.5));
  border: 1px solid rgba(28, 28, 36, 0.16);
  border-radius: 10px;
  box-shadow: inset 0 0 0 3px rgba(255, 253, 246, 0.45);
}
.fighter__glyph {
  font-family: var(--font-title);
  font-size: 62px;
  color: rgba(28, 28, 36, 0.22);
}
.fighter__form {
  position: absolute;
  bottom: 6px;
  font-size: 10px;
  color: var(--ink-3);
}

.fighter__card {
  flex: 1;
  min-width: 0;
  padding: 10px 14px;
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.2);
  border-radius: var(--r-md);
  box-shadow: var(--sh-inset), var(--sh-paper);
}
.fighter__row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.fighter--enemy .fighter__row {
  flex-direction: row-reverse;
}
.fighter__name {
  font-family: var(--font-title);
  font-size: 17px;
  letter-spacing: 0.06em;
  color: var(--ink);
}
.fighter__tier {
  padding: 1px 6px;
  font-family: var(--font-title);
  font-size: 10px;
  color: #f7f7f7;
  background: var(--cinnabar);
  border-radius: 2px;
}
.fighter--enemy .fighter__tier {
  background: var(--stone-blue);
}
.fighter__pinyin {
  font-size: 10px;
  color: var(--ink-3);
}
.fighter__bar {
  height: 9px;
  margin: 6px 0 3px;
  border-radius: 999px;
  background: rgba(28, 28, 36, 0.14);
  overflow: hidden;
}
.fighter__bar > i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #2a6d55, #6ca78c);
  transition: width var(--d-base) var(--e-out);
}
.fighter__bar--jade > i {
  background: linear-gradient(90deg, #176a4d, #58a272);
}
.fighter__nums {
  font-size: 11px;
  color: var(--ink-2);
}
.fighter__tags {
  display: flex;
  gap: 6px;
  font-size: 10px;
  color: var(--ink-3);
}
.fighter--enemy .fighter__tags {
  justify-content: flex-end;
}

/* 飘字 */
.float {
  position: absolute;
  top: 18%;
  font-family: var(--font-title);
  font-size: 26px;
  font-weight: 700;
  color: var(--cinnabar);
  text-shadow: 0 2px 6px rgba(255, 253, 246, 0.8);
  animation: float-up 900ms var(--e-out) forwards;
  pointer-events: none;
}
.fighter--enemy .float {
  left: 30%;
}
.fighter--player .float {
  right: 30%;
}
.float[data-kind='heal'] {
  color: var(--stone-green);
}
.float[data-kind='shield'],
.float[data-kind='buff'] {
  color: var(--stone-blue);
  font-size: 18px;
}
.float[data-kind='crit'] {
  font-size: 34px;
  color: #0d0d0d;
}
.float[data-kind='miss'] {
  color: var(--ink-3);
  font-size: 18px;
}
@keyframes float-up {
  0% { opacity: 0; transform: translateY(10px) scale(0.9); }
  25% { opacity: 1; transform: translateY(0) scale(1.05); }
  100% { opacity: 0; transform: translateY(-46px) scale(1); }
}

/* 场地中心 */
.duel__center {
  position: relative;
  display: grid;
  place-items: center;
  height: 100%;
}
.duel__seal {
  display: grid;
  place-items: center;
  width: 86px;
  height: 86px;
  font-family: var(--font-title);
  font-size: 40px;
  color: #f7f7f7;
  background: linear-gradient(160deg, #2b2b2b, #0d0d0d);
  border-radius: 8px;
  transform: rotate(-6deg);
  box-shadow: inset 0 0 0 3px rgba(240, 240, 240, 0.4), 0 10px 24px rgba(71, 71, 71, 0.3);
  opacity: 0.9;
}
.duel__ground {
  position: absolute;
  bottom: 6%;
  width: 100%;
  height: 26px;
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(28, 28, 36, 0.16), transparent 70%);
}

/* ---------- 操作与日志 ---------- */
.duel__foot {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr 320px;
  gap: 14px;
  padding: 0 20px 18px;
}

.ops {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 8px;
}
.ops__skill {
  min-height: 46px;
  padding: 8px 18px;
  font-size: 14px;
  flex-direction: column;
  gap: 1px;
}
.ops__cd {
  font-size: 10px;
  color: var(--cinnabar);
}
.ops__cost {
  font-size: 10px;
  opacity: 0.7;
}

.log {
  max-height: 168px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.log__head {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-title);
  font-size: 12px;
  letter-spacing: 0.1em;
  color: var(--ink);
  padding-bottom: 6px;
  margin-bottom: 6px;
  border-bottom: 1px solid rgba(28, 28, 36, 0.14);
}
.log__body {
  flex: 1;
  overflow-y: auto;
  font-size: 11px;
  line-height: 1.7;
  color: var(--ink-2);
}
.log__body p {
  margin: 0;
}
.log__body p[data-kind='crit'] {
  color: var(--cinnabar);
  font-weight: 700;
}
.log__body p[data-kind='ko'] {
  color: var(--cinnabar);
}
.log__empty {
  color: var(--ink-3);
}

/* ---------- 结算 ---------- */
.result {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  background: rgba(20, 16, 12, 0.55);
  backdrop-filter: blur(2px);
}
.result__card {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 26px 34px;
  background: linear-gradient(180deg, #f5f5f0, #dcdcd4);
  border: 1px solid rgba(28, 28, 36, 0.3);
  border-radius: var(--r-lg);
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
  text-align: center;
}
.result__card h2 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 46px;
  letter-spacing: 0.2em;
  color: var(--cinnabar);
}
.result__card p {
  margin: 0;
  font-size: 13px;
  color: var(--ink-2);
}
.result__fine {
  font-size: 11px;
  color: var(--ink-3);
}
.result__ops {
  display: flex;
  gap: 10px;
  margin-top: 8px;
}

@media (max-width: 900px) {
  .duel__field {
    grid-template-columns: 1fr;
    grid-template-rows: auto auto auto;
    padding: 12px;
    gap: 6px;
  }
  .duel__center {
    display: none;
  }
  .fighter,
  .fighter--enemy {
    flex-direction: row;
    text-align: left;
  }
  .fighter__avatar {
    width: 96px;
    height: 116px;
  }
  .fighter__glyph {
    font-size: 38px;
  }
  .duel__foot {
    grid-template-columns: 1fr;
    padding: 0 12px 14px;
  }
  .ops__skill {
    flex: 1;
    min-width: 45%;
  }
  .log {
    max-height: 120px;
  }
  .duel__hint {
    display: none;
  }
}

.fighter__shield-orb {
  width: 86%;
  aspect-ratio: 1;
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  border: 1px solid #f3c561;
  border-radius: 50%;
  background:
    radial-gradient(ellipse at 5% 48%, #fff2bf 0%, transparent 21%),
    radial-gradient(ellipse at 95% 48%, #fff2bf 0%, transparent 21%),
    radial-gradient(circle, transparent 32%, #eab63b25 72%, #ffe7a76b 98%);
  box-shadow: inset 0 0 15px #ffce59ad, 0 0 12px #ffcb47ac;
  pointer-events: none;
  overflow: hidden;
}
.fighter__shield-orb::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.42;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='28' viewBox='0 0 32 28'%3E%3Cpath d='M0 7h8L12 0M8 7l4 7h8l4-7h8m-8 0-4-7m0 14 4 7h8M0 21h8l4-7m-4 7 4 7m12-7-4 7' fill='none' stroke='%23d89d28'/%3E%3C/svg%3E");
}
.fighter__shield-gauge {
  height: 3px;
  margin-top: 2px;
  border-radius: 999px;
  background: #33373e29;
}
.fighter__shield-gauge i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #6f7781;
  transition: width var(--d-base) var(--e-out);
}
.fighter__shield-value { color: #535b66; }
.duel__sound { margin-left: auto; white-space: nowrap; }
.duel__showcase { margin: 0; padding: 4px 12px; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) {
  .fighter.is-hit, .float { animation: none; }
  .fighter__bar > i, .fighter__shield-gauge i { transition: none; }
}

</style>
