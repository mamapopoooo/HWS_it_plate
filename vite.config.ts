import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

const plazaQA: Plugin = {
  name:'local-cloud-plaza-qa',apply:'serve',
  configureServer(server){
    const directory=process.env.MOJING_LOCAL_PLAZA_ROOT
    const types: Record<string,string>={'index.html':'text/html; charset=utf-8','walk-sprite.js':'text/javascript; charset=utf-8','assets-manifest.js':'text/javascript; charset=utf-8'}
    for(const stem of ['plaza-background','battle','gacha','gate','market','pets'])types['assets/'+stem+'.webp']='image/webp'
    server.middlewares.use((req,res,next)=>{
      const prefix='/pet-garden/__qa/cloud-plaza/'
      if(!req.url?.startsWith(prefix))return next()
      const key=req.url.slice(prefix.length)
      if(process.env.VITE_MOJING_LOCAL_PLAZA!=='1'||!directory||req.method!=='GET'||!/^127\.0\.0\.1(?::[0-9]+)?$/.test(req.headers.host||'')||
        !['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress||'')||!Object.hasOwn(types,key)){
        res.statusCode=404;res.end();return
      }
      try{
        const bytes=readFileSync(resolve(directory,key))
        res.setHeader('Content-Type',types[key]);res.setHeader('Cache-Control','no-store')
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts")
        res.end(bytes)
      }catch{res.statusCode=404;res.end()}
    })
  },
}

export default defineConfig({
  plugins: [vue(), plazaQA],
  base: '/pet-garden/',
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  server: {
    port: 3001,
    host: process.env.VITE_MOJING_LOCAL_PLAZA === '1' ? '127.0.0.1' : true,
    proxy: {
      // 与生产 nginx 的 `location /api/` 保持一致：前端一律请求 /api/*，
      // 不再 rewrite 去前缀，避免 dev 能跑、生产 404 的前缀分裂。
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:3002',
        changeOrigin: true
      }
    }
    // dev 不能设 immutable：源码路径（Login.vue 等）没有 hash，缓存一年等于改代码不生效
  },
  // 只有 preview / 生产才全是带 hash 的产物，可以放心 immutable
  preview: {
    headers: {
      'Cache-Control': 'public, max-age=31536000, immutable'
    }
  },
  // 构建配置 - 静态资源添加 hash
  build: {
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) => {
          const info = assetInfo.name.split('.')
          const ext = info[info.length - 1]
          if (/\.(png|jpe?g|gif|svg|webp|ico)$/i.test(assetInfo.name)) {
            return `assets/images/[name]-[hash][extname]`
          }
          return `assets/[name]-[hash][extname]`
        }
      }
    }
  }
})
