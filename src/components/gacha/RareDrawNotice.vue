<template>
  <div v-if="isDev" id="stage">
    <section id="notice" :data-tier="current?.tier" :hidden="!current || paused" aria-label="全服喜讯">
      <span class="mark" aria-hidden="true">✦</span>
      <p class="msg" role="status" aria-live="polite" aria-atomic="true">{{ current ? '全服喜讯 · ' + labels[current.tier] + ' ｜ ' + (current.nickname.trim() || '匿名') + ' 获得 ' + current.pet : '' }}</p>
      <button type="button" class="dismiss" aria-label="关闭本条喜讯" @click="close">×</button>
    </section>
  </div>
</template>
<script setup lang="ts">
import { onUnmounted, shallowRef, watch } from 'vue'

const labels = { four:'四象', yinYang:'阴阳' } as const
type Event = Readonly<{ presentationId:string; tier:keyof typeof labels; nickname:string; pet:string }>
const props = defineProps<{ syntheticEvent?:Event; paused?:boolean }>()
const emit = defineEmits<{ dismissed:[] }>()
const isDev = import.meta.env.DEV
const current = shallowRef<Event>()
const queue:Event[] = []
const seen = new Set<string>()
let timer:ReturnType<typeof setTimeout>|undefined

function show() {
  if (props.paused || current.value || !queue.length) return
  current.value = queue.shift()
  timer = setTimeout(advance,4000)
}
function advance() {
  clearTimeout(timer)
  current.value = undefined
  show()
}
function close() {
  advance()
  emit('dismissed')
}
watch(() => props.syntheticEvent, event => {
  if (!isDev || !event || typeof event.presentationId !== 'string' || !event.presentationId
    || !Object.prototype.hasOwnProperty.call(labels,event.tier) || typeof event.nickname !== 'string'
    || typeof event.pet !== 'string' || seen.has(event.presentationId)) return
  seen.add(event.presentationId)
  if (seen.size > 64) seen.delete(seen.values().next().value!)
  if (queue.length >= 2) return
  queue.push({ ...event })
  show()
}, { immediate:true })
watch(() => props.paused, paused => { if (paused) { clearTimeout(timer); current.value = undefined } else show() })
onUnmounted(() => clearTimeout(timer))
</script>
<style scoped>

#stage{position:fixed;inset:12px 12px auto;pointer-events:none;z-index:10}
#notice{box-sizing:border-box;width:min(100%,42rem);margin:auto;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.75rem;padding:.45rem .55rem .45rem .8rem;border:1px solid #bea16f;border-radius:12px;color:#ffe7a6;background:radial-gradient(circle at 8% 26%,#ad743d55,transparent 42%),linear-gradient(110deg,#4e301d,#40271c);box-shadow:0 5px 24px #34251e33}
#notice[hidden]{display:none}
#notice[data-tier="yinYang"]{color:#eff5f3;border-color:#879c9a;background:radial-gradient(circle at 84% 30%,#e5f2ef66,transparent 36%),linear-gradient(110deg,#121c20,#304041)}
#notice[data-tier="yang"]{color:#283f38;border-color:#a4b4a9;background:radial-gradient(circle at 14% 40%,#fff,transparent 52%),linear-gradient(110deg,#f3f7ef,#d6e5df)}
.mark{font-size:1.4rem}.msg{margin:0;line-height:1.45;overflow-wrap:anywhere}.dismiss{pointer-events:auto;color:inherit;background:#0000;border:1px solid currentColor;border-radius:8px;font:inherit;min-width:44px;min-height:44px;cursor:pointer}.dismiss:focus-visible{outline:2px solid currentColor;outline-offset:2px}
#notice:not([hidden]){animation:fade .24s ease-out both}@keyframes fade{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:reduce){#notice:not([hidden]){animation:none}}

</style>
