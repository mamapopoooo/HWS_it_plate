<template>
  <div class="v3-character">
    <!-- 水墨山水背景 -->
    <div class="bg-scene">
      <div class="cloud cloud-1"></div>
      <div class="cloud cloud-2"></div>
      <div class="mountain"></div>
    </div>

    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">我的角色</h1>
    </div>

    <div v-if="!character" class="loading-state">加载中...</div>

    <div v-else class="char-layout">
      <!-- 左侧：角色形象 -->
      <div class="char-portrait">
        <div class="scroll-frame">
          <div class="scroll-top"></div>
          <div class="scroll-body portrait-body">
            <div class="portrait-frame">
              <div class="portrait-bg" :style="{ background: portraitBg }"></div>
              <div class="portrait-avatar">
                <span class="avatar-char">{{ genderIcon }}</span>
              </div>
              <div class="portrait-skin" v-if="currentSkin">
                <img v-if="!pendingSkinArt.has(currentSkin.id)" :src="currentSkin.image" :alt="currentSkin.name" class="skin-preview" @error="onSkinError" />
                <span v-else class="skin-art-pending">立绘待补</span>
              </div>
            </div>
            <div class="portrait-name">
              <span class="name-text">{{ character.nickname || '无名' }}</span>
              <span class="name-title">{{ character.title || '初修' }}</span>
            </div>
            <div class="portrait-skin-label">
              当前装扮：{{ currentSkinName }}
            </div>
          </div>
          <div class="scroll-bottom"></div>
        </div>
      </div>

      <!-- 右侧：编辑区 -->
      <div class="char-editor">
        <!-- 昵称修改 -->
        <div class="editor-card">
          <div class="scroll-frame">
            <div class="scroll-top"></div>
            <div class="scroll-body">
              <h3 class="card-title">道号</h3>
              <div class="nickname-row">
                <input
                  v-model="newNickname"
                  type="text"
                  class="nickname-input"
                  placeholder="输入新道号..."
                  maxlength="12"
                  @keyup.enter="saveNickname"
                />
                <button class="save-btn" @click="saveNickname" :disabled="!canSaveNickname">
                  改名 ({{ renameCost }}💰)
                </button>
              </div>
              <div class="cost-hint">改名消耗 {{ renameCost }} 积分</div>
            </div>
            <div class="scroll-bottom"></div>
          </div>
        </div>

        <!-- 性别切换 -->
        <div class="editor-card">
          <div class="scroll-frame">
            <div class="scroll-top"></div>
            <div class="scroll-body">
              <h3 class="card-title">性别</h3>
              <div class="gender-row">
                <button
                  :class="['gender-btn', { active: character.gender === 'male' }]"
                  @click="changeGender('male')"
                >♂ 男</button>
                <button
                  :class="['gender-btn', { active: character.gender === 'female' }]"
                  @click="changeGender('female')"
                >♀ 女</button>
              </div>
            </div>
            <div class="scroll-bottom"></div>
          </div>
        </div>

        <!-- 皮肤列表 -->
        <div class="editor-card">
          <div class="scroll-frame">
            <div class="scroll-top"></div>
            <div class="scroll-body">
              <h3 class="card-title">皮肤收藏</h3>
              <div class="skin-grid">
                <div
                  v-for="skin in skins"
                  :key="skin.id"
                  :class="['skin-card', { owned: isOwned(skin.id), equipped: character.current_skin_id === skin.id, unknown: !ownershipKnown && character.current_skin_id !== skin.id }]"
                  @click="handleSkinClick(skin)"
                >
                  <div class="skin-preview-small">
                    <img v-if="!pendingSkinArt.has(skin.id)" :src="skin.image" :alt="skin.name" @error="onSkinError" />
                    <span v-else class="skin-art-pending">立绘待补</span>
                  </div>
                  <div class="skin-info">
                    <span class="skin-name">{{ skin.name }}</span>
                      <span v-if="skin.archived" class="skin-theme">已下架 · 仍可穿戴</span>
                    <span class="skin-theme">{{ skin.theme || '通用' }}</span>
                    <span v-if="character.current_skin_id === skin.id" class="skin-badge equipped">穿戴中</span>
                    <span v-else-if="!ownershipKnown" class="skin-badge unknown">状态未知</span>
                    <span v-else-if="isOwned(skin.id)" class="skin-badge owned">已拥有</span>
                    <span v-else class="skin-badge">前往集市</span>
                  </div>
                </div>
              </div>
              <div v-if="skins.length === 0 && !loadingSkins" class="empty-hint">暂无可用皮肤</div>
              <div v-if="loadingSkins" class="empty-hint">加载中...</div>
            </div>
            <div class="scroll-bottom"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 提示弹窗 -->
    <div v-if="toast" class="toast" :class="toast.type">{{ toast.message }}</div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '@/stores/game'
