// Separate Windows localhost trial. Never mounts the platform API or opens files with real accounts.
import http from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { startStorySlice } from './pve-story-slice.mjs'

const src=fileURLToPath(new URL('../../src/',import.meta.url))
const root=fileURLToPath(new URL('../../',import.meta.url))
export async function openPveTrialProfile({enabled=false,withEntry=true}={}){
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||!enabled)throw Error('Local Windows trial disabled')
 const story=await startStorySlice({enabled:true})
 const mock=http.createServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname
  const out= req.method==='GET' ?
   path.endsWith('/config')?{tiers:[],rankings:[],economy:{}}:
   path.endsWith('/pets/my')?{pets:[]}:
   path.includes('points')?{points:0,balance:0,totalPoints:0}:
   {ok:true,pets:[],items:[]}
   :null
  res.writeHead(out?200:404,{'Content-Type':'application/json','Cache-Control':'no-store'})
  res.end(JSON.stringify(out??{code:'LOCAL_TRIAL_ONLY'}))
 })
 mock.listen(0,'127.0.0.1');await once(mock,'listening')
 let front
 try{
  front=await createServer({configFile:false,root,base:'/pet-garden/',envPrefix:[],plugins:[vue()],
   resolve:{alias:{'@':src}},
   define:{'import.meta.env.VITE_MOJING_PVE_TRIAL_PORT':JSON.stringify(withEntry?new URL(story.url).port:'')},
   server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,proxy:{'/api':{target:'http://127.0.0.1:'+mock.address().port}}}})
  await front.listen()
  const port=front.httpServer.address().port
  return {origin:'http://127.0.0.1:'+port,story:story.url,
   close:async()=>{await front.close();await story.close();mock.closeAllConnections();await new Promise(resolve=>mock.close(resolve))}}
 }catch(error){await front?.close();await story.close();mock.close();throw error}
}
if(process.argv[1]&&fileURLToPath(import.meta.url).toLowerCase()===process.argv[1].toLowerCase()){
 const app=await openPveTrialProfile({enabled:process.argv.includes('--play')})
 console.log('墨境独立试玩阵容页，Ctrl+C 停止：'+app.origin+'/pet-garden/student/battle?preview=1')
}
