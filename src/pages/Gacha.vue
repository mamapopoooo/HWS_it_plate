<script setup lang="ts">
/**
 * 求签（抽卡）页面
 *
 * 服务端权威：结果与扣款由 `drawWithReceipt` 一次返回，页面**只展示回执**，
 * 不本地随机、不预扣钱包、失败不回落、不自动重试（Codex 2026-11-13 指令）。
 * 失败或超时会提示"待核对"——因为请求可能已在服务端生效。
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import SpiritCard from '@/components/gacha/SpiritCard.vue';
import GachaPack from '@/components/gacha/GachaPack.vue';
import { rareNoticePackOpen } from '@/components/gacha/pack-state';
import { ECONOMY, PETS, getPet, tierName, type PetTemplate } from '@/config/gameConfig';
import { pityProgress, rateTable } from '@/utils/gacha';
import { drawWithReceipt, fetchOwned, fetchGachaWallet } from '@/api/adapter';
import { gachaRejection } from '@/utils/gachaFailure';
const router = useRouter();
const emit = defineEmits<{
    (e: 'wallet', points: number): void;
}>();
/** 展示模型：服务端只回 tier/petId/isNew/fragments，名字与注音从宠物库取 */
interface Shown {
    pet: PetTemplate;
    tier: number;
    isNew: boolean;
    fragments: number;
}
const walletReady = ref(false);
const prices = ref({ single: 0, ten: 0 });
const wallet = ref(0);
const fragments = ref(0);
// shortcut: 缺少只读累计次数接口；首次回执前不显示虚构的零次进度。
const pulls = ref<number | null>(null);
const owned = ref<Set<string>>(new Set());
const busy = ref(false);
const error = ref('');
/** 请求未确认：可能已扣款/已发放，必须让用户去核对，不能当失败重试 */
const pendingCheck = ref(false);
onMounted(async () => {
    try {
    const [ownedMap, w] = await Promise.all([fetchOwned(), fetchGachaWallet()]);
    owned.value = new Set(Object.keys(ownedMap));
    wallet.value = w.points;
    emit('wallet', w.points);
    fragments.value = w.shards;
    prices.value = w.prices;
    walletReady.value = true;
    } catch {
        error.value = '钱包未获取，请重新登录或刷新；当前不能抽卡。';
    }
});
const results = ref<Shown[]>([]);
const playing = ref<Shown[] | null>(null);
watch(playing, value=>{rareNoticePackOpen.value=Boolean(value)},{flush:'sync'}); onUnmounted(()=>{rareNoticePackOpen.value=false});
let drawTrigger: HTMLButtonElement | null = null;
const featured = computed(() => PETS.filter(p => p.tier === 3).slice(0, 4));
const pity = computed(() => pityProgress(pulls.value ?? 0));
const rates = computed(() => rateTable());
const ownedCount = computed(() => owned.value.size);
function toShown(rows: Array<{
    tier: number;
    petId: string;
    isNew: boolean;
    fragments: number;
}>): Shown[] {
    const out: Shown[] = [];
    for (const r of rows) {
        const pet = getPet(r.petId);
        if (!pet || pet.tier !== r.tier)
            continue; // 服务端返回了库外 id，宁可少显示也不崩
        out.push({ pet, tier: r.tier, isNew: r.isNew, fragments: r.fragments });
    }
    return out;
}
async function play(kind: 'single' | 'ten', event?: Event) {
    if (!walletReady.value || busy.value || playing.value || pendingCheck.value)
        return;
    const cost = kind === 'single' ? prices.value.single : prices.value.ten;
    if (wallet.value < cost) {
        error.value = '积分余额不足';
        return;
    }
    drawTrigger = event?.currentTarget as HTMLButtonElement ?? null;
    busy.value = true;
    error.value = '';
    pendingCheck.value = false;
    try {
        const receipt = await drawWithReceipt(kind);
        // 一切以回执为准：余额、累计抽数、结果
        wallet.value = receipt.points;
        emit('wallet', receipt.points);
        pulls.value = receipt.pulls;
        const shown = toShown(receipt.results);
        if (shown.length !== receipt.results.length) {
            pendingCheck.value = true;
            error.value = '回执里没有可识别的宠物，请到图鉴核对是否已发放';
            return;
        }
        results.value = shown;
        fragments.value += receipt.results.reduce((sum, r) => sum + r.fragments, 0);
        for (const r of shown)
            owned.value.add(r.pet.id);
        playing.value = shown;
    }
    catch (err) {
        const rejection = gachaRejection(err);
        if (rejection) {
            const response = (err as { response?: { status?: number; data?: { current?: unknown; error?: unknown } } }).response;
            const current = response?.data?.current;
            if (response?.status === 400 && typeof current === 'number' && Number.isSafeInteger(current) && current >= 0) {
                wallet.value = current;
                emit('wallet', current);
            }
            if (response?.status === 401) walletReady.value = false;
            error.value = response?.status === 400 && response.data?.error === '积分不足'
                ? '积分余额不足，本次求签未执行。'
                : rejection;
            return;
        }
        // 超时/网络错误：不重试、不本地回落
        pendingCheck.value = true;
        error.value = '请求未确认：可能已扣款或已发放，请到「图鉴 / 封神榜」核对后再操作';
    }
    finally {
        busy.value = false;
    }
}
function onDone() {
    playing.value = null;
    if (!playing.value) void nextTick(() => drawTrigger?.focus());
}
function back() {
    void router.push('/lobby');
}
</script>