import { v3Character } from '@/api/v3'
import { ECONOMY } from '@/config/gameConfig'

interface Skin {
  archived?: boolean
  id: string
  name: string
  theme: string
  image: string
  price?: number
  base_price?: number
  category?: string
}

const gameStore = useGameStore()
const router = useRouter()
// These catalogue entries have no shipped PNGs yet. Keep their ownership and labels visible.
const pendingSkinArt = new Set(['skin_season_m', 'skin_season_f', 'skin_graduate_m', 'skin_graduate_f'])

const character = computed(() => gameStore.character)
const skins = ref<Skin[]>([])
const ownedSkinIds = ref<Set<string>>(new Set())
// 拥有关系只能来自鉴权 getShop()；公开 getSkins() 仅作目录，不提供 owned
const ownershipKnown = ref(false)
const newNickname = ref('')
const loadingSkins = ref(false)
const toast = ref<{ message: string; type: 'success' | 'error' } | null>(null)

const renameCost = computed(() => ECONOMY.character?.nicknameChange || 15)
const genderIcon = computed(() => character.value?.gender === 'female' ? '♀' : '♂')
const currentSkin = computed(() => character.value?.currentSkin)
const currentSkinName = computed(() => character.value?.currentSkin?.name || '默认')
const portraitBg = computed(() => {
  const g = character.value?.gender === 'female' ? '#C0392B' : '#2E5C8A'
  return `radial-gradient(circle at 50% 40%, ${g}22, #E8DCC2)`
})

const canSaveNickname = computed(() => {
  return newNickname.value.trim() && newNickname.value.trim() !== character.value?.nickname
})

function isOwned(skinId: string) {
  return ownershipKnown.value && ownedSkinIds.value.has(skinId)
}

function showToast(message: string, type: 'success' | 'error' = 'success') {
  toast.value = { message, type }
  setTimeout(() => { toast.value = null }, 2000)
}

function onSkinError(e: Event) {
  const img = e.target as HTMLImageElement
  img.style.display = 'none'
}

async function saveNickname() {
  if (!canSaveNickname.value) return
  try {
    await gameStore.updateCharacter({ nickname: newNickname.value.trim() })
    showToast('道号已更新')
  } catch (e: any) {
    showToast(e.message || '改名失败', 'error')
  }
}

async function changeGender(gender: string) {
  try {
    await gameStore.updateCharacter({ gender })
    showToast('性别已切换')
  } catch (e: any) {
    showToast(e.message || '操作失败', 'error')
  }
}

async function handleSkinClick(skin: Skin) {
  if (character.value?.current_skin_id === skin.id) return
  // 鉴权拥有关系未校验成功前，禁止穿戴或跳转购买，避免把可见皮肤误判为未拥有
  if (!ownershipKnown.value) {
    showToast('拥有状态未知，暂不可操作', 'error')
    return
  }

  if (isOwned(skin.id)) {
    // 穿戴
    try {
      await v3Character.equipSkin(skin.id)
      await gameStore.loadCharacter()
      showToast('皮肤已穿戴')
    } catch (e: any) {
      showToast(e.message || '穿戴失败', 'error')
    }
  } else {
    router.push({ name: 'student-shop' })
  }
}

