<template>
  <div class="v3-shop">
    <!-- 水墨山水背景 -->
    <div class="bg-scene">
      <div class="cloud cloud-1"></div>
      <div class="cloud cloud-2"></div>
      <div class="mountain"></div>
    </div>

    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">集市</h1>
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
                  :src="skin.image || '/pet-garden/pets/_placeholder.png'"
                  :alt="skin.name"
                  class="skin-image"
                  @error="(e: Event) => (e.target as HTMLImageElement).src = '/pet-garden/pets/_placeholder.png'"
                />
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
.v3-shop {
  position: relative;
  min-height: 100vh;
  padding: 20px;
  font-family: 'Songti SC', 'STSong', 'Noto Serif SC', Georgia, serif;
  color: #1C1C24;
  background: var(--paper);
}

/* 水墨山水背景 */
.bg-scene {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}
.mountain {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 40%;
  background: linear-gradient(to top, rgba(28,28,36,0.06), transparent);
  clip-path: polygon(0% 100%, 10% 60%, 25% 80%, 40% 40%, 55% 70%, 70% 30%, 85% 65%, 100% 45%, 100% 100%);
}
.cloud {
  position: absolute;
  width: 200px;
  height: 60px;
  background: radial-gradient(ellipse, rgba(28,28,36,0.04) 0%, transparent 70%);
  border-radius: 50%;
  animation: drift 30s linear infinite;
}
.cloud-1 { top: 15%; left: -200px; animation-delay: 0s; }
.cloud-2 { top: 30%; left: -200px; animation-delay: 15s; width: 300px; }
@keyframes drift {
  from { transform: translateX(0); }
  to { transform: translateX(calc(100vw + 400px)); }
}

/* 页面标题 */
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  position: relative;
  z-index: 1;
}
.page-title {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 24px;
  letter-spacing: 0.06em;
}
.points-note {
  position: relative;
  margin: 0 0 14px;
  color: #514e47;
  font-size: .875rem;
}

.points-display {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--surface);
  border: 2px solid var(--accent);
  border-radius: 8px;
  padding: 6px 14px;
}
.points-label {
  font-size: 13px;
  color: #8A8577;
}
.points-value {
  font-family: Georgia, serif;
  font-size: 18px;
  font-weight: bold;
  color: var(--accent);
}

/* 标签栏 */
.tab-bar {
  display: flex;
  gap: 0;
  margin-bottom: 16px;
  position: relative;
  z-index: 1;
}
.tab-btn {
  flex: 1;
  padding: 10px 0;
  border: 2px solid var(--accent);
  background: var(--surface);
  color: #4A4A5A;
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 15px;
  font-weight: bold;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: all 0.12s;
}
.tab-btn:first-child {
  border-radius: 8px 0 0 8px;
  border-right: 1px solid var(--accent);
}
.tab-btn:last-child {
  border-radius: 0 8px 8px 0;
  border-left: 1px solid var(--accent);
}
.tab-btn.active {
  background: var(--accent);
  color: white;
  border-color: var(--accent);
}
.tab-btn:hover:not(.active) {
  background: rgba(201,162,39,0.15);
}

/* 卷轴框架 */
.scroll-frame {
  position: relative;
  margin-bottom: 20px;
}
.scroll-top, .scroll-bottom {
  height: 14px;
  background: linear-gradient(to bottom, var(--ink-2), var(--accent), var(--ink-2));
  border-radius: 7px;
  box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
.scroll-body {
  background: var(--surface);
  border-left: 3px solid var(--accent);
  border-right: 3px solid var(--accent);
  padding: 20px;
  min-height: 200px;
}

/* 道具网格 */
.props-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 14px;
}
.prop-card {
  background: var(--paper);
  border: 2px solid rgba(201,162,39,0.4);
  border-radius: 8px;
  padding: 16px 12px;
  text-align: center;
}
.prop-icon { font-size: 32px; margin-bottom: 8px; }
.prop-name {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 15px;
  font-weight: bold;
  margin-bottom: 4px;
}
.prop-desc {
  font-size: 12px;
  color: #4A4A5A;
  margin-bottom: 10px;
  line-height: 1.5;
}
.prop-buy-btn {
  padding: 6px 16px;
  background: var(--accent);
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 13px;
  font-family: 'KaiTi', 'STKaiti', serif;
  cursor: pointer;
  transition: all 0.12s;
}
.prop-buy-btn:hover { filter: brightness(1.1); }
.prop-buy-btn:active { transform: scale(0.97); }