<template>
  <div class="gk gw-paper" :inert="!!playing">
    <header class="gk__head">
      <button class="gk__back" @click="back">← 大厅</button>
      <div class="gk__title">
        <h1>寻灵</h1>
        <p>卦象有灵，一签一缘 · 已收集 <b class="num">{{ ownedCount }}</b> 只</p>
      </div>
      <div class="gk__wallet">
        <span class="gk__coin">⛁ 积分余额 <b class="num">{{ walletReady ? wallet : '未获取' }}</b></span>
        <span class="gk__shard">◈ <b class="num">{{ walletReady ? fragments : '未获取' }}</b> 灵纹碎片</span>
      </div>
    </header>

    <section class="gk__sanctum" aria-label="寻灵台">
      <div class="gk__landscape" aria-hidden="true" />
      <div class="gk__intro"><span class="gk__eyebrow">墨境 · 山海灵契</span><h2>一卷山海，<br/>待君启封。</h2><p>以一签，赴一场山海之约。<br/>让未曾相逢的灵，成为同行的伴。</p></div>
      <div class="gk__altar"><div class="gk__halo" aria-hidden="true"/><SpiritCard :pet="featured[0] ?? PETS[0]!" back/><span class="gk__altar-caption">聚墨 · 开卷 · 显灵 · 入藏</span></div>
      <aside class="gk__featured"><span class="gk__eyebrow">山海有灵</span><div class="gk__featured-row"><SpiritCard v-for="pet in featured.slice(0,2)" :key="pet.id" :pet="pet" is-new/></div><p>灵兽立绘与品阶以实际回执为准</p></aside>
    </section>
    <!-- 保底进度 -->
    <section v-if="pulls !== null" class="gk__pity">
      <div class="gk__pity-item">
        <span>距「{{ tierName(2) }}」保底</span>
        <b class="num">{{ pity.toTier2 }}</b>
        <i class="gk__bar"><em :style="{ width: (100 - (pity.toTier2 / ECONOMY.gacha.pityTier2) * 100) + '%' }" /></i>
      </div>
      <div class="gk__pity-item">
        <span>距「{{ tierName(3) }}」保底</span>
        <b class="num">{{ pity.toTier3 }}</b>
        <i class="gk__bar gk__bar--gold"><em :style="{ width: (100 - (pity.toTier3 / ECONOMY.gacha.pityTier3) * 100) + '%' }" /></i>
      </div>
      <div class="gk__pity-note">已抽 <b class="num">{{ pulls }}</b> 次 · {{ tierName(4) }}无保底</div>
    </section>

    <p v-else class="gk__unknown">累计抽数与保底进度待确认，下次求签后以服务端回执更新。</p>

    <!-- 主操作 -->
    <section class="gk__actions">
      <button
        class="gw-seal gw-seal--primary gk__draw"
        :disabled="!walletReady || busy || !!playing || pendingCheck || wallet < prices.single"
        @click="play('single', $event)"
      >
        {{ busy ? '开签中…' : '单签' }}<span class="gw-seal__hint">{{ walletReady ? `${prices.single} 积分` : '价格待确认' }}<template v-if="walletReady && wallet < prices.single"> · 积分余额不足</template></span>
      </button>
      <button
        class="gw-seal gk__draw"
        :disabled="!walletReady || busy || !!playing || pendingCheck || wallet < prices.ten"
        @click="play('ten', $event)"
      >
        {{ busy ? '开签中…' : '十连' }}<span class="gw-seal__hint">{{ walletReady ? `${prices.ten} 积分 · 省 ${prices.single * 10 - prices.ten}` : '价格待确认' }}<template v-if="walletReady && wallet < prices.ten"> · 积分余额不足</template></span>
      </button>

    </section>

    <!-- 请求未确认 / 余额不足等提示：不重试、不回落，让用户去核对 -->
    <p v-if="error" class="gk__err" :class="{ 'gk__err--pending': pendingCheck }">
      {{ error }}
      <span v-if="pendingCheck">（未自动重试，避免重复扣款）</span>
    </p>

    <!-- 最近结果 -->
    <section v-if="!playing" class="gk__result">
      <h2 class="gk__sub">本次灵契</h2>
      <div v-if="results.length === 0" class="gk__empty">还没有开签。点上方「单签」或「十连」。</div>
      <div v-else class="gk__grid">
        <SpiritCard v-for="(r, i) in results" :key="r.pet.id + '-' + i" :pet="r.pet" :is-new="r.isNew" :fragments="r.fragments" />
      </div>
    </section>

    <!-- 概率公示 -->
    <section class="gk__rates">
      <h2 class="gk__sub">概率公示</h2>
      <div class="gk__rate-row">
        <span v-for="r in rates" :key="r.tier" class="gk__rate" :style="{ '--accent': r.color }">
          <i />{{ r.name }} <b class="num">{{ (r.rate * 100).toFixed(1) }}%</b>
        </span>
      </div>
      <p class="gk__fine">
        保底：{{ ECONOMY.gacha.pityTier2 }} 抽内必出「{{ tierName(2) }}」及以上，{{ ECONOMY.gacha.pityTier3 }} 抽内必出「{{ tierName(3) }}」及以上；
        最高阶「{{ tierName(5) }}」不进抽卡池，已集齐阴鱼与阳鱼可先看造物预览，投稿暂未开放。
      </p>
    </section>

    <GachaPack v-if="playing" :cards="playing" @done="onDone" />
  </div>
