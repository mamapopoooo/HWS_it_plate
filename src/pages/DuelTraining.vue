<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import BattleShieldOrb from '@/components/pet/BattleShieldOrb.vue'
import { createDuelAudio } from '@/utils/duel-audio'
import type { DuelEvent } from '@/utils/duel'
import { createBattle, createSeededRandom, getPublicState, submitPlayerAction, validateDuelV1Config } from '@/utils/duel-v1'
import type { DuelV1Action, DuelV1Config, DuelV1Event, DuelV1Side } from '@/utils/duel-v1'
import sandbox from '../../docs/seeds/duel_v1_sandbox.json'
import tiers from '../../docs/seeds/tiers.json'
import trigrams from '../../docs/seeds/trigrams.json'
import economy from '../../docs/seeds/economy.json'
import effects from '../../docs/seeds/skill_effects.json'

const config = validateDuelV1Config({ ...sandbox, tiers: tiers.tiers, trigrams: trigrams.trigrams, economy,
  skillEffects: effects.effects } as unknown as DuelV1Config)
const sides: DuelV1Side[] = ['player', 'enemy']
const art: Record<string, [string, string, 'left' | 'right' | 'front']> = {
  player1: ['白虎', 'baihu', 'right'], player2: ['玄武', 'xuanwu', 'left'], player3: ['阳鱼', 'yangyu', 'right'],
  enemy1: ['青龙', 'qinglong', 'left'], enemy2: ['朱雀', 'zhuque', 'left'], enemy3: ['阴鱼', 'yinyu', 'left'],
}
const failedImages = ref<string[]>([])
function portrait(id: string) {
  return import.meta.env.BASE_URL + 'pets/' + art[id][1] + '/form1.png'
}
const team = (side: DuelV1Side) => ({ pets: ['demo_qian', 'demo_kun', 'demo_qian'].map((templateId, i) => ({
  templateId, instanceId: side + (i + 1), level: side === 'enemy' ? 7 : 1, awaken: 0,
})) })
const trainingSeed = 0
let rng = createSeededRandom(trainingSeed)
function open() {
  return createBattle({ battleId: 'local-training', teams: { player: team('player'), enemy: team('enemy') }, config, rng })
}
const opening = open()
const state = shallowRef(opening.state)
const events = shallowRef(opening.events)
const view = computed(() => getPublicState(state.value))
const active = computed(() => {
  const pet = (side: DuelV1Side) => {
    const team = view.value.teams[side]
    return team.activeIndex === null ? null : team.pets[team.activeIndex]
  }
  return { player: pet('player'), enemy: pet('enemy') }
})
const phase = computed(() => ({ awaiting_player: '选择行动', awaiting_replacement: '选择补位', finished: '已终局' }[view.value.phase as string]))
const skills = computed(() => (active.value.player?.skills ?? []).map(skill => ({
  skill, reason: skill.remainingCooldown > 0 ? '冷却 ' + skill.remainingCooldown + ' 回合'
    : skill.cost > view.value.teams.player.energy ? '灵力不足' : '',
})))
const energyRules = config.rules.energy
function recovery(side: DuelV1Side) {
  if (view.value.phase !== 'awaiting_player' || view.value.turn >= config.rules.maxTurns) return 0
  return Math.min(energyRules.regen, Math.max(0, energyRules.max - view.value.teams[side].energy))
}
const skillKinds: Record<string, string> = {
  damage_single: '单攻', damage_burn: '单攻·灼烧', first_strike: '单攻·先制', damage_aoe: '群攻',
  heal_pct: '治疗', shield_pct: '护盾', stun: '控制', buff_stat: '增益',
}
const reserves = computed(() => view.value.teams.player.pets.filter((pet, i) => pet.hp > 0 && i !== view.value.teams.player.activeIndex))
const controls = ref<HTMLElement>()
const error = ref('')
const audio = createDuelAudio()
const soundOn = ref(false)
const changingSound = ref(false)
async function toggleSound() {
  if (changingSound.value) return
  if (soundOn.value) { audio.mute(); soundOn.value = false; return }
  changingSound.value = true
  soundOn.value = await audio.enable()
  changingSound.value = false
}
const shieldPercent = (pet: Vitals) => Math.min(100, Math.max(0, pet.shield / pet.maxHp * 100))
async function focusAction() {
  await nextTick()
  controls.value?.querySelector('button')?.focus({ preventScroll: true })
}
const playing = ref(false)
const frame = shallowRef<DuelV1Event>()
const stageIds = ref<Record<DuelV1Side, string | null>>({ player: null, enemy: null })
const displayed = computed(() => playing.value ? stageIds.value : {
  player: active.value.player?.instanceId, enemy: active.value.enemy?.instanceId,
})
type Vitals = { hp: number; maxHp: number; shield: number }
const publicVitals = computed(() => {
  const values: Record<string, Vitals> = {}
  for (const side of sides) {
    for (const pet of view.value.teams[side].pets) {
      values[pet.instanceId] = { hp: pet.hp, maxHp: pet.maxHp, shield: pet.shield.value }
    }
  }
  return values
})
const playbackVitals = ref<Record<string, Vitals>>({})
const vitals = computed(() => playing.value ? playbackVitals.value : publicVitals.value)
function applyVitals(event: DuelV1Event, pet: Vitals) {
  switch (event.kind) {
    case 'hit': case 'crit': case 'burn': case 'environment_damage':
      pet.hp = Math.max(0, pet.hp - event.value)
      break
    case 'ko': pet.hp = 0; break
    case 'heal': pet.hp = Math.min(pet.maxHp, pet.hp + event.value); break
    case 'shield_gain': pet.shield = event.value; break
    case 'shield_absorb': pet.shield = Math.max(0, pet.shield - event.value); break
  }
}
const cues: Record<string, string> = {
  miss: '落空', hit: '命中', crit: '暴击', shield_absorb: '护盾吸收', shield_gain: '获得护盾',
  heal: '治疗', environment_damage: '境象伤害', burn: '灼烧', ko: '倒下', swap: '换宠入场', replace: '补位入场',
}
let generation = 0
onBeforeUnmount(() => { generation++; void audio.close() })
async function act(action: DuelV1Action) {
  if (playing.value) return
  const result = submitPlayerAction(state.value, action, config, rng)
  if (!result.ok) { error.value = result.code; return }
  error.value = ''
  stageIds.value = { player: active.value.player?.instanceId ?? null, enemy: active.value.enemy?.instanceId ?? null }
  playbackVitals.value = structuredClone(publicVitals.value)
  playing.value = true
  const current = ++generation
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  events.value = []
  const damagingSounds = new Set<number>()
  const tearingSkills = new Set(config.skills.filter(skill => ['damage_burn', 'damage_aoe'].includes(skill.effectCode)).map(skill => skill.id))
  const enemyIntent = result.events.find(event => event.kind === 'intent' && event.side === 'enemy')?.intent
  const soundKinds: Record<string, DuelEvent['kind']> = { hit: 'hit', crit: 'crit', miss: 'miss', burn: 'hit', environment_damage: 'hit',
    heal: 'heal', shield_gain: 'shield', shield_absorb: 'shield', ko: 'ko' }
  for (const event of result.events) {
    events.value = [...events.value, event]
    const side = event.targetSide
    if (event.value === 0 && ['hit', 'crit', 'burn', 'environment_damage'].includes(event.kind)) continue
    if (!side || !event.targetPetInstanceId || !cues[event.kind]) continue
    if (soundOn.value) {
      const kind = soundKinds[event.kind]
      const attack = event.kind === 'hit' || event.kind === 'crit'
      const intent = event.side === 'player' ? action : enemyIntent
      const tear = event.kind === 'burn' || (attack && intent?.type === 'skill' && tearingSkills.has(intent.skillId))
      if (kind && (!attack || !damagingSounds.has(event.actionSeq))) {
        audio.play({ kind, value: event.value }, tear)
        if (attack) damagingSounds.add(event.actionSeq)
      }
    }
    applyVitals(event, playbackVitals.value[event.targetPetInstanceId])
    if (event.kind === 'swap' || event.kind === 'replace') stageIds.value[side] = event.targetPetInstanceId
    frame.value = event
    await new Promise(resolve => window.setTimeout(resolve, reduced ? 120 : 360))
    if (generation !== current) return
    if (event.kind === 'ko' && stageIds.value[side] === event.targetPetInstanceId) stageIds.value[side] = null
  }
  frame.value = undefined
  state.value = result.state
  playing.value = false
  playbackVitals.value = {}
  focusAction()
}
function restart() {
  generation++
  playing.value = false
  playbackVitals.value = {}
  frame.value = undefined
  rng = createSeededRandom(trainingSeed)
  const battle = open()
  state.value = battle.state
  events.value = battle.events
  error.value = ''
  focusAction()
}
</script>

