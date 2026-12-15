<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { SHOP_CATEGORIES, SHOP_ITEMS, itemPrice } from '@/config/contentConfig'
import { fetchProfile } from '@/api/adapter'

import { api } from '@/api/index'

type Sellable = { id: string; name: string; price: number }
type Order = { itemId: string; orderId: string; expectedPrice: number }
const sellable = ref<Sellable[]>([])
const previewItems = ref<Pick<Sellable, 'id' | 'name'>[]>([])
const pending = ref<Order | null>(null)
const submitting = ref(false)
const purchaseNotice = ref('')
const accountId = ref('')
const storeKey = () => 'pet-garden-item-order:' + accountId.value
const currentAccount = () => { try { return JSON.parse(localStorage.getItem('user') || 'null')?.id ?? '' } catch { return '' } }
async function refreshCatalog() {
  wallet.value = null
  const catalog = await api.getPurchaseCatalog()
  if (!Number.isSafeInteger(catalog.balance) || catalog.balance < 0) throw new Error('Invalid balance')
  if (!catalog.accountId || currentAccount() !== catalog.accountId) throw new Error('Account changed')
  accountId.value = catalog.accountId
  sellable.value = catalog.items
  previewItems.value = catalog.previewItems ?? []
  wallet.value = catalog.balance
}
async function restoreCatalog() {
  try {
    await refreshCatalog()
    const saved = localStorage.getItem(storeKey())
    if (saved) {
      try {
        const order = JSON.parse(saved)
        if (typeof order.itemId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(order.orderId) || !Number.isSafeInteger(order.expectedPrice) || order.expectedPrice < 0) throw Error('Invalid saved order')
        pending.value = order
      } catch {
        localStorage.removeItem(storeKey())
        purchaseNotice.value = '旧订单资料损坏，无法自动确认。请先核对余额与库存，再购买。'
      }
    }
  } catch {
    sellable.value = []; previewItems.value = []; wallet.value = null
    purchaseNotice.value = '正式道具暂不可购买，请稍后刷新。'
  }
}
async function submitOrder(item?: Sellable) {
  if (submitting.value || !accountId.value) return
  if (currentAccount() !== accountId.value) {
    pending.value = null; sellable.value = []; previewItems.value = []; wallet.value = null
    purchaseNotice.value = '账号已切换，请刷新后再购买。'
    return
  }
  if (wallet.value === null) return
  const submittingAccount = accountId.value
  const submittedOrderKey = storeKey()
  submitting.value = true
  try {
    if (!pending.value && item) {
      if (!window.confirm(`确认花费 ${item.price} 灵石购买 1 件「${item.name}」？`)) return
      const order = { itemId: item.id, orderId: crypto.randomUUID(), expectedPrice: item.price }
      localStorage.setItem(storeKey(), JSON.stringify(order))
      pending.value = order
    }
    const order = pending.value
    if (!order) return
    const receipt = await api.buyItem(order.itemId, order.orderId, order.expectedPrice)
    if (receipt.orderId !== order.orderId || !receipt.success || !receipt.receiptId) throw new Error('Invalid receipt')
    purchaseNotice.value = `已购 ${receipt.quantity} 件，花费 ${receipt.cost} 灵石。回执：${receipt.receiptId}`
    const savedOrder = localStorage.getItem(submittedOrderKey)
    if (savedOrder && JSON.parse(savedOrder)?.orderId === order.orderId) localStorage.removeItem(submittedOrderKey)
    if (currentAccount() !== submittingAccount) {
      pending.value = null; sellable.value = []; previewItems.value = []; wallet.value = null
      purchaseNotice.value = '账号已切换，请刷新后再购买。'
      return
    }
    pending.value = null
    await refreshCatalog().catch(() => {})
  } catch (e: any) {
    if (currentAccount() !== submittingAccount) {
      pending.value = null; sellable.value = []; previewItems.value = []; wallet.value = null
      purchaseNotice.value = '账号已切换，请刷新后再购买。'
      return
    }
    const reasons: Record<string,string> = { INVALID_ORDER:'订单资料无效，未发起新扣款。请重新查看商品。', ORDER_MISMATCH:'订单资料与旧回执不一致，未新增扣款。请先核对余额与库存。', ITEM_NOT_FOR_SALE:'该道具仅展示，暂不出售。本次未扣款。', PRICE_CHANGED:'价格有变，请重新查看后确认下单。', ITEM_UNAVAILABLE:'该道具已下架。', INSUFFICIENT_POINTS:'灵石不足，本次未扣款。' }
    if (reasons[e?.code]) {
      localStorage.removeItem(storeKey())
      pending.value = null
      purchaseNotice.value = reasons[e.code]
      await refreshCatalog().catch(() => {})
    } else {
      purchaseNotice.value = pending.value ? '尚未确认结果，请重试同一订单，不会重复扣款。' : '无法保存本次订单，未发起购买。'
    }
  } finally {
    submitting.value = false
  }
}
const router = useRouter()

const grade = ref<6 | 7>(6)
const wallet = ref<number | null>(null)
const activeCat = ref('utility')

function onAccountStorage(event: StorageEvent) {
  if ((event.key === 'user' || event.key === null) && currentAccount() !== accountId.value) {
    pending.value = null; sellable.value = []; previewItems.value = []; wallet.value = null
    purchaseNotice.value = '账号已切换，请刷新后再购买。'
  }
}
onUnmounted(() => window.removeEventListener('storage', onAccountStorage))

