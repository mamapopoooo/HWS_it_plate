// 仅本机模拟试用：全部请求在内存中处理，无数据库、无上游转发。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const { pets } = JSON.parse(fs.readFileSync(path.join(root, 'docs/seeds/pets.json')));
const economy = JSON.parse(fs.readFileSync(path.join(root, 'docs/seeds/economy.json')));
let tier = 3, balance = 1280, pulls = 0, preferredPet = null;
const server = http.createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  let data = {}; try { data = body ? JSON.parse(body) : {} } catch {}
  const json = (value, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
  if (req.url === '/api/sim/mode' && req.method === 'POST') {
    tier = [1,2,3,4].includes(data.tier) ? data.tier : 3; balance = 1280; pulls = 0;
    preferredPet = pets.find(p => p.id === data.petId && p.tier === tier) ?? null;
    return json({ simulation: true, tier });
  }
  if (req.url === '/api/v2/trainer/me') return json({ trainer: { user_id: 'SIM-GACHA-01', real_name: '模拟试用同学', grade: 7, class_name: '模拟体验班', game_points: balance, fragments: 12 } });
  if (req.url === '/api/v2/pets/my') return json({ pets: [] });
  if (req.url === '/api/auth/me') return json({ user: { id:'SIM-GACHA-01', role:'student', gamePoints:balance } });
  if (req.url === '/api/v2/gacha/draw' && req.method === 'POST') {
    const count = data.kind === 'ten' ? 10 : data.kind === 'single' ? 1 : 0;
    if (!count) return json({error:'模拟器仅接受单签/十连'},400);
    const cost = Math.round((count === 10 ? economy.gacha.ten : economy.gacha.single) * economy.gradeCoef['7']);
    if (balance < cost) return json({ error: '模拟余额不足，请重置' }, 400);
    balance -= cost; pulls += count;
    const normalPool = pets.filter(p => p.tier === tier);
    const pool = preferredPet ? [preferredPet, ...normalPool.filter(p => p.id !== preferredPet.id)] : normalPool;
    const results = Array.from({ length: count }, (_, i) => {
      const pet = i < 2 ? pool[i % pool.length] : pets[i];
      return {pet_id:pet.id,tier:pet.tier,is_new:i%2===0,fragments:i%2?3:0};
    });
    return json({ simulation:true,results,newPoints:balance,pityCount:pulls,cost });
  }
  return json({error:'SIM：未提供此接口；禁止转发真实后台'},503);
});
server.listen(3174, '127.0.0.1', () => {
  console.log('SIM后台 http://127.0.0.1:3174，仅内存夹具，不连接生产');
  const vite = spawn(process.execPath, [path.join(root,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','3173','--strictPort','--force'], {cwd:root,stdio:'inherit',env:{...process.env,API_PROXY_TARGET:'http://127.0.0.1:3174'}});
  vite.on('exit', () => server.close());
  const stop = () => { vite.kill();server.close(); };
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  console.log('试用入口 http://127.0.0.1:3173/pet-garden/docs/art/ink-gacha-20261203/preview.html');
});
server.on('error',e=>{console.error(e.message);process.exitCode=1});