/* 皮肤网格 */
.skin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}
.skin-card {
  background: var(--paper);
  border: 2px solid rgba(201,162,39,0.4);
  border-radius: 10px;
  overflow: hidden;
  transition: all 0.12s;
  position: relative;
}
.skin-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0,0,0,0.1);
  border-color: var(--accent);
}
.skin-card.owned {
  border-color: #7FA88A;
}
.skin-card.equipped {
  border-color: var(--accent);
  border-width: 3px;
  box-shadow: 0 0 0 2px rgba(201,162,39,0.3);
}

/* 皮肤图片 */
.skin-image-wrap {
  height: 160px;
  background: radial-gradient(circle at 50% 60%, rgba(201,162,39,0.08), rgba(242,232,213,0.5));
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
}
.skin-image {
  max-height: 140px;
  max-width: 140px;
  object-fit: contain;
}
.owned-badge, .equipped-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 2px 10px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: bold;
  color: white;
}
.owned-badge {
  background: #7FA88A;
}
.equipped-badge {
  background: var(--accent);
}

/* 皮肤信息 */
.skin-info {
  padding: 10px 12px 6px;
}
.skin-name {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 2px;
}
.skin-theme {
  font-size: 12px;
  color: #8A8577;
  margin-bottom: 6px;
}
.skin-price-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.skin-price {
  font-family: Georgia, serif;
  font-size: 16px;
  font-weight: bold;
  color: var(--accent);
}
.skin-original-price {
  font-family: Georgia, serif;
  font-size: 12px;
  color: #8A8577;
  text-decoration: line-through;
}
.discount-tag {
  padding: 1px 6px;
  background: #C0392B;
  color: white;
  border-radius: 3px;
  font-size: 10px;
  font-weight: bold;
}

/* 操作按钮 */
.skin-action {
  padding: 0 12px 12px;
}
.action-btn {
  display: block;
  width: 100%;
  padding: 8px;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  font-weight: bold;
  font-family: 'KaiTi', 'STKaiti', serif;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: all 0.12s;
}
.action-btn:hover { filter: brightness(1.1); }
.action-btn:active { transform: scale(0.97); }
.action-btn:disabled {
  cursor: default;
  filter: none;
}
.buy-btn {
  background: #C0392B;
  color: white;
}
.equip-btn {
  background: #2E5C8A;
  color: white;
}
.equipped-btn {
  background: rgba(28,28,36,0.08);
  color: #8A8577;
}

/* 空状态 */
.empty-hint, .loading-hint {
  text-align: center;
  padding: 40px 20px;
  font-size: 14px;
  color: #8A8577;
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
.modal-body {
  margin-bottom: 16px;
  line-height: 1.8;
  font-size: 14px;
}
.price-highlight {
  font-family: Georgia, serif;
  font-size: 18px;
  color: #C0392B;
  font-weight: bold;
}
.discount-note {
  font-size: 12px;
  color: #8A8577;
}
.balance-note {
  font-size: 12px;
  color: #8A8577;
  margin-top: 4px;
}
.modal-actions {
  display: flex;
  gap: 10px;
  justify-content: center;
}
.modal-cancel {
  padding: 8px 20px;
  background: transparent;
  border: 2px solid #8A8577;
  border-radius: 6px;
  color: #4A4A5A;
  font-size: 14px;
  cursor: pointer;
  font-family: 'KaiTi', 'STKaiti', serif;
  transition: all 0.12s;
}
.modal-cancel:hover { border-color: #4A4A5A; }
.modal-confirm {
  padding: 8px 20px;
  background: #C0392B;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
  font-family: 'KaiTi', 'STKaiti', serif;
  transition: all 0.12s;
}
.modal-confirm:hover { filter: brightness(1.1); }

@media (max-width: 640px) {
  .skin-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
  .skin-image-wrap { height: 120px; }
  .skin-image { max-height: 100px; }
}
</style>