</template>

<style scoped>
.gk{
  min-height:100vh!important;
  background:var(--paper)!important;
  padding-bottom:40px
}
.gk__sanctum{
  position:relative;
  isolation:isolate;
  display:grid;
  grid-template-columns:1fr 300px 1fr;
  align-items:center;
  gap:50px;
  padding:60px max(5vw,24px);
  min-height:590px;
  overflow:hidden
}
.gk__landscape{
  position:absolute;
  inset:0;
  z-index:-2;
  background:linear-gradient(90deg,var(--paper) 0%,transparent 45%,var(--paper) 100%),linear-gradient(0deg,var(--paper),transparent 60%),url('/pet-garden/gacha/ink-sanctum.webp') center/cover;
  opacity:.92
}
.gk__intro h2{
  font-family:var(--font-title);
  font-size:clamp(32px,4vw,58px);
  line-height:1.6;
  font-weight:400;
  letter-spacing:.1em;
  margin:20px 0
}
.gk__intro p{
  font-size:13px;
  line-height:2.2;
  color:var(--ink-2)
}
.gk__eyebrow{
  font-size:11px;
  letter-spacing:.25em;
  color:var(--ink-3)
}
.gk__altar{
  position:relative;
  width:240px;
  justify-self:center;
  transform:rotate(-6deg);
  filter:drop-shadow(0 25px 25px #19392b26)
}
.gk__altar-caption{
  display:block;
  margin-top:32px;
  text-align:center;
  font-size:10px;
  letter-spacing:.25em;
  color:var(--ink-2);
  transform:rotate(6deg)
}
.gk__halo{
  position:absolute;
  width:430px;
  height:130px;
  border:1px solid #5b81716b;
  border-radius:50%;
  left:50%;
  bottom:-10px;
  transform:translateX(-50%) rotate(6deg);
  box-shadow:0 0 0 12px #719c7810,0 0 0 30px #719c7810;
  z-index:-1
}
.gk__featured{
  max-width:330px;
  justify-self:end
}
.gk__featured-row{
  display:flex;
  gap:12px;
  margin-top:24px;
  transform:rotate(4deg)
}
.gk__featured-row>*{
  width:145px
}
.gk__featured p{
  font-size:10px;
  color:var(--ink-3);
  margin-top:24px
}
.gk__unknown{
  font-size:11px;
  text-align:center;
  color:var(--ink-3);
  padding:12px
}
.gk .gk__grid{
  display:grid;
  grid-template-columns:repeat(5,minmax(0,1fr));
  gap:20px;
  max-width:1180px;
  margin:auto
}
.gk .gk__actions{
  justify-content:center;
  padding:20px;
  gap:20px
}
.gk .gk__draw{
  min-width:200px;
  border-radius:3px;
  padding:16px 32px
}
.gk .gk__rates,.gk .gk__result,.gk .gk__pity{
  max-width:1280px;
  margin:20px auto;
  padding:20px 30px
}
.gk .gk__rate{
  border-radius:2px;
  background:transparent
}
.gk .gk__head{
  background:var(--paper);
  box-shadow:none;
  border-bottom:1px solid #284d3820
}
.gk .gk__empty{
  padding:30px;
  background:transparent;
  border:1px dashed #284d3830
}
.gk__draw:focus-visible,.gk__back:focus-visible{
  outline:2px solid var(--jade);
  outline-offset:4px
}
@media(max-width:1000px){
  .gk__sanctum{
    grid-template-columns:1fr 1fr;
    gap:20px
  }
  .gk__featured{
    display:none
  }
  .gk .gk__grid{
    grid-template-columns:repeat(3,minmax(0,1fr))
  }
}
@media(max-width:600px){
  .gk__sanctum{
    grid-template-columns:1fr;
    gap:20px;
    padding:24px 20px 40px;
    min-height:0
  }
  .gk__intro{
    text-align:center
  }
  .gk__intro h2{
    font-size:30px;
    line-height:1.3;
    margin:14px 0
  }
  .gk__intro h2 br{
    display:none
  }
  .gk__intro p{
    display:none
  }
  .gk__altar{
    width:170px
  }
  .gk__halo{
    width:280px;
    height:80px
  }
  .gk .gk__grid{
    grid-template-columns:repeat(2,minmax(0,1fr));
    gap:14px
  }
  .gk .gk__draw{
    min-width:0;
    padding:14px 8px
  }
  .gk .gk__result,.gk .gk__rates,.gk .gk__pity{
    padding:12px 16px
  }
}
.gk {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 100dvh;
  padding-bottom: 28px;
}
/* ---------- 头部 ---------- */
.gk__head {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(28, 28, 36, 0.18);
  box-shadow: 0 2px 10px rgba(28, 28, 36, 0.07);
}
.gk__back {
  padding: 8px 14px;
  font-family: var(--font-title);
  font-size: 13px;
  color: var(--ink);
  background: linear-gradient(180deg, var(--paper-light), var(--paper-2));
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  cursor: pointer;
}
.gk__title h1 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 22px;
  letter-spacing: 0.18em;
}
.gk__title p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--ink-2);
}
.gk__title b {
  color: var(--cinnabar);
}
.gk__wallet {
  display: flex;
  gap: 8px;
  font-size: 12px;
}
.gk__coin,
.gk__shard {
  padding: 6px 12px;
  border-radius: var(--r-sm);
  border: 1px solid rgba(160, 160, 160, 0.45);
  background: rgba(160, 160, 160, 0.12);
  color: #696969;
  white-space: nowrap;
}
.gk__shard {
  border-color: rgba(101, 101, 101, 0.4);
  background: rgba(101, 101, 101, 0.1);
  color: var(--stone-green);
}
/* ---------- 保底 ---------- */
.gk__pity {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  align-items: center;
  padding: 0 20px;
}
.gk__pity-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-2);
}
.gk__pity-item b {
  color: var(--cinnabar);
  font-weight: 700;
}
.gk__bar {
  display: block;
  width: 110px;
  height: 6px;
  border-radius: 999px;
  background: rgba(28, 28, 36, 0.12);
  overflow: hidden;
}
.gk__bar > em {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--stone-green), var(--jade));
  transition: width var(--d-base) var(--e-out);
}
.gk__bar--gold > em {
  background: linear-gradient(90deg, var(--gold), #c6c6c6);
}
.gk__pity-note {
  font-size: 11px;
  color: var(--ink-3);
}
/* ---------- 操作 ---------- */
.gk__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 0 20px;
}
.gk__draw {
  min-width: 140px;
}
/* ---------- 结果 ---------- */
.gk__result,
.gk__rates {
  padding: 0 20px;
}
.gk__sub {
  margin: 4px 0 10px;
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 0.12em;
  color: var(--ink);
  border-left: 3px solid var(--cinnabar);
  padding-left: 8px;
}
.gk__err {
  margin: 10px 0 0;
  padding: 8px 12px;
  font-size: 12px;
  line-height: 1.7;
  color: #1f1f1f;
  background: rgba(31, 31, 31, 0.06);
  border-left: 3px solid #1f1f1f;
  border-radius: var(--r-sm);
}
.gk__err--pending {
  background: rgba(31, 31, 31, 0.1);
  font-weight: 600;
}
.gk__empty {
  padding: 24px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-3);
  background: rgba(255, 253, 246, 0.5);
  border: 1px dashed rgba(28, 28, 36, 0.2);
  border-radius: var(--r-md);
}
.gk__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 10px;
}
/* ---------- 概率 ---------- */
.gk__rate-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.gk__rate {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  font-size: 12px;
  color: var(--ink);
  background: rgba(255, 253, 246, 0.7);
  border: 1px solid rgba(28, 28, 36, 0.16);
  border-radius: 999px;
}
.gk__rate i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
.gk__rate b {
  color: var(--ink-2);
  font-weight: 700;
}
.gk__fine {
  margin: 10px 0 0;
  font-size: 11px;
  line-height: 1.7;
  color: var(--ink-3);
}
@media (max-width: 720px) {
  .gk__head {
    grid-template-columns: auto 1fr;
    gap: 10px;
    padding: 10px 12px;
  }
  .gk__wallet {
    grid-column: 1 / -1;
    justify-content: space-between;
  }
  .gk__actions,
  .gk__result,
  .gk__rates,
  .gk__pity {
    padding: 0 12px;
  }
  .gk__draw {
    flex: 1;
    min-width: 0;
  }
}
.gk .gk__result, .gk .gk__rates, .gk .gk__pity { width: 100%; box-sizing: border-box; }
</style>
