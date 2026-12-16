<template>
  <div class="v3-battle">
    <!-- 页面标题 -->
    <div class="page-header">
      <h1 class="page-title">斗法</h1>
      <div class="battle-info-badge">
        <span class="battle-free">阵容准备</span>
      </div>
    </div>

    <!-- 队伍选择 -->
    <div class="team-section">
      <div class="section-header">
        <h2 class="section-title">出战队伍</h2>
        <span class="team-count">{{ team.length }}/3</span>
      </div>

      <!-- 已选队伍槽位 -->
      <div class="team-slots">
        <div v-for="i in 3" :key="i" :class="['team-slot', { filled: team[i-1] }]">
          <template v-if="team[i-1]">
            <div class="slot-pet" :style="{ borderColor: getPetColor(team[i-1]) }">
              <span class="slot-name">{{ getPetName(team[i-1]) }}</span>
              <span class="slot-power">⚡{{ getPetPower(team[i-1]) }}</span>
              <button class="slot-remove" type="button" :aria-label="`移除 ${getPetName(team[i-1])}`" @click="removeFromTeam(i-1)">×</button>
            </div>
          </template>
          <template v-else>
            <div class="slot-empty">
              <span class="slot-empty-icon">+</span>
              <span class="slot-empty-text">空位</span>
            </div>
          </template>
        </div>
      </div>

      <!-- 宠物选择池 -->
      <div class="pet-pool">
        <h3 class="pool-title">点击宠物加入队伍</h3>
        <div class="pool-grid">
          <button
            v-for="pet in availablePets"
            :key="pet.id"
            :class="['pool-pet', { selected: team.some(p => p.id === pet.id) }]"
            :style="{ borderColor: getPetColor(pet) }"
            :aria-pressed="team.some(p => p.id === pet.id)"
            :disabled="team.length >= 3 && !team.some(p => p.id === pet.id)"
            @click="toggleTeamSelect(pet.id)"
          >
            <span class="pool-name">{{ pet.template_name }}</span>
            <span class="pool-tier">{{ pet.tier_name }}</span>
            <span class="pool-power">⚡{{ pet.power }}</span>
            <div v-if="team.some(p => p.id === pet.id)" class="pool-check">✓</div>
          </button>
        </div>
        <div v-if="availablePets.length === 0" class="pool-empty">
          暂无可选灵宠
        </div>
      </div>
    </div>

    <component :is="pveTrialEntry" v-if="pveTrialEntry" :port="pveTrialPort" />
    <div class="action-area">
      <p v-if="availability === 'loading'" role="status">正在查询对战开放状态…</p>
      <template v-else-if="availability === 'error'">
        <p role="status">无法确认对战开放状态，当前不能开始对局。</p>
        <button type="button" class="availability-retry" @click="loadPvpAvailability">重新查询开放状态</button>
      </template>
      <p v-else role="status">排位赛与友谊赛暂未开放。{{ rosterReady ? '已持有至少三只灵宠。' : '六宠对战需要三只自有灵宠。' }}</p>
      <p>阵容仅在本页准备，不提交，不扣积分，不计战绩。</p>
      <div class="total-power">
        队伍总战力：<strong>{{ teamTotalPower }}</strong>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, defineAsyncComponent } from 'vue'
import { useGameStore, type V3PlayerPet } from '@/stores/game'
import { getTrigram } from '@/config/gameConfig'
import { API_ROOT, request } from '@/api'

const pveTrialPort = Number(import.meta.env.VITE_MOJING_PVE_TRIAL_PORT)
const pveTrialEntry = import.meta.env.DEV && typeof window !== 'undefined' && window.location.hostname === '127.0.0.1' &&
  Number.isInteger(pveTrialPort) && pveTrialPort >= 1024 && pveTrialPort <= 65535
  ? defineAsyncComponent(() => import('./PveLocalTrial.vue'))
  : null

const gameStore = useGameStore()

const team = ref<V3PlayerPet[]>([])
const availablePets = computed(() => gameStore.myPets)

const teamTotalPower = computed(() => {
  return team.value.reduce((sum, p) => sum + (p.power || 0), 0)
})

function getPetName(pet: V3PlayerPet) { return pet.template_name || '未知' }
function getPetPower(pet: V3PlayerPet) { return pet.power || 0 }
function getPetColor(pet: V3PlayerPet) {
  return getTrigram(pet.element)?.color || '#8A8577'
}

function toggleTeamSelect(petId: string) {
  const pet = availablePets.value.find(p => p.id === petId)
  if (!pet) return

  const idx = team.value.findIndex(p => p.id === petId)
  if (idx >= 0) {
    team.value.splice(idx, 1)
  } else if (team.value.length < 3) {
    team.value.push(pet)
  } else {
    alert('队伍已满，最多3只灵宠')
  }
}