<template>
  <main class="training">
    <header class="training-header">
      <div><h1>三宠斗法演练</h1><p>本地测试 · 双方均为虚构阵容</p></div>
      <button type="button" :aria-pressed="soundOn" :disabled="changingSound" @click="toggleSound">音效{{ soundOn ? '开' : '关' }}</button>
    </header>
    <h2 aria-live="polite">第 {{ view.turn }} 回合 · {{ phase }}</h2>
    <p v-if="view.environment.next">境象预告 · {{ view.environment.next.name }}（第 {{ view.environment.next.startTurn }} 回合）</p>
    <div class="spirit-row">
      <div v-for="side in sides" :key="side" class="spirit">
        <b>{{ side === 'player' ? '我方' : '敌方' }}灵力</b> {{ view.teams[side].energy }}/{{ energyRules.max }}
        <small>（下轮按现值回灵 +{{ recovery(side) }}）</small>
        <progress :aria-label="side === 'player' ? '我方灵力' : '敌方灵力'" :value="view.teams[side].energy" :max="energyRules.max" />
      </div>
    </div>
    <div class="training-stage" aria-label="双方主战">
      <figure v-for="side in sides" :key="side">
        <template v-if="displayed[side]">
          <div :key="frame?.targetSide === side ? frame.seq : side" class="portrait" :data-cue="frame?.targetPetInstanceId === displayed[side] ? frame?.kind : undefined">
          <img v-if="!failedImages.includes(displayed[side]!)" :key="displayed[side]!"
            :class="{ mirrored: art[displayed[side]!][2] === (side === 'player' ? 'left' : 'right') }" :src="portrait(displayed[side]!)" :alt="art[displayed[side]!][0] + '正面图'"
            @error="failedImages.push(displayed[side]!)" />
          <div v-else class="placeholder">{{ art[displayed[side]!][0] }}</div>
          <BattleShieldOrb v-if="vitals[displayed[side]!].shield > 0" class="training-shield" />
          </div>
          <figcaption>{{ side === 'player' ? '我方' : '敌方' }} · {{ art[displayed[side]!][0] }}</figcaption>
          <div class="vitals" :class="{ low: vitals[displayed[side]!].hp <= vitals[displayed[side]!].maxHp / 4 }">
            <progress :aria-label="art[displayed[side]!][0] + '生命'" :value="vitals[displayed[side]!].hp" :max="vitals[displayed[side]!].maxHp"></progress>
            <div v-if="vitals[displayed[side]!].shield > 0" class="shield-gauge" aria-hidden="true">
              <i :style="{ width: shieldPercent(vitals[displayed[side]!]) + '%' }" />
            </div>
            <div class="vital-value">生命 {{ vitals[displayed[side]!].hp }}<span v-if="vitals[displayed[side]!].shield > 0" class="shield-number" :aria-label="'护盾 ' + vitals[displayed[side]!].shield"> (+{{ vitals[displayed[side]!].shield }})</span>/{{ vitals[displayed[side]!].maxHp }}<b v-if="vitals[displayed[side]!].hp > 0 && vitals[displayed[side]!].hp <= vitals[displayed[side]!].maxHp / 4"> · 危急</b></div>
          </div>
        </template>
        <div v-else class="placeholder">{{ side === 'player' ? '我方' : '敌方' }}主战位空缺</div>
        <div class="cue" role="status"><template v-if="frame?.targetSide === side && frame.targetPetInstanceId">{{ art[frame.targetPetInstanceId][0] }} · {{ cues[frame.kind] }} <template v-if="['hit','crit','shield_absorb','shield_gain','burn'].includes(frame.kind)">{{ frame.value }}</template></template></div>
      </figure>
    </div>
    <div ref="controls" class="controls">
      <template v-if="view.phase === 'finished'">
        <p role="status">{{ view.winner === 'player' ? '我方获胜' : view.winner === 'enemy' ? '敌方获胜' : '平局' }} · {{ view.result?.reason === 'wipe' ? '全队倒下' : '达到回合上限' }}</p>
        <button :disabled="playing" @click="restart">重新演练</button>
      </template>
      <template v-else>
        <fieldset v-if="view.phase === 'awaiting_player'"><legend>普攻</legend>
        <button :disabled="playing" v-if="view.phase === 'awaiting_player'" @click="act({ type: 'basic' })">普通攻击</button></fieldset>
        <fieldset v-if="view.phase === 'awaiting_player'"><legend>技能</legend>
          <button v-for="{ skill, reason } in skills" :key="skill.id" :data-effect="skill.effectCode" :disabled="playing || !!reason"
            @click="act({ type: 'skill', skillId: skill.id })">{{ skillKinds[skill.effectCode] }} · {{ skill.name }} · {{ skill.cost }} 灵力{{ reason ? ' · ' + reason : '' }}</button>
        </fieldset>
        <fieldset><legend>{{ view.phase === 'awaiting_replacement' ? '强制补位' : '换位' }}</legend>
        <button :disabled="playing" v-for="pet in reserves" :key="pet.instanceId" @click="act({ type: view.phase === 'awaiting_replacement' ? 'replace' : 'swap', petInstanceId: pet.instanceId })">
          {{ view.phase === 'awaiting_replacement' ? '补位' : '换入' }} {{ view.teams.player.pets.indexOf(pet) + 1 }}号 {{ art[pet.instanceId][0] }}
        </button></fieldset>
      </template>
    </div>
    <div class="teams">
      <section v-for="side in sides" :key="side">
        <h3>{{ side === 'player' ? '我方' : '敌方' }} · 灵力 {{ view.teams[side].energy }}</h3>
        <ol><li v-for="(pet, i) in view.teams[side].pets" :key="pet.instanceId">
          <strong>{{ i + 1 }}号 {{ art[pet.instanceId][0] }}</strong>
          <span>{{ pet.hp === 0 ? '倒下' : view.teams[side].activeIndex === i ? '主战' : '后备' }}</span>
          <small>生命 {{ pet.hp }} / {{ pet.maxHp }}</small>
        </li></ol>
      </section>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <h3>最近行动</h3>
    <ol class="events"><li v-for="event in events" :key="event.seq" :data-kind="event.kind" :data-value="event.value" :data-target="event.targetPetInstanceId">{{ event.seq }} · {{ event.message }}</li></ol>
  </main>
