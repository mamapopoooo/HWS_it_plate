<template><RareDrawNotice v-if="active" :key="mountKey" :paused="paused" :synthetic-event="event" /></template>
<script setup lang="ts">
import { onBeforeUnmount, nextTick, shallowRef, ref, watch } from 'vue'
import { getToken } from '@/api'
import RareDrawNotice from './RareDrawNotice.vue'
import { readAnnouncementFeed } from './gacha-announcement-feed.mjs'
const props=defineProps<{paused:boolean;studentRoute:boolean}>()
const gate=import.meta.env.DEV&&import.meta.env.VITE_MOJING_RARE_NOTICE==='1'
const event=shallowRef<{presentationId:string;tier:'four'|'yinYang';nickname:string;pet:string}>()
const active=ref(false),mountKey=ref(0)
let epoch=0, timer:ReturnType<typeof setTimeout>|undefined, abort:AbortController|undefined
function stop(){
  epoch++
  abort?.abort()
  clearTimeout(timer)
  event.value=undefined
  active.value=false
}
async function start(){
  stop()
  const token=getToken()
  if(!gate||!props.studentRoute||!token?.startsWith('mjs1_'))return
  const run=epoch
  abort=new AbortController()
  const signal=abort.signal
  async function tick(){
    if(run!==epoch||getToken()!==token){if(run===epoch)stop();return}
    let forbidden=false
    const entries=await readAnnouncementFeed({enabled:true,signal,request:async(url:string,init:RequestInit)=>{
      const result=await fetch(url,{...init,headers:{Authorization:'Bearer '+token}})
      forbidden=[401,403,404].includes(result.status)
      return result
    }})
    if(run!==epoch)return
    if(forbidden||getToken()!==token){stop();return}
    if(!active.value){mountKey.value++;active.value=true}
    for(const item of [...entries].reverse()){
      if(run!==epoch)return
      event.value=item
      await nextTick()
    }
    if(run===epoch)timer=setTimeout(tick,5000)
  }
  await tick()
}
watch(()=>props.studentRoute,student=>{if(student)void start();else stop()},{immediate:true})
onBeforeUnmount(stop)
</script>
