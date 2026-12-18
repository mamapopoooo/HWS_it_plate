<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/api'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const landscapeUrl = `${import.meta.env.BASE_URL}backgrounds/lobby.jpg`
const mode = ref<'student' | 'admin'>('student')
const capability = ref<'checking' | 'open' | 'closed'>('checking')
const studentNo = ref('')
const proof = ref('')
const username = ref('')
const password = ref('')
const newPassword = ref('')
const confirmation = ref('')
const nickname = ref('')
const fields = ['student-proof', 'teacher-password', 'new-password', 'confirm-password'] as const
type PasswordField = typeof fields[number]
const visible = ref<Record<PasswordField, boolean>>({
  'student-proof': false, 'teacher-password': false, 'new-password': false, 'confirm-password': false,
})
const activation = ref('')
const dialog = ref<HTMLDialogElement>()
const loading = ref(false)
const error = ref('')
const activationError = ref('')
let disposed = false

const canSubmit = computed(() => mode.value === 'student'
  ? capability.value === 'open' && !!studentNo.value.trim() && !!proof.value
  : !!username.value.trim() && !!password.value)

async function checkCapability() {
  capability.value = 'checking'
  error.value = ''
  try {
    const result = await api.studentCapability()
    capability.value = result?.mode === 'password-activation' ? 'open' : 'closed'
  } catch {
    capability.value = 'closed'
  }
}

function resetActivation() {
  activation.value = ''
  activationError.value = ''
  newPassword.value = ''
  confirmation.value = ''
  nickname.value = ''
  visible.value['new-password'] = false
  visible.value['confirm-password'] = false
  if (dialog.value?.open) dialog.value.close()
}

function cancelActivation() {
  if (loading.value) return
  resetActivation()
  error.value = '还没有完成设置。请重新登录后继续。'
}

function switchMode(next: 'student' | 'admin') {
  if (loading.value || mode.value === next) return
  error.value = ''
  proof.value = ''
  password.value = ''
  visible.value['student-proof'] = false
  visible.value['teacher-password'] = false
  mode.value = next
}

function codeOf(e: unknown) {
  return e instanceof Error && 'code' in e ? e.code : undefined
}

async function submit() {
  if (!canSubmit.value || loading.value) return
  loading.value = true
  error.value = ''
  try {
    if (mode.value === 'student') {
      const result = await auth.studentSignIn(studentNo.value.trim(), proof.value)
      if (disposed) return
      if (result.code === 'PASSWORD_CHANGE_REQUIRED') {
        if (!result.activation || !dialog.value) throw new Error('Invalid activation response')
        activation.value = result.activation
        // The fields are enabled and focusable only after loading has cleared.
      } else {
        await router.push('/lobby')
      }
    } else {
      await auth.adminLogin(username.value.trim(), password.value)
      await router.push('/teacher')
    }
  } catch (e) {
    if (mode.value === 'admin') {
      error.value = e instanceof Error ? e.message : '暂时无法登录，请重试。'
    } else if (codeOf(e) === 'LOGIN_RETRY_LATER') {
      error.value = '尝试次数较多，请稍后再试。'
    } else if (codeOf(e) === 'INVALID_SIGN_IN') {
      error.value = '学号、密码或启用码不正确，或启用码已过期。请核对后再试。'
    } else {
      error.value = '暂时无法登录，请稍后再试。'
    }
  } finally {
    proof.value = ''
    password.value = ''
    visible.value['student-proof'] = false
    visible.value['teacher-password'] = false
    loading.value = false
  }
  if (activation.value && !disposed) {
    await nextTick()
    if (disposed || !activation.value || !dialog.value) return
    dialog.value.showModal()
    dialog.value.querySelector<HTMLInputElement>('#new-password')?.focus()
  }
}