</template>

<style scoped>
.training { max-width: 56rem; margin: auto; padding: clamp(1rem, 4vw, 3rem); color: #342d26; background: #fbf6e9; min-height: 100vh; }
h1, h2, h3 { font-family: serif; margin: 0 0 .5rem; }
header { border-bottom: 2px solid #80563c; margin-bottom: 1.25rem; }
.training-stage { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: clamp(.5rem,3vw,2rem); margin: 1rem 0; background: #e8e0cb; padding: .7rem; }
figure { margin: 0; text-align:center; }
.training-stage img,.placeholder { width:100%; height:clamp(9rem,32vw,18rem); object-fit:contain; }
.training-stage img.mirrored { transform: scaleX(-1); }
.placeholder { display:grid; place-items:center; }
figcaption { font-weight:700; }
.teams { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(18rem,100%),1fr)); gap: 1rem; margin: 1rem 0; }
section { border: 1px solid #cbbda7; padding: 1rem; }
ol { padding: 0; list-style: none; }
section li { padding: .6rem 0; border-top: 1px solid #ded3bf; }
small { display: block; } span { margin-left: .6rem; }
.controls { display: flex; align-items: center; flex-wrap: wrap; gap: .6rem; margin-bottom: 1rem; }
button { color: white; background: #513e32; border-radius: .3rem; padding: .65rem 1rem; }
button:focus-visible { outline: 3px solid #02766a; outline-offset: 3px; }
.events { line-height: 1.7; }
.portrait { position: relative; }
.portrait[data-cue="hit"]::after, .portrait[data-cue="crit"]::after, .portrait[data-cue="miss"]::after {
  content: ''; position: absolute; pointer-events: none; left: 54%; top: 24%;
}
.portrait[data-cue="hit"]::after {
  width: .45rem; height: 32%; background: #963823; transform: skew(-30deg);
  box-shadow: 3px 0 #ffdfb3;
}
.portrait[data-cue="crit"]::after {
  width: 34%; aspect-ratio: 1; background: #ffbe45; filter: drop-shadow(0 1px 1px #643016);
  clip-path: polygon(50% 0,59% 34%,91% 12%,71% 44%,100% 50%,68% 59%,84% 88%,57% 69%,48% 100%,40% 67%,9% 85%,29% 58%,0 48%,35% 40%);
}
.portrait[data-cue="miss"]::after {
  width: 30%; height: 18%; border-top: 3px dashed #456576; border-radius: 50%; transform: rotate(-18deg);
}
.portrait[data-cue="ko"] { filter: grayscale(1); }
.portrait[data-cue="hit"], .portrait[data-cue="crit"], .portrait[data-cue="burn"] { animation: impact .34s ease-out; }
.portrait[data-cue="shield_gain"] { outline: 3px solid #347882; background: #c8e6e1; }
.portrait[data-cue="shield_absorb"] { outline: 4px dashed #97580e; background: #ffdc94; }
.portrait[data-cue="ko"] { animation: fall .34s ease-in forwards; }
.portrait[data-cue="swap"], .portrait[data-cue="replace"] { animation: enter .34s ease-out; }
.cue { min-height: 1.5em; font-weight: bold; }
@keyframes impact { 35% { transform: translateX(.4rem); filter: brightness(1.35); } }
@keyframes fall { to { transform: translateY(.6rem); opacity: .2; } }
@keyframes enter { from { transform: translateY(.65rem); opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .training-stage .portrait { animation: none; } }
.vitals { font-size: .85rem; font-variant-numeric: tabular-nums; }
.vitals progress { display: block; margin: .2rem auto; width: 90%; height: .65rem; accent-color: #256242; }
.vitals.low { color: #862213; }
.vitals.low progress { accent-color: #a42e17; }
.training-header { display: flex; justify-content: space-between; align-items: center; gap: .4rem; }
.training-header button { flex: none; min-height: 44px; }
.training-shield { --battle-shield-size: min(86%, 12rem); --battle-shield-top: 56%; }
.shield-gauge { width: 90%; height: 4px; border-radius: 99px; background: #9da0a14a; margin: .25rem auto; }
.shield-gauge i { display: block; height: 100%; border-radius: inherit; background: #6f7781; }
.shield-number { margin: 0; color: #535b66; font-weight: 700; }
@media (max-width: 480px) { .training-shield { --battle-shield-size: min(81%, 7.4rem); --battle-shield-top: 61%; } }
@media (max-width: 480px) {
  .training .training-stage { min-height: 0; height: auto; }
  .training-stage img,.placeholder { height: 7rem; }
  .controls { gap: .35rem; }
  .controls button { padding: .45rem .65rem; }
}
.training-stage { background: #e5ddc9 url("../assets/duel-training/mojing-arena-ink.webp") center 64% / cover no-repeat; border-block: 1px solid #aaa086; }
.spirit-row { display:grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.spirit { font-size:.85rem; font-variant-numeric:tabular-nums; }
.spirit progress { display:block; width:100%; height:.6rem; accent-color:#316875; }
.controls { align-items:stretch; }
.controls fieldset { min-width:0; margin:0; border:1px solid #bbad95; padding:.3rem; }
.controls legend { font-weight:bold; padding-inline:.25rem; }
.controls button { margin:.12rem; border:2px solid transparent; }
.controls [data-effect^="damage"],.controls [data-effect="first_strike"] { background:#723c2e; }
.controls [data-effect="damage_aoe"] { background:#653d72; border-style:double; border-width:3px; }
.controls [data-effect="heal_pct"] { background:#285c3a; }
.controls [data-effect="shield_pct"],.controls [data-effect="buff_stat"],.controls [data-effect="stun"] { background:#305768; }
.controls button:disabled { background:#e3ded6; color:#554942; border:1px dashed #857970; }
@media(max-width:480px) {
  .controls { display:grid; grid-template-columns:1fr; }
  .controls fieldset { padding:.12rem .3rem; }
  .controls button { font-size:.79rem; padding:.3rem .45rem; }
  .training-stage { margin:.5rem 0; }
}
.training-stage figcaption, .training-stage .vitals, .training-stage .cue:not(:empty) { background: rgb(251 246 233 / 94%); }
.training-stage .portrait { padding-top: clamp(2rem, 6vw, 5rem); }
@media (min-width: 900px) {
  .controls:has(fieldset) { display: grid; grid-template-columns: minmax(6rem,.7fr) minmax(0,2.8fr) minmax(8rem,1.2fr); gap: .55rem; }
  .controls fieldset { align-self: start; }
  .training-stage img,.placeholder { height: clamp(10rem,23vh,15rem); }
}
</style>
