<template>
  <div class="v3-shop gw-paper">
    <!-- 页面标题 -->
    <div class="page-header">
      <div><p class="ink-eyebrow">墨境 · 衣藏</p><h1 class="page-title">角色外观</h1></div>
      <div class="points-display">
        <span class="points-label">积分余额</span>
        <span class="points-value">{{ loading ? "读取中…" : loadFailed ? "暂不可用" : myPoints }}</span>
      </div>
    </div>

    <p class="points-note">商店使用现有积分，不使用学币或 Rank 分。</p>

    <!-- 标签切换 -->
    <div class="tab-bar">
      <button
        :class="['tab-btn', { active: activeTab === 'props' }]"
        @click="activeTab = 'props'"
      >道具</button>
      <button
        :class="['tab-btn', { active: activeTab === 'skins' }]"
        @click="activeTab = 'skins'"
      >皮肤</button>
    </div>

    <!-- 道具标签（预留） -->
    <div v-if="activeTab === 'props'" class="props-section">
      <div class="scroll-frame">
        <div class="scroll-top"></div>
        <div class="scroll-body">
          <div class="props-grid">
            <div class="prop-card" v-for="prop in propItems" :key="prop.id">
              <div class="prop-icon">{{ prop.icon }}</div>
              <div class="prop-name">{{ prop.name }}</div>
              <div class="prop-desc">{{ prop.desc }}</div>
              <button class="prop-buy-btn" @click="buyProp(prop)">
                {{ prop.price }} 积分
              </button>
            </div>
          </div>
          <div v-if="propItems.length === 0" class="empty-hint">
            道具商铺即将开放，敬请期待
          </div>
        </div>
        <div class="scroll-bottom"></div>
      </div>
    </div>

    <!-- 皮肤标签 -->
    <div v-if="activeTab === 'skins'" class="skins-section">
      <div class="scroll-frame">
        <div class="scroll-top"></div>
        <div class="scroll-body">
          <div class="skin-grid">
            <div
              v-for="skin in skins"
              :key="skin.id"
              :class="['skin-card', { owned: isOwned(skin.id), equipped: isEquipped(skin.id) }]"
            >
              <!-- 皮肤图片 -->
              <div class="skin-image-wrap">
                <img
                  v-if="skin.image" :src="skin.image" loading="lazy" decoding="async"
                  :alt="skin.name"
                  class="skin-image"
                  @error="(e: Event) => (e.target as HTMLImageElement).hidden = true"
                />
                <span class="skin-image-fallback">暂无立绘</span>
                <!-- 已拥有角标 -->
                <div v-if="isOwned(skin.id)" class="owned-badge">已拥有</div>
                <!-- 穿戴中角标 -->
                <div v-if="isEquipped(skin.id)" class="equipped-badge">穿戴中</div>
              </div>

              <!-- 皮肤信息 -->
              <div class="skin-info">
                <div class="skin-name">{{ skin.name }}</div>
                <div class="skin-theme">{{ skin.theme || '通用' }}</div>
                <div class="skin-price-row">
                  <span class="skin-price">{{ loading || loadFailed ? "报价待确认" : getDisplayPrice(skin) + " 积分" }}</span>
                  <span v-if="!loading && !loadFailed && skin.price < skin.basePrice" class="skin-original-price">{{ skin.basePrice }}</span>
                  <span v-if="!loading && !loadFailed && skin.price < skin.basePrice" class="discount-tag">G7优惠</span>
                </div>
              </div>

              <!-- 操作按钮 -->
              <div class="skin-action">
                <button
                  v-if="isEquipped(skin.id)"
                  class="action-btn equipped-btn"
                  disabled
                >穿戴中</button>
                <button
                  v-else-if="isOwned(skin.id)"
                  class="action-btn equip-btn"
                  :disabled="busy || !hasCharacter"
                  @click="handleEquip(skin.id)"
                >穿戴</button>
                <button
                  v-else
                  class="action-btn buy-btn"
                  :disabled="loading || loadFailed || busy || !hasCharacter || myPoints < skin.price"
                  @click="handleBuy(skin)"
                >{{ loading || loadFailed ? "暂不可购买" : myPoints < skin.price ? "积分余额不足" : "购买" }}</button>
              </div>
            </div>
          </div>

          <div v-if="skins.length === 0 && !loading && !loadFailed" class="empty-hint">
            暂无皮肤上架
          </div>
          <div v-if="loading" class="loading-hint">
            加载中...
          </div>
        </div>
        <div class="scroll-bottom"></div>
      </div>
    </div>

    <p class="shop-feedback" role="status" v-if="feedback">{{ feedback }}</p>
    <button v-if="loadFailed" @click="loadSkins" :disabled="busy || loading">重新加载</button>

    <!-- 购买确认弹窗 -->
    <div v-if="confirmSkin" class="modal-overlay" @click="!busy && (confirmSkin = null)">
      <div class="modal-content" @click.stop>
        <div class="modal-title">确认购买</div>
        <div class="modal-body">
          <p>确定花费 <strong class="price-highlight">{{ getDisplayPrice(confirmSkin) }}</strong> 积分
            <span v-if="confirmSkin.price < confirmSkin.basePrice" class="discount-note">（G7优惠价）</span>
            购买「{{ confirmSkin.name }}」？
          </p>
          <p class="balance-note">当前积分余额：{{ myPoints }} 积分</p>
        </div>
        <div class="modal-actions">
          <button class="modal-cancel" :disabled="busy" @click="confirmSkin = null">取消</button>
          <button class="modal-confirm" :disabled="busy" @click="doBuySkin">{{ busy ? "处理中…" : "确认购买" }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { useAuthStore } from '@/stores/auth'
import { v3Character, type CharacterShopSkin as Skin } from '@/api/v3'

const gameStore = useGameStore()
const authStore = useAuthStore()
const activeTab = ref<'props' | 'skins'>('skins')
const skins = ref<Skin[]>([])
const loading = ref(true)
const busy = ref(false)
const feedback = ref('')
const loadFailed = ref(false)
const hasCharacter = ref(false)
const confirmSkin = ref<Skin | null>(null)
const ownedSkinIds = ref<string[]>([])
const equippedSkinId = ref('')
const myPoints = ref(0)
const propItems = ref<Array<{ id: string; name: string; icon: string; desc: string; price: number }>>([])

const getDisplayPrice = (skin: Skin) => skin.price
const isOwned = (id: string) => ownedSkinIds.value.includes(id)
const isEquipped = (id: string) => equippedSkinId.value === id
const messageOf = (e: unknown) => e instanceof Error ? e.message : '暂时无法连接服务器'

function sessionSnapshot() {
  let account = ''
  try { account = JSON.parse(localStorage.getItem('user') || 'null')?.id ?? '' } catch {}
  return [account, localStorage.getItem('token')] as const
}
let viewSession = sessionSnapshot()
let generation = 0
let closed = false
const sameSession = (a: ReturnType<typeof sessionSnapshot>, b: ReturnType<typeof sessionSnapshot>) => a[0] === b[0] && a[1] === b[1]
function clearSession() {
  viewSession = sessionSnapshot()
  generation++
  skins.value = []
  ownedSkinIds.value = []
  equippedSkinId.value = ''
  confirmSkin.value = null
  myPoints.value = 0
  hasCharacter.value = false
  busy.value = false
  loading.value = false
  loadFailed.value = true
  feedback.value = '账号已切换，请重新加载商店。'
}
function checkSession() {
  if (closed) return false
  if (!sameSession(viewSession, sessionSnapshot())) { clearSession(); return false }
  return true
}
const stillCurrent = (started: number) => checkSession() && started === generation
function onShopStorage(event: StorageEvent) {
  if (event.key === 'token' || event.key === 'user' || event.key === null) checkSession()
}
watch(() => authStore.user?.id, checkSession)

async function loadSkins() {
  if (closed) return
  checkSession()
  const started = generation
  if (loadFailed.value) feedback.value = ''
  loading.value = true
  loadFailed.value = false
  try {
    const data = await v3Character.getShop()
    if (!stillCurrent(started)) return
    skins.value = data.skins
    ownedSkinIds.value = [...data.owned]
    equippedSkinId.value = data.equippedSkinId
    myPoints.value = data.balance
    hasCharacter.value = data.hasCharacter
    if (!hasCharacter.value) feedback.value = '请先创建角色后购买皮肤'
  } catch (e) {
    if (!stillCurrent(started)) return
    loadFailed.value = true
    hasCharacter.value = false
    feedback.value = '未能刷新商店：' + messageOf(e)
  } finally {
    if (stillCurrent(started)) loading.value = false
  }
}

function handleBuy(skin: Skin) {
  if (!checkSession()) return
  if (loading.value || loadFailed.value || busy.value || !hasCharacter.value || myPoints.value < skin.price) return
  confirmSkin.value = skin
}

async function doBuySkin() {
  const skin = confirmSkin.value
  if (!checkSession() || !skin || busy.value) return
  const started = generation
  busy.value = true
  try {
    const result = await v3Character.buySkin(skin.id, skin.price)
    if (!stillCurrent(started)) return
    myPoints.value = result.newPoints
    if (!isOwned(skin.id)) ownedSkinIds.value.push(skin.id)
    feedback.value = '已购买「' + skin.name + '」'
    void authStore.refreshUser().catch(() => {})
  } catch (e) {
    if (!stillCurrent(started)) return
    feedback.value = messageOf(e) + '。请按刷新后的余额和拥有状态核对。'
  } finally {
    if (stillCurrent(started)) {
      confirmSkin.value = null
      await loadSkins()
      if (stillCurrent(started)) busy.value = false
    }
  }
}

async function handleEquip(skinId: string) {
  if (!checkSession() || busy.value || !hasCharacter.value || !isOwned(skinId)) return
  const started = generation
  busy.value = true
  try {
    await v3Character.equipSkin(skinId)
    if (!stillCurrent(started)) return
    equippedSkinId.value = skinId
    feedback.value = '穿戴成功'
    void gameStore.loadCharacter().catch(() => {})
  } catch (e) {
    if (!stillCurrent(started)) return
    feedback.value = '未能穿戴：' + messageOf(e)
  } finally {
    if (stillCurrent(started)) {
      await loadSkins()
      if (stillCurrent(started)) busy.value = false
    }
  }
}

function buyProp(_prop: unknown) {
  feedback.value = '道具商铺尚未开放'
}

onMounted(() => { window.addEventListener('storage', onShopStorage); void loadSkins() })
onUnmounted(() => { closed = true; generation++; window.removeEventListener('storage', onShopStorage) })
</script>


<style scoped>
:is(.sp,.v3-shop){--market-pad:clamp(14px,4vw,46px);box-sizing:border-box;width:min(1240px,100%);margin:auto;padding:clamp(20px,4vw,52px) var(--market-pad);color:var(--ink);font-family:var(--font-body)}
:is(.sp__head,.page-header){display:flex;align-items:flex-end;justify-content:space-between;gap:18px;flex-wrap:wrap;padding:0 0 24px;border-bottom:1px solid var(--line);margin-bottom:20px}
:is(h1,.page-title){font:clamp(32px,5vw,55px)/1.2 var(--font-title);letter-spacing:.12em;margin:0;color:var(--ink)}
h2{font:clamp(20px,3vw,26px) var(--font-title);margin:.15em 0 .55em;color:var(--ink)}
:is(.sp__wallet,.points-display){display:flex;align-items:center;gap:8px;padding:9px 13px;border:1px solid var(--line);background:var(--surface);border-radius:var(--r-sm);color:var(--ink-2);overflow-wrap:anywhere}
:is(.sp__wallet b,.points-value){font-size:1.18rem;color:var(--accent);font-variant-numeric:tabular-nums}
button{font:inherit;min-height:44px;padding:8px 13px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);color:var(--ink);cursor:pointer}
button:hover:not(:disabled){border-color:var(--accent);background:var(--accent-soft)}
button:disabled{opacity:.6;cursor:not-allowed}
:is(.sp__tabs,.tab-bar){display:flex;flex-wrap:wrap;gap:8px;padding:0 0 12px;margin:18px 0 14px;border-bottom:1px solid var(--line)}
:is(.sp__tabs .is-on,.tab-btn.active,.market-buy,.buy-btn,.modal-confirm){background:var(--accent);border-color:var(--accent);color:var(--surface)}
:is(.market-buy,.buy-btn,.modal-confirm):hover:not(:disabled){background:var(--ink);color:var(--surface)}
:is(.sp__grid,.skin-grid,.props-grid){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:14px}
:is(.goods,.skin-card,.prop-card,.sp__catalog){padding:clamp(12px,2vw,20px);min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
:is(.sp__notice,.points-note,.empty-hint,.loading-hint,.skin-theme,.skin-original-price){color:var(--ink-2)}
:is(.goods__desc,.sp__notice,.points-note,.shop-feedback){overflow-wrap:anywhere}
@media(max-width:500px){:is(.sp__head,.page-header){align-items:flex-start;gap:10px;padding-bottom:16px}:is(.sp__wallet,.points-display){margin-right:auto}:is(.sp__grid,.skin-grid,.props-grid){grid-template-columns:1fr}}

.v3-shop{min-height:100%}.page-header h1{flex-basis:auto}.scroll-body{min-height:100px}.skin-card,.prop-card{display:grid;align-content:start;gap:12px}.skin-image-wrap{position:relative;display:grid;place-items:center;min-height:140px;background:var(--paper-2);border-radius:var(--r-sm);overflow:hidden}.skin-image{display:block;width:100%;height:clamp(154px,18vw,220px);object-fit:contain}.skin-card.equipped{border-color:var(--accent)}.skin-name,.prop-name,.modal-title{font:22px var(--font-title)}.skin-price-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.skin-price{font-weight:600}.skin-original-price{text-decoration:line-through}.discount-tag,.discount-note,.price-highlight{color:var(--seal)}.owned-badge,.equipped-badge{position:absolute;top:8px;right:8px;color:var(--accent);background:var(--surface);padding:3px 8px;border:1px solid var(--line);border-radius:var(--r-sm)}.equipped-badge{background:var(--accent);color:var(--surface)}.skin-action button{width:100%}.empty-hint,.loading-hint,.shop-feedback{padding:15px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md)}.modal-overlay{position:fixed;inset:0;z-index:50;background:#1b302980;display:grid;place-items:center;padding:16px}.modal-content{width:min(100%,420px);max-height:90dvh;overflow:auto;background:var(--surface);padding:clamp(16px,4vw,30px);border-radius:var(--r-md);border:1px solid var(--line);box-shadow:var(--sh-lift)}.modal-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.skin-image-fallback{color:var(--ink-2)} .skin-image[hidden]{display:none} .skin-image:not([hidden]) + .skin-image-fallback{display:none}
</style>
