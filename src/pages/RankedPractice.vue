<script setup lang="ts">
import { computed, ref } from 'vue'
import { api } from '@/api'
import preview from '../../docs/previews/mojing-six-tactics-v8.html?raw'
import ownOrder from '@/utils/ranked-practice-own-order.js?raw'

const tiers: Record<string, string> = { BRONZE:'青铜', SILVER:'白银', GOLD:'黄金', PLATINUM:'铂金', DIAMOND:'钻石', MASTER:'大师' }
const allowedTeam = ['pet_qinglong','pet_zhuque','pet_yinyu']
type Practice = { mode?: string; playerScore?: number; opponent?: { kind:string; id:string; tier:string; score:number; teams:string[]; rankedSettlement:boolean; rewardEnabled:boolean } }
const match = ref<{ score:number; bot:{ rank:string; score:number; style:string } } | null>(null)
const comparison = ref<'original' | '37'>('original')
const marker = 'const injectedPractice = null;'
const timeline = '<ol class="timeline" id="timeline"'
const scriptEnd = '</' + 'script>'
const hpMarker = 'hp:match?initial[idx%3][3]:hp,max:match?initial[idx%3][3]:max,'
const document = computed(() => {
  if (!match.value) return ''
  const compare = comparison.value === '37'
  const payload = compare ? { ...match.value, startingHp:37 } : match.value
  const source = compare
    ? preview.replace(hpMarker, 'hp:match?.startingHp===37?37:match?initial[idx%3][3]:hp,max:match?.startingHp===37?37:match?initial[idx%3][3]:max,')
    : preview
  return source.replace('<title>','<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'" /><title>')
    .replace(marker,'const injectedPractice = '+JSON.stringify(payload)+';')
    .replace(timeline,timeline+' hidden inert aria-hidden="true" style="display:none"')
    .replace(scriptEnd,()=> scriptEnd+'<'+'script>\n'+ownOrder+'\n'+scriptEnd)
})
const hint = ref('')
const busy = ref(false)
async function findMatch() {
  if (busy.value) return
  busy.value = true
  match.value = null
  comparison.value = 'original'
  hint.value = ''
  try {
    const result = await api.get<Practice>('/battle/practice/match')
    const opponent = result.opponent
    const score = result.playerScore
    if (result.mode !== 'practice' || !opponent || opponent.kind !== 'ranked-ai'
      || opponent.rankedSettlement !== false || opponent.rewardEnabled !== false
      || typeof score !== 'number' || !Number.isSafeInteger(score) || score < 0
      || !Number.isSafeInteger(opponent.score) || opponent.score < 0 || Math.abs(opponent.score - score) > 80
      || !Object.prototype.hasOwnProperty.call(tiers, opponent.tier) || !/^practice-(bronze|silver|gold)$/.test(opponent.id)
      || !Array.isArray(opponent.teams) || opponent.teams.length !== 3 || !allowedTeam.every((id,i) => id === opponent.teams[i])) {
      throw new Error('演练对手未通过校验，未开启战斗。')
    }
    if (!preview.includes(marker) || !preview.includes(timeline) || !preview.includes(hpMarker) ||
      preview.indexOf(hpMarker)!==preview.lastIndexOf(hpMarker) ||
      preview.indexOf(scriptEnd)<0 || preview.indexOf(scriptEnd)!==preview.lastIndexOf(scriptEnd) ||
      ownOrder.toLowerCase().includes('</'+'script')) throw new Error('演练页面版本不适配。')
    const bot = { rank:tiers[opponent.tier], score:opponent.score, style:opponent.tier==='BRONZE'?'分散':opponent.tier==='SILVER'?'控场':'集火' }
    match.value = { score, bot }
  } catch (e) {
    hint.value = e instanceof Error ? e.message : '没有连接到演练服务。'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="practice">
    <header>
      <RouterLink :to="{ name:'duel' }">返回旧斗法</RouterLink>
      <button type="button" :disabled="busy" @click="findMatch">{{ busy ? '正在匹配' : document ? '重新匹配' : '匹配同段 AI' }}</button>
      <span>开发演练 · 不计战绩、不发奖励</span>
      <template v-if="match">
        <label>起始生命
          <select v-model="comparison">
            <option value="original">原模式</option>
            <option value="37">37 HP 合成对照</option>
          </select>
        </label>
        <small>切换会重开本地练习，不重新匹配。仍为原固定预览灵宠。</small>
      </template>
    </header>
    <p v-if="hint" role="status">{{ hint }}</p>
    <p v-else-if="!document">使用固定演练阵容；对手依据服务端赛季段位与积分选择。找不到不跨段。</p>
    <iframe v-if="document" :key="comparison" :srcdoc="document" sandbox="allow-scripts" title="六宠同段 AI 演练" />
  </main>
</template>
<style scoped>
.practice{box-sizing:border-box;display:flex;flex-direction:column;height:100dvh;padding:8px;background:#152924;color:#f5ecdc}
header{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:4px 6px}
header a{color:#ffe3ae}select{max-width:100%}button{padding:6px 12px;background:#345e48;border:1px solid #799e83;color:#fff;border-radius:6px}
iframe{display:block;flex:1;min-height:0;width:100%;border:0}
</style>