async function loadSkins() {
  loadingSkins.value = true
  ownershipKnown.value = false
  skins.value = skins.value.filter(skin => !skin.archived)
  ownedSkinIds.value = new Set()
  try {
    // 公开目录：含上架及 active 的非卖品皮肤；已知限制是其省略 inactive 元数据，接口不改
    const data = await v3Character.getSkins()
    skins.value = data.skins || []
  } catch (e: any) {
    console.error('加载皮肤失败:', e)
  }
  try {
    // 拥有关系必须来自鉴权商店；shape 不合法时保持未知，绝不能退化成“无拥有”
    const shop: any = await v3Character.getShop()
    const rawOwned = shop?.owned
    if (!Array.isArray(rawOwned)) throw new Error('getShop() 未返回 owned 数组')
    const ids = rawOwned.map((s: any) => typeof s === 'string' ? s : s?.id).filter(Boolean)
    if (ids.length !== rawOwned.length) throw new Error('getShop().owned 数据格式异常')
    ownedSkinIds.value = new Set(ids)
    const listed = new Set(skins.value.map(skin => skin.id))
    for (const skin of shop.ownedArchivedSkins || []) {
      if (!ownedSkinIds.value.has(skin.id) || listed.has(skin.id)) continue
      skins.value.push({ ...skin, category: skin.theme, archived: true })
      listed.add(skin.id)
    }
    ownershipKnown.value = true
  } catch (e: any) {
    ownershipKnown.value = false
    console.error('校验皮肤拥有状态失败:', e)
  } finally {
    loadingSkins.value = false
  }
}

onMounted(async () => {
  await gameStore.loadConfig()
  await gameStore.loadCharacter()
  newNickname.value = character.value?.nickname || ''
  await loadSkins()
})
</script>

<style scoped>
.v3-character {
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
  margin-bottom: 16px;
  position: relative;
  z-index: 1;
}
.page-title {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 24px;
  letter-spacing: 0.06em;
}
.loading-state {
  text-align: center;
  padding: 60px;
  color: #8A8577;
  position: relative;
  z-index: 1;
}

/* 布局 */
.char-layout {
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 20px;
  max-width: 900px;
  margin: 0 auto;
  position: relative;
  z-index: 1;
}

