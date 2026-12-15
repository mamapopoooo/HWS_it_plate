<template>
  <div class="v3-pets">
    <div class="page-header">
      <div>
        <h1 class="page-title">我的灵宠</h1>
        <router-link to="/collection" class="empty-link">查看灵宠图鉴</router-link>
      </div>
      <div v-if="inventoryState === 'ready' && gameStore.myPets.length" class="filter-bar">
        <button
          v-for="t in tierFilters"
          :key="t.value ?? 'all'"
          :class="['filter-btn', { active: currentFilter === t.value }]"
          @click="currentFilter = t.value"
        >{{ t.label }}</button>
      </div>
    </div>

    <!-- 战力总览 -->
    <div v-if="inventoryState === 'ready' && selectedTeam.length" class="power-summary">
      <span>已选阵容战力</span>
      <span class="power-value">{{ totalPower }}</span>
    </div>

    <!-- 宠物列表 -->
    <div v-if="inventoryState === 'ready' && filteredPets.length" class="pet-grid">
      <div
        v-for="pet in filteredPets"
        :key="pet.id"
        :class="['pet-card', { selected: selectedTeam.includes(pet.id) }]"
        @click="toggleTeamSelect(pet.id)"
      >
        <!-- 品阶角标 -->
        <div class="tier-badge" :style="{ background: getTierColor(pet.tier) }">
          {{ getTierName(pet.tier) }}
        </div>

        <!-- 宠物图片区 -->
        <div class="pet-image-wrap" :style="{ background: getTrigramBg(pet.element) }">
          <img
            :key="getPetImage(pet)"
            v-if="getPetImage(pet)"
            :src="getPetImage(pet)"
            :alt="pet.template_name"
            class="pet-image"
            @error="onImageError($event, pet)"
          />
          <span v-else class="pet-image pet-image--glyph">{{ getTrigramGlyph(pet.element) }}</span>
          <!-- 形态光效 -->
          <span v-if="imgState[imgKey(pet)] === 'form1'" class="art-note">当前形态暂无立绘，显示初相预览</span>
          <span v-else-if="imgState[imgKey(pet)] === 'failed'" class="art-note">立绘暂缺</span>
          <div v-if="pet.form > 1 && !imgState[imgKey(pet)]" class="form-aura" :class="'form-' + pet.form"></div>
        </div>

        <!-- 信息区 -->
        <div class="pet-info">
          <div class="pet-name-row">
            <span class="pet-name">{{ pet.template_name }}</span>
            <span class="pet-pinyin">{{ getPinyin(pet.template_id) }}</span>
          </div>
          <div class="pet-meta-row">
            <span class="trigram-tag" :style="{ background: getTrigramColor(pet.element) }">
              {{ getTrigramGlyph(pet.element) }} {{ getTrigramName(pet.element) }}
            </span>
            <span class="form-tag">{{ getFormName(pet.form) }}</span>
            <span class="level-tag">Lv.{{ pet.level }}</span>
          </div>
          <div class="pet-stats">
            <span class="stat-power">⚡ {{ pet.power }}</span>
            <span class="stat-awaken">
              旧版觉醒 {{ pet.awakening_level }}<template v-if="pet.awakenCap != null">/{{ pet.awakenCap }}</template>
            </span>
          </div>
        </div>

        <button type="button" class="filter-btn" @click.stop="openWardrobe(pet.id)">外观</button>

        <!-- 觉醒按钮 -->
        <button
          v-if="pet.awakenCap == null || pet.awakening_level < pet.awakenCap"
          class="awaken-btn"
          @click.stop="reviewAwaken(pet)"
        >
          {{ pet.awakenQuote ? `查看旧版觉醒（${pet.awakenQuote.pointsCost} 旧积分 + ${pet.awakenQuote.fragmentCost} 碎片）` : '旧版觉醒 · 报价待确认' }}
        </button>
        <div v-else class="max-awaken-label">已满觉</div>

        <!-- 选中指示 -->
        <div v-if="selectedTeam.includes(pet.id)" class="selected-mark">✓</div>
      </div>
    </div>

    <div v-else class="empty-state">
      <div class="empty-icon" aria-hidden="true">🐾</div>
      <div v-if="inventoryState === 'loading'" class="empty-text" role="status">正在读取我的灵宠…</div>
      <template v-else-if="inventoryState === 'error'">
        <div class="empty-text" role="status">暂时无法读取灵宠持有情况。</div>
        <button class="filter-btn" type="button" @click="loadInventory">重试</button>
      </template>
      <template v-else-if="!gameStore.myPets.length">
        <div class="empty-text" role="status">还没有自己的灵宠。图鉴中可以查看灵宠资料，不代表已拥有。</div>
        <router-link to="/student/battle" class="empty-link">查看阵容准备</router-link>
      </template>
      <template v-else>
        <div class="empty-text" role="status">这一品阶暂无已持有灵宠。</div>
        <button class="filter-btn" type="button" @click="currentFilter = null">清除筛选</button>
      </template>
    </div>

    <div v-if="wardrobePet" class="modal-overlay" @click="closeWardrobe">
      <div class="modal-content" role="dialog" aria-label="灵宠外观" @click.stop>
        <div class="modal-title">{{ wardrobePet.template_name }} · 外观</div>
        <div class="modal-body">
          <p>这里只确认穿戴记录。当前立绘和战斗轮廓不随此外观切换。</p>
          <p v-if="wardrobeState === 'loading'" role="status">正在读取已拥有外观…</p>
          <template v-else-if="wardrobeState === 'error'">
            <p role="status">暂时无法读取外观。</p>
            <button type="button" class="filter-btn" @click="openWardrobe(wardrobePet.id)">重试</button>
          </template>
          <template v-else-if="wardrobeData">
            <p>当前穿戴：{{ wardrobeData.skins.find(s => s.ownedSkinId === wardrobeData?.equippedSkinId)?.name ?? (wardrobeData.equippedSkinId ? '既有外观（资料暂缺）' : '未穿戴') }}</p>
            <p v-if="!wardrobeData.skins.length" role="status">这只灵宠暂无可用外观。</p>
            <button v-for="skin in wardrobeData.skins" :key="skin.ownedSkinId" type="button" class="filter-btn"
              :disabled="wardrobeSaving || skin.ownedSkinId === wardrobeData.equippedSkinId" @click="equipWardrobe(skin.ownedSkinId)">
              {{ skin.name }} · {{ skin.ownedSkinId === wardrobeData.equippedSkinId ? '穿戴中' : '穿戴' }}
            </button>
          </template>
          <p v-if="wardrobeNotice" role="status">{{ wardrobeNotice }}</p>
        </div>
        <button type="button" class="modal-close" @click="closeWardrobe">关闭</button>
      </div>
    </div>



    <div v-if="awakenReview" class="modal-overlay" @click="closeReview">
      <div class="modal-content" role="dialog" aria-label="旧版觉醒费用" @click.stop>
        <div class="modal-title">旧版觉醒费用</div>
        <div class="modal-body">
          <p>使用旧积分和该品阶碎片，不使用学币或 Rank 分，不是 PvE 进阶。</p>
          <template v-if="awakenReview.quote">
            <p>{{ getFormName(awakenReview.quote.form) }} → {{ getFormName(awakenReview.quote.nextForm) }}（宠物 Lv. 不变）</p>
            <p>{{ awakenReview.quote.pointsCost }} 旧积分 + {{ awakenReview.quote.fragmentCost }} 同品阶碎片</p>
            <p>确认前会再次核对，若费用或觉醒阶段已变，不扣款，需重新确认。</p>
          </template>
          <p v-if="awakenNotice" role="status">{{ awakenNotice }}</p>
        </div>
        <button v-if="awakenReview.quote" class="modal-close" :disabled="awakenBusy" @click="confirmAwaken">确认旧版觉醒</button>
        <button v-else class="filter-btn" :disabled="awakenBusy" @click="refreshQuote">重查报价</button>
        <button class="filter-btn" :disabled="awakenBusy" @click="closeReview">返回</button>
      </div>
    </div>

    <!-- 觉醒结果弹窗 -->
    <div v-if="awakenResult" class="modal-overlay" @click="awakenResult = null">
      <div class="modal-content" @click.stop>
        <div class="modal-title">觉醒成功</div>
        <div class="modal-body">
          <p>形态变为：<strong>{{ awakenResult.formName }}</strong></p>
          <p v-if="awakenResult.formChanged" class="form-change">🎉 形态进化！</p>
          <p>消耗：{{ awakenResult.cost }} 旧积分 + {{ awakenResult.fragmentCost }} 同品阶碎片</p>
        </div>
        <button class="modal-close" @click="awakenResult = null">确认</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, reactive, watch, onUnmounted } from 'vue'