function removeFromTeam(index: number) {
  team.value.splice(index, 1)
}

const availability = ref<'loading' | 'closed' | 'error'>('loading')
const rosterReady = ref(false)

async function loadPvpAvailability() {
  availability.value = 'loading'
  try {
    const status = await request<{ rosterReady?: unknown; requiredPets?: unknown; modes?: { ranked?: unknown; friendly?: unknown } }>(API_ROOT + '/v3/pvp/availability', { cache: 'no-store' })
    if (typeof status.rosterReady !== 'boolean' || status.requiredPets !== 3 || status.modes?.ranked !== 'closed' || status.modes?.friendly !== 'closed') throw Error('Invalid PvP availability')
    rosterReady.value = status.rosterReady
    availability.value = 'closed'
  } catch {
    availability.value = 'error'
  }
}

onMounted(async () => {
  void loadPvpAvailability()
  await gameStore.loadConfig()
  await gameStore.loadMyPets()
})
</script>

<style scoped>
.v3-battle{width:min(100%,1140px);min-width:0;margin-inline:auto;padding:32px clamp(12px,3vw,36px) 44px;color:var(--ink)}
.page-header{padding-block:0 18px;border-bottom:1px solid var(--line);margin-bottom:18px}
.page-title{margin:0;font:clamp(28px,4vw,42px)/1.3 var(--font-title);letter-spacing:.08em}
.page-header,.section-header{display:flex;align-items:center;justify-content:space-between;gap:8px}
.battle-info-badge,.team-count{padding:4px 9px;color:var(--accent);background:var(--accent-soft);border:1px solid var(--line);border-radius:var(--r-sm);font-size:.8rem;white-space:nowrap}
.team-section,.action-area{padding:clamp(12px,3vw,24px);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper);margin-bottom:14px}
.section-title,.pool-title{margin:0;font:1.13rem var(--font-title)}
.team-slots,.pool-grid{display:grid;gap:8px;margin-top:12px}
.team-slots{grid-template-columns:repeat(3,minmax(0,1fr))}
.team-slot{min-width:0;min-height:110px;display:grid;place-items:center;border:1px dashed var(--line);border-radius:var(--r-sm);background:var(--paper);overflow-wrap:anywhere}
.team-slot.filled{border-style:solid;background:var(--accent-soft)}
.slot-pet{display:grid;grid-template-columns:minmax(0,1fr) 44px;grid-template-rows:auto auto;column-gap:3px;align-items:center;margin:8px;padding-inline-start:6px;border-inline-start:2px solid;width:calc(100% - 16px)}
.slot-name,.pool-name{font-weight:700}
.slot-power,.pool-tier,.pool-power{font-size:.78rem;color:var(--ink-2)}
.slot-remove{grid-area:1/2/3/3;width:44px;height:44px;border:1px solid transparent;background:transparent;color:var(--seal);font:1.25rem var(--font-body);border-radius:var(--r-sm);cursor:pointer}
.slot-remove:hover{background:var(--surface);border-color:var(--line)}
.slot-empty{text-align:center;color:var(--ink-3);font-size:.8rem}.slot-empty-icon{display:block;font-size:1.15rem}
.pet-pool{padding-top:18px;margin-top:18px;border-top:1px solid var(--line)}
.pool-grid{grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr))}
.pool-pet{display:grid;justify-items:start;position:relative;min-width:0;min-height:64px;padding:7px 24px 7px 9px;text-align:start;border:1px solid var(--line);border-inline-start-width:3px;border-radius:var(--r-sm);background:var(--paper);color:var(--ink);font:inherit;font-size:.85rem;overflow-wrap:anywhere;cursor:pointer}
.pool-pet:hover:not(:disabled),.pool-pet.selected{background:var(--accent-soft)}
.pool-pet.selected{box-shadow:inset 0 0 0 1px var(--accent)}
.pool-pet:disabled{opacity:.65;cursor:not-allowed}
.pool-check{position:absolute;inset:5px 8px auto auto;color:var(--accent);font-weight:700}.pool-empty{color:var(--ink-3);font-size:.9rem}
.action-area{text-align:center;color:var(--ink-2);font-size:.9rem}
.availability-retry{min-height:44px;padding:6px 14px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--paper);color:var(--accent);font:inherit;cursor:pointer}
.total-power strong{color:var(--accent);font-variant-numeric:tabular-nums}
@media(max-width:640px){.v3-battle{padding-top:22px}.slot-pet{grid-template-columns:minmax(0,1fr);grid-template-rows:auto}.slot-remove{grid-area:auto;margin:0 auto}.team-slot{text-align:center}}
</style>
