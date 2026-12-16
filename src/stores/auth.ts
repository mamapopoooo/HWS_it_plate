import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { api } from '@/api'

interface User {
  id: string
  username: string
  realName: string
  nameEn?: string
  role: 'student' | 'admin'
  grade?: number
  className?: string
  gamePoints?: number
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const token = ref<string | null>(localStorage.getItem('token'))

  const isLoggedIn = computed(() => !!token.value)
  const isStudent = computed(() => user.value?.role === 'student')
  const isAdmin = computed(() => user.value?.role === 'admin')

  function loadFromStorage() {
    const stored = localStorage.getItem('user')
    if (stored) {
      try { user.value = JSON.parse(stored) } catch {}
    }
  }

  function saveSession(nextToken: string, profile: User) {
    token.value = nextToken
    user.value = profile
    localStorage.setItem('token', nextToken)
    localStorage.setItem('user', JSON.stringify(profile))
  }

  function studentProfile(profile: User, nickname: string): User {
    if (profile?.role !== 'student' || !profile.id || !nickname) throw new Error('Invalid student profile')
    return { id: profile.id, role: 'student', username: nickname, realName: nickname,
      grade: profile.grade, className: profile.className, gamePoints: profile.gamePoints }
  }

  async function finishStudentLogin(result: Extract<import('@/api').StudentSignInResult, { code: 'SIGNED_IN' }>) {
    if (typeof result.session !== 'string' || !result.session.startsWith('mjs1_') || typeof result.nickname !== 'string')
      throw new Error('Invalid student session')
    const data = await api.getStudentMe(result.session)
    saveSession(result.session, studentProfile(data.user, result.nickname))
  }

  async function studentSignIn(studentNo: string, proof: string) {
    const result = await api.studentSignIn(studentNo, proof)
    if (result?.code === 'SIGNED_IN') await finishStudentLogin(result)
    else if (result?.code !== 'PASSWORD_CHANGE_REQUIRED') throw new Error('Invalid sign-in response')
    return result
  }

  async function activateStudent(activation: string, password: string, nickname: string) {
    const result = await api.studentActivate(activation, password, nickname)
    if (result?.code !== 'SIGNED_IN') throw new Error('Invalid activation response')
    await finishStudentLogin(result)
  }

  async function adminLogin(username: string, password: string) {
    const data = await api.adminLogin(username, password)
    token.value = data.token
    user.value = data.user
    localStorage.setItem('token', data.token)
    localStorage.setItem('user', JSON.stringify(data.user))
    return data
  }

  async function refreshUser() {
    if (!token.value) return
    try {
      const data = await api.getMe()
      if (token.value?.startsWith('mjs1_') && user.value) {
        user.value = studentProfile(data.user, user.value.realName)
      } else {
        user.value = data.user
      }
      localStorage.setItem('user', JSON.stringify(user.value))
    } catch {}
  }

  function logout() {
    if (token.value?.startsWith('mjs1_')) void api.studentLogout(token.value).catch(() => {})
    user.value = null
    token.value = null
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  }

  // 初始化时从 localStorage 恢复
  loadFromStorage()

  return { user, token, isLoggedIn, isStudent, isAdmin, studentSignIn, activateStudent, adminLogin, refreshUser, logout }
})