import { useGameStore, type V3PlayerPet, type V3AwakenQuote } from '@/stores/game'
import { getTier, getTrigram, tierName, formName, FORM_NAMES } from '@/config/gameConfig'
import { getPetImageUrl, v3Pets } from '@/api/v3'
import { formForState, nextImgState, type ImgState } from '@/utils/petImageFallback'

import { request } from '@/api/index'
import { usePetWardrobe, type PetWardrobe } from './usePetWardrobe'

const gameStore = useGameStore()
const {petId: wardrobePetId,data:wardrobeData,state:wardrobeState,saving:wardrobeSaving,notice:wardrobeNotice,open:openWardrobe,close:closeWardrobe,equip:equipWardrobe}=usePetWardrobe({
  read:id=>request<PetWardrobe>('/api/v2/pets/'+encodeURIComponent(id)+'/skins'),
  equip:(id,ownedSkinId)=>request<{success:boolean}>('/api/v2/pets/'+encodeURIComponent(id)+'/equip-skin',{method:'POST',body:JSON.stringify({skinId:ownedSkinId})}),
  reload:()=>gameStore.loadMyPets()
})
const wardrobePet=computed(()=>gameStore.myPets.find(p=>p.id===wardrobePetId.value))
watch(wardrobePet,pet=>{if(!pet)closeWardrobe()})
onUnmounted(closeWardrobe)

