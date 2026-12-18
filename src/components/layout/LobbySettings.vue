<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '@/api'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { readDuelSound, saveDuelSound } from '@/utils/duel-audio'

const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLDialogElement>()
const router = useRouter()
const auth = useAuthStore()
const sound = ref(readDuelSound())
let previousVolume = sound.value || 100
const canChangePassword = ref(false)
const changing = ref(false)
const currentPassword = ref('')
const newPassword = ref('')
const confirmation = ref('')
const message = ref('')
onMounted(async () => {
  panel.value?.showModal()
  if (location.protocol !== 'https:' || !auth.isStudent || !auth.token?.startsWith('mjs1_')) return
  try { canChangePassword.value = (await api.studentCapability()).passwordChange === true } catch { /* unavailable */ }
})
async function changePassword() {
  const session = auth.token
  if (changing.value || !canChangePassword.value || !auth.isStudent || !session?.startsWith('mjs1_') || location.protocol !== 'https:') return
  message.value = ''
  if (newPassword.value !== confirmation.value) {
    message.value = '两次输入的新密码不一致。'
    return
  }
  changing.value = true
  try {
    await api.studentChangePassword(session, currentPassword.value, newPassword.value)
    if (auth.token === session) await signOut()
  } catch {
    message.value = '未能确认修改。请检查当前密码和新密码；如连接中断，可先尝试使用新密码登录。'
  } finally {
    currentPassword.value = ''; newPassword.value = ''; confirmation.value = ''
    changing.value = false
  }
}
function setSound(value: number) {
  sound.value = value
  if (value > 0) previousVolume = value
  saveDuelSound(value)
}
async function signOut() {
  auth.logout()
  panel.value?.close()
  await router.replace('/login')
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="lobby-settings" aria-labelledby="lobby-settings-title" @cancel="changing && $event.preventDefault()" @close="emit('close')">
      <header>
        <h2 id="lobby-settings-title">墨境设置</h2>
        <button type="button" autofocus :disabled="changing" @click="panel?.close()">关闭</button>
      </header>
      <label for="mojing-volume">对战音效：{{ sound }}%</label>
      <input id="mojing-volume" type="range" min="0" max="100" :value="sound" @input="setSound(Number(($event.target as HTMLInputElement).value))">
      <button type="button" @click="setSound(sound ? 0 : previousVolume)">{{ sound ? '静音' : '恢复音量' }}</button>
      <p>音量仅保存在本设备，下次开启战斗音效时生效。</p>
      <hr>
      <form v-if="canChangePassword" @submit.prevent="changePassword">
        <fieldset :disabled="changing">
          <legend>修改密码</legend>
          <label>当前密码<input v-model="currentPassword" type="password" autocomplete="current-password" required></label>
          <label>新密码<input v-model="newPassword" type="password" autocomplete="new-password" required></label>
          <label>确认新密码<input v-model="confirmation" type="password" autocomplete="new-password" required></label>
          <p>修改成功后，需重新登录。</p>
          <button type="submit">{{ changing ? '提交中' : '修改密码' }}</button>
        </fieldset>
        <p v-if="message" role="alert">{{ message }}</p>
      </form>
      <p v-else>此版本暂不支持在大厅修改密码，如需重置请联系老师。</p>
      <button v-if="auth.isLoggedIn" :disabled="changing" type="button" @click="signOut">退出登录</button>
    </dialog>
  </Teleport>
</template>

<style scoped>
.lobby-settings {
  box-sizing: border-box; width: min(27rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem);
  padding: 1.25rem; color: #222b25; background: #fffaed; border: 1px solid #80765d; border-radius: .8rem;
}
.lobby-settings::backdrop { background: rgb(15 25 21 / 67%); }
header { display:flex; align-items:center; justify-content:space-between; gap:1rem; }
h2 { margin:0 0 .65rem; }
input[type="range"] { display:block; width:100%; margin:.5rem 0; accent-color:#386751; }
fieldset label { display:block; margin:.5rem 0; }
fieldset input { display:block; box-sizing:border-box; width:100%; }
button { padding:.45rem .7rem; min-height: 2.5rem; }
</style>