async function applyActivation() {
  if (!activation.value || loading.value) return
  activationError.value = ''
  if (newPassword.value !== confirmation.value) {
    activationError.value = '两次输入的密码不一样，请重新核对。'
    return
  }
  if ([...newPassword.value].length < 12 || new TextEncoder().encode(newPassword.value).length > 128) {
    activationError.value = '新密码至少 12 个字符，且不能过长。'
    return
  }
  if (!/^\p{L}[\p{L}\p{N}_-]{1,15}$/u.test(nickname.value.normalize('NFKC').trim())) {
    activationError.value = '昵称要有 2–16 个字符，以中文或字母开头，可包含数字、下划线或短横线。'
    return
  }
  loading.value = true
  try {
    await auth.activateStudent(activation.value, newPassword.value, nickname.value.trim())
    resetActivation()
    if (!disposed) await router.push('/lobby')
  } catch (e) {
    const code = codeOf(e)
    if (code === 'INVALID_SIGN_IN') {
      resetActivation()
      error.value = '设置已过期，请重新登录。如果已完成设置，请使用新密码。'
    } else {
      activationError.value = code === 'WEAK_PASSWORD' ? '这个密码太容易猜，或与你的学号、启用码相同，请换一个。'
        : code === 'NICKNAME_UNAVAILABLE' ? '这个昵称不可用，请换一个，不要填真实姓名。'
        : code === 'INVALID_NICKNAME' ? '昵称格式不符合要求，请按下方提示修改。'
        : code === 'LOGIN_RETRY_LATER' ? '操作太频繁，请稍等再提交。'
        : '暂时无法完成设置。请重试；如果设置已完成，请返回登录并使用新密码。'
    }
  } finally {
    loading.value = false
  }
}

onMounted(checkCapability)
onUnmounted(() => {
  disposed = true
  resetActivation()
})
</script>