const currentFilter = ref<number | null>(null)
const inventoryState = ref<'loading' | 'ready' | 'error'>('loading')
const selectedTeam = ref<string[]>([])
const awakenResult = ref<{ formName:string; formChanged:boolean; cost:number; fragmentCost:number } | null>(null)
const awakenReview = ref<{ id:string; quote:V3AwakenQuote | null } | null>(null)
const awakenNotice = ref('')
const awakenBusy = ref(false)

const tierFilters = computed(() => {
  const filters: { value: number | null; label: string; color: string }[] = [{ value: null, label: '全部', color: '#8A8577' }]
  for (const t of gameStore.tiers) {
    if (t.is_gacha || t.tier <= 4) {
      filters.push({ value: t.tier, label: t.name, color: t.bezel_color })
    }
  }
  return filters
})

const filteredPets = computed(() => {
  if (currentFilter.value === null) return gameStore.myPets
  return gameStore.myPets.filter(p => p.tier === currentFilter.value)
})

const totalPower = computed(() => {
  return gameStore.myPets
    .filter(p => selectedTeam.value.includes(p.id))
    .reduce((sum, p) => sum + (p.power || 0), 0)
})

function getTierName(tier: number) { return tierName(tier) }
function getTierColor(tier: number) { return getTier(tier)?.bezelColor || '#8A8577' }
function getTrigramName(code: string) { return getTrigram(code)?.name || code }
function getTrigramColor(code: string) { return getTrigram(code)?.color || '#8A8577' }
function getTrigramGlyph(code: string) { return getTrigram(code)?.symbol || '☰' }
function getTrigramBg(code: string) {
  const c = getTrigram(code)?.color || '#8A8577'
  return `radial-gradient(circle at 50% 60%, ${c}22, ${c}08)`
}
function getFormName(form: number) { return FORM_NAMES[form - 1] || `第${form}相` }
function getPinyin(templateId: string) {
  // 从 gameConfig 的 PETS 中查找
  const pet = (window as any).__PETS__?.find?.((p: any) => p.id === templateId)
  return pet?.pinyin || ''
}

