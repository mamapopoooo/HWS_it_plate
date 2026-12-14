# 墨境 PvE 首个可玩的片段（Windows）
这是本机合成账号的剧情和爬塔试玩，不是首发两章或正式库存。先打昆仑山门和守卷首领，再解锁观山塔第 1 层。每场用三宠下招，战斗共用六宠回合引擎，首次全打完为 35 测试灵币，每只参战宠 60 测试经验。重复通关不再发；刷新保留，关服务后清除。治疗位为试玩占位；正式美术、更多关卡、民俗美食图鉴、正式存档和真实奖励不在这一提交。

使用 Node 22，在项目根运行：
```powershell
$env:NODE_ENV = 'development'
node scripts/qa/pve-story-slice.mjs --play
```
把打印的本机链接打开；Ctrl+C 结束。不要用此入口对外开放。自动化验证：`node scripts/qa/pve-story-slice.edge.mjs`，需要本机 Edge 与 playwright-core。
