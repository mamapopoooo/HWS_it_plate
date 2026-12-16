<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchTitleStatus, saveTitle, type TitleStatus } from '@/api/adapter'
import { v3Character } from '@/api/v3'
import RealmStatus from '@/components/layout/RealmStatus.vue'

const profile = ref<{ nickname: string; skin: string; image: string } | null>(null)
const profileState = ref<'loading' | 'ready' | 'error'>('loading')
const portraitFailed = ref(false)
const titleStatus = ref<TitleStatus | null>(null)
const titleLoading = ref(true)
const titleSaving = ref(false)
const titleError = ref('')
const activeTitle = computed(() => titleStatus.value?.titles.find(
  title => title.name === titleStatus.value?.current && title.unlocked,
)?.name ?? '')

async function loadProfile() {
  profileState.value = 'loading'
  portraitFailed.value = false
  try {
    const { character } = await v3Character.getMe()
    if (!character || typeof character.nickname !== 'string') throw new Error('角色响应未确认')
    const skin = character.currentSkin
    profile.value = {
      nickname: character.nickname,
      skin: typeof skin?.name === 'string' ? skin.name : '',
      image: typeof skin?.image === 'string' && skin.image.startsWith('/pet-garden/') ? skin.image : '',
    }
    profileState.value = 'ready'
  } catch {
    profile.value = null
    profileState.value = 'error'
  }
}

async function loadTitles() {
  titleLoading.value = true
  titleError.value = ''
  try {
    titleStatus.value = await fetchTitleStatus()
  } catch {
    titleStatus.value = null
    titleError.value = '暂时无法读取称号。'
  } finally {
    titleLoading.value = false
  }
}

async function pickTitle(name: string) {
  const status = titleStatus.value
  if (!status || titleSaving.value || titleLoading.value || titleError.value || status.current === name ||
      (name !== '' && !status.titles.some(title => title.name === name && title.unlocked))) return
  titleSaving.value = true
  titleError.value = ''
  try {
    await saveTitle(name)
    status.current = name
  } catch (error) {
    const response = (error as { response?: { status?: number } } | null)?.response
    if (response?.status === 403) {
      titleError.value = '服务端拒绝更换称号，原称号未更改。请重新读取称号。'
    } else {
      titleStatus.value = null
      titleError.value = '未收到保存确认，请重新读取称号。不会自动重试。'
    }
  } finally {
    titleSaving.value = false
  }
}

onMounted(() => { void loadProfile(); void loadTitles() })
</script>

<template>
  <div class="gw-paper chr">
    <header class="chr__head">
      <RouterLink class="gw-seal" :to="{ name: 'lobby' }">← 大厅</RouterLink>
      <div><h1>修行者</h1><p>皮肤只改外观，不加属性</p></div>
    </header>
    <main class="chr__body">
      <section class="chr__sheet" aria-label="当前角色">
        <h2>当前角色</h2>
        <template v-if="profile">
          <img v-if="profile.image && !portraitFailed" class="chr__portrait" :src="profile.image" :alt="profile.skin || '当前角色立绘'" @error="portraitFailed = true" />
          <div v-else class="chr__mark" aria-hidden="true">修</div>
          <p class="chr__name">{{ profile.nickname || '未设置道号' }}</p>
          <p>当前装扮：{{ profile.skin || '未穿戴装扮' }}</p>
        </template>
        <p v-else role="status">{{ profileState === 'loading' ? '正在读取角色…' : '角色暂不可用。' }}</p>
        <button v-if="profileState === 'error'" type="button" class="gw-seal" @click="loadProfile">重新读取角色</button>
        <RouterLink class="gw-seal" :to="{ name: 'student-character' }">前往衣橱与道号设置</RouterLink>
      </section>
      <section class="chr__sheet" aria-label="称号与境界">
        <h2>称号与境界</h2>
        <p v-if="titleLoading" role="status">正在读取称号…</p>
        <template v-else-if="titleStatus">
          <p><RealmStatus :realm-key="titleStatus.realmKey" :lifetime-points="titleStatus.lifetimePoints" /> · 当前称号 {{ activeTitle || '未佩戴' }}</p>
          <div class="chr__options">
            <button v-for="title in titleStatus.titles" :key="title.id" type="button" class="gw-seal"
              :disabled="titleSaving || !!titleError || !title.unlocked" :aria-pressed="title.name === activeTitle"
              :title="title.desc" @click="pickTitle(title.name)">{{ title.name }}{{ title.unlocked ? '' : ' · 未解锁' }}</button>
            <button type="button" class="gw-seal" :disabled="titleSaving || !!titleError || !titleStatus.current" @click="pickTitle('')">取消佩戴</button>
          </div>
        </template>
        <p v-if="titleError" role="status">{{ titleError }}</p>
        <button v-if="titleError" type="button" class="gw-seal" @click="loadTitles">重新读取称号</button>
      </section>
    </main>
  </div>
</template>

<style scoped>
.chr{min-height:100dvh;color:var(--ink)}
.chr__head,.chr__body{width:min(100%,1100px);margin-inline:auto;padding:16px clamp(12px,3vw,36px)}
.chr__head{display:flex;align-items:center;gap:16px;border-bottom:1px solid var(--line)}
.chr__head h1{margin:0;font:clamp(22px,4vw,38px)/1.25 var(--font-title)}
.chr__head p,.chr__sheet p{margin:6px 0;color:var(--ink-2);overflow-wrap:anywhere}
.chr__body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:16px}
.chr__sheet{min-width:0;padding:16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);box-shadow:var(--sh-paper)}
.chr__sheet h2{margin:0 0 10px;font:20px/1.4 var(--font-title)}
.chr__portrait,.chr__mark{display:block;width:clamp(96px,38vw,176px);max-width:100%;height:174px;object-fit:contain}
.chr__mark{display:grid;place-items:center;height:110px;font:56px var(--font-title);color:var(--cinnabar);background:var(--paper-light);border:1px solid var(--line)}
.chr__name{font-family:var(--font-title);font-size:1.1rem}
.chr__options{display:flex;flex-wrap:wrap;gap:8px}
.chr__sheet .gw-seal{display:inline-flex;white-space:normal;max-width:100%;margin-top:8px}
.chr__sheet button[aria-pressed=true]{border-color:var(--cinnabar);color:var(--cinnabar)}
.chr :is(button,a):focus-visible{outline:2px solid var(--stone-green);outline-offset:2px}
@media(max-width:640px){.chr__body{grid-template-columns:minmax(0,1fr)}}
</style>