const imgState = reactive<Record<string, ImgState>>({})
const imgKey = (pet: V3PlayerPet) => `${pet.id}:${pet.form}`

function getPetImage(pet: V3PlayerPet): string {
  const state = imgState[imgKey(pet)] ?? 'form'
  const form = formForState(state, { form: pet.form })
  if (form === 0) return ''
  return getPetImageUrl(pet.template_id, form, pet.formImages)
}

function onImageError(_e: Event, pet: V3PlayerPet) {
  const key = imgKey(pet)
  imgState[key] = nextImgState(imgState[key] ?? 'form', { form: pet.form })
}

/** 换宠 / 换形态后键会变，清掉失效状态，避免旧 key 无限增长 */
watch(
  () => gameStore.myPets.map((p) => `${p.id}:${p.form}`).join('|'),
  () => {
    const alive = new Set(gameStore.myPets.map((p) => `${p.id}:${p.form}`))
    for (const key of Object.keys(imgState)) {
      if (!alive.has(key)) delete imgState[key]
    }
  },
)

function toggleTeamSelect(petId: string) {
  const idx = selectedTeam.value.indexOf(petId)
  if (idx >= 0) {
    selectedTeam.value.splice(idx, 1)
  } else if (selectedTeam.value.length < 4) {
    selectedTeam.value.push(petId)
  }
}

function reviewAwaken(pet: V3PlayerPet) {
  awakenReview.value = { id:pet.id, quote:pet.awakenQuote ?? null }
  awakenNotice.value = pet.awakenQuote ? '' : '暂时无法确认费用，未提交觉醒。'
}
function closeReview() {
  if (!awakenBusy.value) awakenReview.value = null
}
function sameQuote(a: V3AwakenQuote | null, b: V3AwakenQuote) {
  return a && a.price===b.price && a.pointsCost===b.pointsCost && a.fragmentCost===b.fragmentCost &&
    a.fromAwakening===b.fromAwakening && a.form===b.form && a.nextForm===b.nextForm
}
async function checkAwaken(submit: boolean) {
  if (!awakenReview.value || awakenBusy.value) return
  const { id, quote } = awakenReview.value
  awakenBusy.value = true
  awakenNotice.value = ''
  try {
    const { pets } = await v3Pets.getMyPets(true)
    const latest = Array.isArray(pets) ? pets.find((pet: V3PlayerPet) => pet.id===id)?.awakenQuote ?? null : null
    if (Array.isArray(pets)) gameStore.myPets = pets
    if (!latest) {
      awakenReview.value = { id, quote:null }
      awakenNotice.value = '暂时无法确认费用，未提交觉醒。'
      return
    }
    awakenReview.value = { id, quote:latest }
    if (!submit || !sameQuote(quote, latest)) {
      awakenNotice.value = '请核对当前费用，尚未提交觉醒。'
      return
    }
    const { pointsCost, fragmentCost, fromAwakening, form } = latest
    const data = await v3Pets.awakenPet(id, { pointsCost, fragmentCost, fromAwakening, form })
    awakenReview.value = null
    awakenResult.value = {
      formName:formName(data.form), formChanged:data.formChanged, cost:data.cost, fragmentCost:data.fragmentCost,
    }
    await loadInventory()
  } catch (error) {
    awakenNotice.value = error instanceof Error ? error.message : '暂时无法确认费用或结果。'
    if (awakenReview.value) awakenReview.value.quote = null
  } finally { awakenBusy.value = false }
}
function refreshQuote() { void checkAwaken(false) }
function confirmAwaken() { void checkAwaken(true) }

