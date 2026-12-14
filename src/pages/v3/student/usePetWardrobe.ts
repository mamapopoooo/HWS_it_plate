import { ref } from 'vue'
export type PetAppearance = { ownedSkinId: string; skinTemplateId: string; name: string }
export type PetWardrobe = { equippedSkinId: string | null; skins: PetAppearance[] }

export function usePetWardrobe(api: { read: (petId: string) => Promise<PetWardrobe>; equip: (petId: string, ownedSkinId: string) => Promise<{success: boolean}>; reload: () => Promise<unknown> }) {
  const petId = ref<string | null>(null)
  const data = ref<PetWardrobe | null>(null)
  const state = ref<'loading'|'ready'|'error'>('loading')
  const saving = ref(false)
  const notice = ref('')
  let generation = 0
  const unauthorized = (e: unknown) => (e as {status?: number} | null)?.status === 401

  function close() {
    generation++
    petId.value = null
    data.value = null
    saving.value = false
    notice.value = ''
  }

  async function open(id: string) {
    close()
    const ticket = generation
    petId.value = id
    state.value = 'loading'
    try {
      const result = await api.read(id)
      if (ticket !== generation) return
      if (!result || !Array.isArray(result.skins) || !(result.equippedSkinId === null || typeof result.equippedSkinId === 'string') ||
          result.skins.some(s => !s || typeof s.ownedSkinId !== 'string' || !s.ownedSkinId || typeof s.name !== 'string')) throw Error('invalid wardrobe')
      data.value = result
      state.value = 'ready'
    } catch(e) {
      if (ticket !== generation) return
      if (unauthorized(e)) close()
      else state.value = 'error'
    }
  }

  async function equip(ownedSkinId: string) {
    const id = petId.value, current = data.value, ticket = generation
    if (!id || !current || state.value !== 'ready' || saving.value || current.equippedSkinId === ownedSkinId ||
        !current.skins.some(s => s.ownedSkinId === ownedSkinId)) return
    saving.value = true
    notice.value = ''
    try {
      if ((await api.equip(id, ownedSkinId)).success !== true) throw Error('equip rejected')
      if (ticket === generation) current.equippedSkinId = ownedSkinId
      try { await api.reload() } catch(e) {
        if (ticket === generation && unauthorized(e)) close()
        else if (ticket === generation) notice.value = '已穿戴，灵宠列表暂未刷新。'
      }
    } catch(e) {
      if (ticket === generation && unauthorized(e)) close()
      else if (ticket === generation) notice.value = '未能穿戴，当前外观未更改，请重试。'
    } finally {
      if (ticket === generation) saving.value = false
    }
  }
  return {petId,data,state,saving,notice,open,close,equip}
}