<template>
  <div class="login gw-paper">
    <aside class="login__landscape" aria-label="墨境山海">
      <img class="login__scene" :src="landscapeUrl" alt="" />
      <div class="login__brand"><span>墨</span>墨境<small>山海手札</small></div>
      <div class="login__verse">
        <p class="ink-eyebrow">一卷山海 · 一日新境</p>
        <h2>一纸山海<br />万物有灵</h2>
        <p>让每一次课堂成长，都有灵兽相伴。</p>
      </div>
      <p class="login__colophon">山海无涯<span>成长有迹</span></p>
    </aside>

    <main class="login__card gw-scroll">
      <a href="/" class="platform-return">返回课程平台</a>
      <header class="login__head">
        <div class="login__seal">墨境</div>
        <div>
          <h1>欢迎入境</h1>
          <p>以日常积累，赴一场山海之约。</p>
        </div>
      </header>

      <nav class="login__tabs">
        <button :class="{ 'is-on': mode === 'student' }" type="button" :aria-pressed="mode === 'student'" :disabled="loading" @click="switchMode('student')">
          学生登录
        </button>
        <button :class="{ 'is-on': mode === 'admin' }" type="button" :aria-pressed="mode === 'admin'" :disabled="loading" @click="switchMode('admin')">
          教师登录
        </button>
      </nav>

      <form class="login__form" @submit.prevent="submit">
        <template v-if="mode === 'student'">
          <p v-if="capability === 'checking'" class="login__hint" role="status">正在检查学生登录是否开放…</p>
          <template v-else-if="capability === 'open'">
            <label class="login__field">
              <span>学号</span>
              <input v-model="studentNo" autocomplete="username" placeholder="例如 2026241" :disabled="loading" required />
            </label>
            <div class="login__field">
              <label for="student-proof">密码或启用码</label>
              <div class="login__password">
                <input id="student-proof" v-model="proof" :type="visible['student-proof'] ? 'text' : 'password'" autocomplete="current-password" :disabled="loading" aria-describedby="student-login-hint" required />
                <button type="button" class="login__reveal" aria-controls="student-proof" aria-label="显示密码或启用码"
                  :aria-pressed="visible['student-proof']" :disabled="loading" @click="visible['student-proof'] = !visible['student-proof']">
                  {{ visible['student-proof'] ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>
            <p id="student-login-hint" class="login__hint">第一次登录请用老师发给你的个人启用码；设置完成后请用自己的密码。</p>
          </template>
          <template v-else>
            <p class="login__hint" role="status">学生登录暂未开放，请稍后再试。</p>
            <button type="button" class="gw-seal" @click="checkCapability">重新检查</button>
          </template>
        </template>
        <template v-else>
          <label class="login__field">
            <span>账号</span>
            <input v-model="username" autocomplete="username" placeholder="教师账号" :disabled="loading" required />
          </label>
          <div class="login__field">
              <label for="teacher-password">教师密码</label>
              <div class="login__password">
                <input id="teacher-password" v-model="password" :type="visible['teacher-password'] ? 'text' : 'password'" autocomplete="current-password" :disabled="loading"  required />
                <button type="button" class="login__reveal" aria-controls="teacher-password" aria-label="显示教师密码"
                  :aria-pressed="visible['teacher-password']" :disabled="loading" @click="visible['teacher-password'] = !visible['teacher-password']">
                  {{ visible['teacher-password'] ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>
          <p class="login__hint">教师端可管理班级、查看灵宠、给学生加积分。</p>
        </template>
        <p v-if="error" class="login__error" role="alert">{{ error }}</p>
        <button v-if="mode === 'admin' || capability === 'open'" class="gw-seal gw-seal--primary login__submit"
          type="submit" :disabled="!canSubmit || loading">
          {{ loading ? '登录中…' : mode === 'student' ? '进入墨境' : '进入教师端' }}
        </button>
      </form>

      <dialog ref="dialog" class="login__dialog gw-scroll" aria-labelledby="activation-title"
        aria-describedby="activation-instructions" @cancel.prevent="cancelActivation">
        <form class="login__form" @submit.prevent="applyActivation">
          <h2 id="activation-title">首次登录：设置密码和昵称</h2>
          <p id="activation-instructions" class="login__hint">完成这一步才能进入墨境。昵称会显示在排行榜上，请不要使用真实姓名。</p>
          <div class="login__field">
              <label for="new-password">新密码</label>
              <div class="login__password">
                <input id="new-password" v-model="newPassword" :type="visible['new-password'] ? 'text' : 'password'" autocomplete="new-password" :disabled="loading" aria-describedby="new-password-hint" required />
                <button type="button" class="login__reveal" aria-controls="new-password" aria-label="显示新密码"
                  :aria-pressed="visible['new-password']" :disabled="loading" @click="visible['new-password'] = !visible['new-password']">
                  {{ visible['new-password'] ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>
          <p id="new-password-hint" class="login__hint">至少 12 个字符，不要用学号或启用码。可以用几个好记的词和数字组合。</p>
          <div class="login__field">
              <label for="confirm-password">确认新密码</label>
              <div class="login__password">
                <input id="confirm-password" v-model="confirmation" :type="visible['confirm-password'] ? 'text' : 'password'" autocomplete="new-password" :disabled="loading"  required />
                <button type="button" class="login__reveal" aria-controls="confirm-password" aria-label="显示确认新密码"
                  :aria-pressed="visible['confirm-password']" :disabled="loading" @click="visible['confirm-password'] = !visible['confirm-password']">
                  {{ visible['confirm-password'] ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>
          <label class="login__field">
            <span>排行榜昵称</span>
            <input v-model="nickname" autocomplete="off" aria-describedby="nickname-hint" :disabled="loading" required />
          </label>
          <p id="nickname-hint" class="login__hint">2–16 个字符，以中文或字母开头，也可以加数字、下划线或短横线。</p>
          <p v-if="activationError" class="login__error" role="alert">{{ activationError }}</p>
          <button class="gw-seal gw-seal--primary login__submit" type="submit" :disabled="loading">
            {{ loading ? '设置中…' : '保存并进入墨境' }}
          </button>
          <button class="gw-seal" type="button" :disabled="loading" @click="cancelActivation">返回登录</button>
        </form>
      </dialog>

      <footer class="login__foot">
        <span>今日入境，续写新章</span>
        <span>忘记密码请找信息技术老师重置</span>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.login {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 100dvh;
  padding: 24px 16px;
  overflow: hidden;
}


.login__password {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
}
.login__reveal {
  min-width: 52px;
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
  background: rgba(255, 253, 246, 0.9);
  color: var(--ink-2);
  cursor: pointer;
}
.login__reveal:focus-visible { outline: 2px solid var(--ink); }
.login__dialog {
  width: min(calc(100% - 24px), 416px);
  max-height: calc(100dvh - 24px);
  padding: 20px;
  overflow: auto;
  color: var(--ink);
}
.login__dialog h2 { margin: 0; font: 600 20px/1.4 var(--font-title); }
.login__dialog::backdrop { background: rgb(28 28 36 / 64%); }
.login__field input { min-width: 0; width: 100%; }
.login__landscape { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.login__scene { width: 100%; height: 100%; object-fit: cover; opacity: .25; }
.login__brand, .login__verse, .login__colophon { display: none; }

.login__card {
  position: relative;
  z-index: 2;
  width: min(94vw, 400px);
  padding: 22px 26px 18px;
}

.login__head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.login__seal {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  font-family: var(--font-title);
  font-size: 17px;
  line-height: 1.1;
  letter-spacing: 0.05em;
  color: #f7f7f7;
  background: linear-gradient(160deg, #2b2b2b, var(--cinnabar-d));
  border-radius: 6px;
  transform: rotate(-4deg);
  box-shadow: inset 0 0 0 2px rgba(240, 240, 240, 0.4);
}
.login__head h1 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 24px;
  letter-spacing: 0.16em;
  color: var(--ink);
}
.login__head p {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--ink-3);
}

.login__tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  margin-bottom: 16px;
  background: rgba(255, 253, 246, 0.8);
  border: 1px solid rgba(28, 28, 36, 0.16);
  border-radius: 999px;
}
.login__tabs button {
  flex: 1;
  padding: 7px 0;
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 0.08em;
  color: var(--ink-2);
  background: transparent;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  transition: color var(--d-quick), background var(--d-quick);
}
.login__tabs button.is-on {
  color: #f7f7f7;
  background: linear-gradient(180deg, #2b2b2b, var(--cinnabar-d));
}

.login__form {
  display: grid;
  gap: 10px;
}
.login__field {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--ink-2);
}
.login__field input {
  padding: 10px 12px;
  font-family: var(--font-body);
  font-size: 15px;
  color: var(--ink);
  background: rgba(255, 253, 246, 0.9);
  border: 1px solid rgba(28, 28, 36, 0.22);
  border-radius: var(--r-sm);
}
.login__field input:focus {
  outline: 2px solid rgba(96, 96, 96, 0.45);
  outline-offset: 1px;
}

.login__hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--ink-3);
}
.login__error {
  margin: 0;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--cinnabar);
  background: rgba(96, 96, 96, 0.08);
  border: 1px solid rgba(96, 96, 96, 0.3);
  border-radius: var(--r-sm);
}

.login__submit {
  width: 100%;
  margin-top: 4px;
}

.login__foot {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-top: 14px;
  padding-top: 10px;
  font-size: 10px;
  color: var(--ink-3);
  border-top: 1px solid rgba(28, 28, 36, 0.12);
}

@media (max-width: 480px) {
  .login__card {
    padding: 18px 18px 14px;
  }
  .login__head h1 {
    font-size: 21px;
  }
}

.platform-return { display: inline-flex; align-items: center; min-height: 34px; flex: none; white-space: nowrap; color: var(--ink, #244139); text-underline-offset: 3px; font-size: 12px; }
.platform-return:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>