async function loadInventory() {
  inventoryState.value = 'loading'
  try {
    const { pets } = await v3Pets.getMyPets(true)
    if (!Array.isArray(pets) || !pets.every(pet => typeof pet?.id === 'string' && typeof pet.template_id === 'string')) {
      throw new Error('Unable to confirm inventory')
    }
    gameStore.myPets = pets
    inventoryState.value = 'ready'
  } catch {
    inventoryState.value = 'error'
  }
}
onMounted(() => {
  void gameStore.loadConfig().catch(() => { /* Filtering config does not determine ownership. */ })
  void loadInventory()
})
</script>

<style scoped>
.v3-pets {
  min-height: 100vh;
  padding: 20px;
  background: var(--paper);
  font-family: 'Songti SC', 'STSong', serif;
  color: #1C1C24;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.page-title {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 24px;
  letter-spacing: 0.06em;
}
.filter-bar { display: flex; gap: 6px; flex-wrap: wrap; }
.filter-btn {
  padding: 4px 12px;
  border: 2px solid #8A8577;
  border-radius: 4px;
  background: transparent;
  color: #4A4A5A;
  font-size: 13px;
  cursor: pointer;
  font-family: 'KaiTi', 'STKaiti', serif;
  transition: all 0.12s;
}
.filter-btn:hover { border-color: #C0392B; color: #C0392B; }
.filter-btn.active { color: white; }

.power-summary {
  background: var(--surface);
  border: 2px solid var(--accent);
  border-radius: 8px;
  padding: 10px 16px;
  margin-bottom: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
}
.power-value {
  font-family: Georgia, serif;
  font-size: 20px;
  font-weight: bold;
  color: var(--accent);
}

.pet-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 14px;
}
.pet-card {
  background: var(--surface);
  border: 2px solid;
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.12s;
  position: relative;
}
.pet-card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
.pet-card.selected { border-width: 3px; box-shadow: 0 0 0 2px var(--accent); }

.tier-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: 3px;
  color: white;
  font-size: 11px;
  font-weight: bold;
  z-index: 2;
}

.pet-image-wrap {
  height: 140px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
}
.art-note { position:absolute; bottom:3px; z-index:2; font-size:11px; background:var(--surface); padding:2px 5px; }
.pet-image--glyph {
  display: grid;
  place-items: center;
  font-family: var(--font-title);
  font-size: 34px;
  color: var(--ink-3);
}
.pet-image {
  max-height: 120px;
  max-width: 120px;
  object-fit: contain;
  position: relative;
  z-index: 1;
  animation: float 4.2s ease-in-out infinite;
}
@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.form-aura {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  opacity: 0.3;
  animation: rotate 48s linear infinite;
}
.form-2 { background: radial-gradient(circle, rgba(201,162,39,0.3), transparent 70%); }
.form-3 { background: radial-gradient(circle, rgba(192,57,43,0.3), transparent 70%); }
@keyframes rotate { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

.pet-info { padding: 10px 12px; }
.pet-name-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 4px;
}
.pet-name {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 16px;
  font-weight: bold;
}
.pet-pinyin {
  font-size: 11px;
  color: #8A8577;
}
.pet-meta-row {
  display: flex;
  gap: 4px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}
.trigram-tag {
  padding: 1px 6px;
  border-radius: 3px;
  color: white;
  font-size: 11px;
  font-weight: bold;
}
.form-tag {
  padding: 1px 6px;
  border: 1px solid var(--accent);
  border-radius: 3px;
  font-size: 11px;
  color: var(--accent);
}
.level-tag {
  padding: 1px 6px;
  background: rgba(28,28,36,0.08);
  border-radius: 3px;
  font-size: 11px;
  color: #4A4A5A;
}
.pet-stats {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #4A4A5A;
}
.stat-power {
  font-family: Georgia, serif;
  font-weight: bold;
  color: var(--accent);
}