onMounted(async () => {
  window.addEventListener('storage', onAccountStorage)
  void fetchProfile().then(profile => { grade.value = profile.grade }).catch(() => {})
  await restoreCatalog()
})

const list = computed(() => SHOP_ITEMS.filter((i) => i.category === activeCat.value))

function priceOf(id: string): number {
  const item = SHOP_ITEMS.find((i) => i.id === id)
  return item ? itemPrice(item, grade.value) : 0
}

function leftOf(id: string): number | null {
  const item = SHOP_ITEMS.find((i) => i.id === id)
  if (!item?.limit) return null
  return item.limit
}

function canAfford(id: string): boolean {
  return wallet.value !== null && wallet.value >= priceOf(id)
}

/**
 * 成交未开通：这里**故意不做任何钱包变更**。
 * 之前版本会本地扣余额、让教师以为真的买到了，属于误导。
 */
function notOpen() {
  notice.value = '集市成交尚未开通（等待后端 itemId 映射与下单接口），现在浏览价目不会扣灵石。'
}

const notice = ref('')

function back() {
  void router.push('/lobby')
}
</script>

<template>
  <div class="sp gw-paper">
    <header class="sp__head">
      <button class="sp__back" @click="back">← 大厅</button>
      <div class="sp__title">
        <p class="ink-eyebrow">墨境 · 百物</p><h1>集市</h1>
        <p>按正式道具和预览查阅，购买前先核对报价。</p>
      </div>
      <div class="sp__wallet">⛁ 灵石 <b class="num">{{ wallet === null ? '暂不可用' : wallet }}</b></div>
    </header>

    <p class="sp__notice sp__intro">仅有购买按钮的道具可使用灵石购买；标为暂不出售和预览的商品不扣款。<RouterLink :to="{ name: 'student-shop' }">前往角色皮肤商店</RouterLink></p>

    <p class="sp__notice">购物只扣灵石，不减少课堂累计。<br>学币与灵石不可互换；本店暂未开通学币。</p>
    <section class="sp__catalog" aria-label="正式道具">
      <h2>正式道具</h2>
      <p v-if="purchaseNotice" aria-live="polite">{{ purchaseNotice }}</p>
      <button v-if="pending" :disabled="submitting || wallet === null" @click="submitOrder()">重试同一订单</button>
      <p class="sp__retired" v-for="item in previewItems" :key="item.id">{{ item.name }} · 仅展示，暂不出售</p>
      <div class="sp__stock" v-for="item in sellable" :key="item.id">
        {{ item.name }} · {{ item.price }} 灵石
        <button class="market-buy" :disabled="submitting || !!pending || wallet === null || wallet < item.price" @click="submitOrder(item)">购买 1 件</button>
      </div>
    </section>
    <h2 class="sp__notice">预览商品 · 不扣款</h2>
    <nav class="sp__tabs">
      <button
        v-for="c in SHOP_CATEGORIES"
        :key="c.key"
        :class="{ 'is-on': c.key === activeCat }"
        @click="activeCat = c.key"
      >
        {{ c.name }}
      </button>
    </nav>

    <main class="sp__grid">
      <article v-for="item in list" :key="item.id" class="goods">
        <div class="goods__icon">{{ item.glyph }}</div>
        <h2 class="goods__name">{{ item.name }}</h2>
        <p class="goods__desc">{{ item.desc }}</p>

        <!-- 铜钱价签 -->
        <div class="goods__price">
          <span class="goods__coin">⛁</span>
          <b class="num">{{ priceOf(item.id) }}</b>
        </div>

        <div class="goods__foot">
          <span v-if="leftOf(item.id) !== null" class="goods__limit num">限购 {{ leftOf(item.id) }}</span>
          <span v-else class="goods__limit">不限购</span>
          <!-- 成交未开通：按钮常禁用，不给"点了就买到"的错觉 -->
          <button
            class="gw-seal goods__buy"
            disabled
            :title="canAfford(item.id) ? '成交尚未开通' : '灵石不足'"
            @click="notOpen"
          >
            {{ canAfford(item.id) ? '未开通' : '灵石不足' }}
          </button>
        </div>
      </article>
    </main>

    <footer class="sp__foot"> 预览价仅供参考，G{{ grade }}；正式道具以确认时的报价为准。 </footer>
  </div>
</template>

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

.sp__back{align-self:flex-start}.sp__title{flex:1 1 230px}.sp__title>p:last-child{color:var(--ink-2);margin:5px 0 0}.sp__intro{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px}.sp__intro a{color:var(--accent);text-underline-offset:4px}.sp__catalog{margin:18px 0 30px}.sp__catalog:not(:has(.sp__stock,.sp__retired,[aria-live])){color:var(--ink-2)}.sp__stock{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line)}.sp__retired{display:inline-block;padding:4px 8px;margin:5px 8px 5px 0;border:1px solid var(--line);border-radius:var(--r-sm);color:var(--ink-2)}.goods{display:flex;flex-direction:column;align-items:flex-start}.goods__icon{color:var(--seal);font:23px var(--font-title)}.goods__desc{color:var(--ink-2);margin:0 0 14px}.goods__price{color:var(--ink-2);margin-top:auto}.goods__foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;width:100%;margin-top:8px}.sp__foot{margin-top:20px;color:var(--ink-2)}
</style>