/* 卷轴框架 */
.scroll-frame {
  position: relative;
  margin-bottom: 0;
}
.scroll-top, .scroll-bottom {
  height: 12px;
  background: linear-gradient(to bottom, var(--ink-2), var(--accent), var(--ink-2));
  border-radius: 6px;
  box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
.scroll-body {
  background: var(--surface);
  border-left: 3px solid var(--accent);
  border-right: 3px solid var(--accent);
  padding: 20px;
}

/* 左侧形象 */
.char-portrait { position: relative; }
.portrait-body { text-align: center; }
.portrait-frame {
  width: 220px;
  height: 280px;
  border: 3px solid var(--accent);
  border-radius: 12px;
  overflow: hidden;
  position: relative;
  background: var(--paper);
  margin: 0 auto 16px;
}
.portrait-bg {
  position: absolute;
  inset: 0;
}
.portrait-avatar {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.avatar-char {
  font-size: 72px;
  color: #4A4A5A;
  opacity: 0.6;
}
.portrait-skin {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.skin-preview {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.portrait-name {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
}
.name-text {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 22px;
  font-weight: bold;
  letter-spacing: 0.06em;
}
.name-title {
  font-size: 13px;
  color: var(--accent);
}
.portrait-skin-label {
  font-size: 12px;
  color: #8A8577;
}

/* 右侧编辑 */
.char-editor {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.editor-card {
  position: relative;
}
.card-title {
  font-family: 'KaiTi', 'STKaiti', serif;
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 12px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(201,162,39,0.3);
  letter-spacing: 0.06em;
}

/* 昵称 */
.nickname-row {
  display: flex;
  gap: 8px;
}
.nickname-input {
  flex: 1;
  padding: 8px 12px;
  border: 2px solid var(--accent);
  border-radius: 6px;
  background: var(--paper);
  font-size: 15px;
  font-family: 'Songti SC', serif;
  color: #1C1C24;
  outline: none;
  transition: border-color 0.12s;
}
.nickname-input:focus { border-color: #C0392B; }
.save-btn {
  padding: 8px 16px;
  background: #C0392B;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  font-family: 'KaiTi', 'STKaiti', serif;
  cursor: pointer;
  transition: all 0.12s;
  white-space: nowrap;
}
.save-btn:hover:not(:disabled) { filter: brightness(1.1); }
.save-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.cost-hint {
  margin-top: 6px;
  font-size: 12px;
  color: #8A8577;
}

/* 性别 */
.gender-row { display: flex; gap: 8px; }
.gender-btn {
  flex: 1;
  padding: 10px;
  border: 2px solid var(--accent);
  border-radius: 6px;
  background: transparent;
  font-size: 16px;
  font-family: 'KaiTi', 'STKaiti', serif;
  cursor: pointer;
  transition: all 0.15s;
  color: #4A4A5A;
}
.gender-btn:hover { background: rgba(201,162,39,0.1); }
.gender-btn.active {
  background: var(--accent);
  color: white;
  border-color: var(--ink-2);
}

/* 皮肤网格 */
.skin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
}
.skin-card {
  border: 2px solid rgba(201,162,39,0.3);
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.12s;
  background: var(--paper);
}
.skin-card:hover { border-color: var(--accent); transform: translateY(-2px); box-shadow: 0 3px 8px rgba(0,0,0,0.08); }
.skin-card.equipped { border-color: var(--accent); border-width: 3px; box-shadow: 0 0 0 2px rgba(201,162,39,0.2); }
.skin-card.owned { border-color: #7FA88A; }
.skin-preview-small {
  height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(28,28,36,0.03);
}
.skin-preview-small img {
  max-height: 70px;
  max-width: 70px;
  object-fit: contain;
}
.skin-art-pending { font-size: 12px; color: var(--ink-2); }
.skin-info {
  padding: 6px 8px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.skin-name { font-size: 12px; font-weight: bold; }
.skin-theme { font-size: 10px; color: #8A8577; }
.skin-badge {
  font-size: 10px;
  font-weight: bold;
}
.skin-badge.equipped { color: var(--accent); }
.skin-badge.owned { color: #7FA88A; }
.skin-price {
  font-size: 10px;
  color: #C0392B;
  font-family: Georgia, serif;
  font-weight: bold;
}
.empty-hint {
  text-align: center;
  padding: 20px;
  color: #8A8577;
  font-size: 14px;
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

/* Toast */
.toast {
  position: fixed;
  bottom: 30px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 24px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: bold;
  z-index: 200;
  animation: toast-in 0.3s ease;
}
.toast.success { background: #7FA88A; color: white; }
.toast.error { background: #C0392B; color: white; }
@keyframes toast-in {
  from { opacity: 0; transform: translateX(-50%) translateY(10px); }
  to { opacity: 1; transform: translateX(-50%) translateY(0); }
}

@media (max-width: 768px) {
  .char-layout { grid-template-columns: 1fr; }
  .portrait-frame { width: 180px; height: 230px; }
}

.v3-character{min-width:0;width:min(100%,1140px);margin-inline:auto;padding:clamp(16px,3vw,32px);color:var(--ink);background:transparent}
.bg-scene,.scroll-top,.scroll-bottom{display:none}
.page-header{padding:0 0 17px;margin:0 0 17px;border-bottom:1px solid var(--line);text-align:left}
.page-title{margin:0;color:var(--ink);font:clamp(27px,4vw,42px)/1.4 var(--font-title);letter-spacing:.08em;text-shadow:none}
:is(button,a,input,select):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.form-aura{animation:none}}
.char-layout,.char-portrait,.char-editor{min-width:0}
.scroll-body,.editor-card,.modal-content{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
.card-title,.name-text,.modal-title{color:var(--ink);font-family:var(--font-title)}
.portrait-frame{max-width:100%;border-color:var(--line)}
.name-title,.portrait-skin-label,.skin-theme,.cost-hint,.empty-hint{color:var(--ink-2)}
.nickname-input{min-width:0;max-width:100%;color:var(--ink);background:var(--surface);border-color:var(--line)}
.gender-btn,.save-btn,.modal-cancel,.modal-confirm{min-height:44px;border-radius:var(--r-sm);box-shadow:none}
.gender-btn,.modal-cancel{color:var(--ink);background:var(--surface);border-color:var(--line)}
.gender-btn.active,.gender-btn:hover{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}
.save-btn,.modal-confirm{background:var(--accent);color:var(--paper-light);border-color:var(--accent)}
.skin-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,114px),1fr));gap:8px}
.skin-card{min-width:0;border-color:var(--line);background:var(--paper);border-radius:var(--r-md)}
.skin-card:hover{transform:none;box-shadow:var(--sh-paper)}
.skin-card.equipped{border:1px solid var(--accent);box-shadow:0 0 0 1px var(--accent)}
.skin-badge.equipped,.skin-badge.owned{color:var(--accent)}
.skin-name{overflow-wrap:anywhere}
@media(max-width:640px){.nickname-row{flex-wrap:wrap}.modal-content{max-width:calc(100vw - 24px)}}

</style>