.awaken-btn {
  display: block;
  width: calc(100% - 24px);
  margin: 0 12px 12px;
  padding: 6px;
  border: none;
  border-radius: 6px;
  color: white;
  font-size: 13px;
  font-weight: bold;
  cursor: pointer;
  font-family: 'KaiTi', 'STKaiti', serif;
  letter-spacing: 0.06em;
  transition: all 0.12s;
}
.awaken-btn:hover { filter: brightness(1.1); }
.awaken-btn:active { transform: scale(0.97); }

.max-awaken-label {
  text-align: center;
  padding: 6px;
  font-size: 12px;
  color: #8A8577;
}

.selected-mark {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  background: var(--accent);
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: bold;
  font-size: 14px;
  z-index: 2;
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
}
.empty-icon { font-size: 48px; margin-bottom: 12px; }
.empty-text { font-size: 16px; color: #8A8577; margin-bottom: 16px; }
.empty-link {
  color: #C0392B;
  text-decoration: none;
  font-weight: bold;
}

/* 弹窗 */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(28,28,36,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}
.modal-content {
  background: var(--surface);
  border: 3px solid var(--accent);
  border-radius: 12px;
  padding: 24px;
  min-width: 280px;
  text-align: center;
}
.modal-title {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 20px;
  font-weight: bold;
  color: var(--accent);
  margin-bottom: 16px;
}
.modal-body { margin-bottom: 16px; line-height: 1.8; }
.form-change { color: #C0392B; font-weight: bold; font-size: 16px; }
.modal-close {
  padding: 8px 24px;
  background: #C0392B;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
  font-family: 'KaiTi', 'STKaiti', serif;
}
.modal-close:hover { filter: brightness(1.1); }

.v3-pets{min-width:0;width:min(100%,1140px);margin-inline:auto;padding:clamp(16px,3vw,32px);color:var(--ink);background:transparent}
.bg-scene,.scroll-top,.scroll-bottom{display:none}
.page-header{padding:0 0 17px;margin:0 0 17px;border-bottom:1px solid var(--line);text-align:left}
.page-title{margin:0;color:var(--ink);font:clamp(27px,4vw,42px)/1.4 var(--font-title);letter-spacing:.08em;text-shadow:none}
:is(button,a,input,select):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.form-aura{animation:none}}
.page-header{gap:10px;flex-wrap:wrap}
.filter-bar{gap:8px}.filter-btn,.awaken-btn,.modal-close,.empty-link{min-height:42px;border-radius:var(--r-sm)}
.filter-btn,.empty-link{color:var(--accent);background:var(--surface);border-color:var(--line)}
.filter-btn:hover,.filter-btn.active{color:var(--accent);background:var(--accent-soft);border-color:var(--accent)}
.pet-grid{gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,160px),1fr))}
.pet-card,.empty-state,.modal-content{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
.pet-card:hover{border-color:var(--accent);transform:none;box-shadow:var(--sh-paper)}
.pet-card.selected{border:1px solid var(--accent);box-shadow:0 0 0 1px var(--accent)}
.pet-image-wrap{border-color:var(--line)}.pet-image--glyph{color:var(--ink-2)}
.pet-name{color:var(--ink);font-family:var(--font-title);overflow-wrap:anywhere}
.pet-pinyin,.art-note,.empty-text{color:var(--ink-2)}
.art-note{border:1px solid var(--line);border-radius:var(--r-sm)}
.power-summary{background:var(--accent-soft);color:var(--ink);border-color:var(--line)}
.stat-power,.power-value,.selected-mark{color:var(--accent)}
.modal-title{font:1.4rem var(--font-title);color:var(--ink)}
.awaken-btn,.modal-close{background:var(--accent);color:var(--paper-light);border-color:var(--accent);box-shadow:none}
@media(max-width:420px){.pet-info{padding:8px}.pet-meta-row,.pet-name-row,.pet-stats{flex-wrap:wrap}.pet-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,143px),1fr))}}

</style>
