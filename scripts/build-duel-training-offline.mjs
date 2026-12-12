import fs from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {build} from 'vite'
import vue from '@vitejs/plugin-vue'
const IDs=['baihu','xuanwu','yangyu','qinglong','zhuque','yinyu']
const portraits=Object.fromEntries(IDs.map(id=>[id,'data:image/png;base64,'+fs.readFileSync('public/pets/'+id+'/form1.png').toString('base64')]))
const result=await build({configFile:false,root:process.cwd(),plugins:[
 {name:'isolated-mojing-offline',enforce:'pre',
   resolveId(id){if(id==='mojing-offline-standalone')return '\0mojing-offline-standalone'},
   load(id){if(id==='\0mojing-offline-standalone')return "import {createApp} from 'vue';import App from '/src/pages/DuelTraining.vue';createApp(App).mount('#app')"},
   transform(code,id){if(!id.endsWith('/src/pages/DuelTraining.vue'))return
      const marker="return import.meta.env.BASE_URL + 'pets/' + art[id][1] + '/form1.png'"
      if(!code.includes(marker))throw Error('Expected portrait provider not found')
      return {code:code.replace(marker,'return ('+JSON.stringify(portraits)+' as Record<string,string>)[art[id][1]]'),map:null}
   }
 },vue()],
 resolve:{alias:{'@':path.resolve('src')}},
 build:{write:false,copyPublicDir:false,assetsInlineLimit:10_000_000,cssCodeSplit:false,
   rollupOptions:{input:'mojing-offline-standalone',output:{inlineDynamicImports:true}}}})
const output=(Array.isArray(result)?result[0]:result).output
const js=output.find(x=>x.type==='chunk')
const css=output.find(x=>x.type==='asset'&&x.fileName.endsWith('.css'))
if(!js||!css||js.imports.length||js.dynamicImports.length||output.length!==2)throw Error('Not a fully embedded bundle')
if(!String(css.source).includes('data:image/webp'))throw Error('The arena background did not inline')
const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src none; script-src unsafe-inline; style-src unsafe-inline; img-src data:; connect-src none;"><title>墨境 · 三宠实战演练</title><style>html{background:#f4eddb}body{margin:0}*,*::before,*::after{box-sizing:border-box}button{cursor:pointer}'+css.source+'</style></head><body><div id="app"></div><script type="module">'+js.code.replace(/<\/script/gi,'<\\/script')+'</script></body></html>'
const corrected=html.replace("default-src none; script-src unsafe-inline; style-src unsafe-inline; img-src data:; connect-src none;","default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none';")
const file = path.resolve(process.argv[2] ?? path.join(tmpdir(), 'mojing-three-pet-offline.html'))
fs.writeFileSync(file, corrected, { flag: 'wx' })
console.log('Offline bundle:', file, '(' + Buffer.byteLength(corrected) + ' bytes)')
