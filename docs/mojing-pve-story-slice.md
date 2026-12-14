# 墨境 PvE 首个可玩的片段（Windows）
这是本机合成账号的剧情和爬塔试玩，不是首发两章或正式库存。先打昆仑山门和守卷首领，再解锁观山塔第 1 层。每场用三宠下招，战斗共用六宠回合引擎，首次全打完为 35 测试灵币，每只参战宠 60 测试经验。重复通关不再发；默认内存模式下刷新保留，关服务后清除。可选本机模式保留已通关关卡和测试奖励，不恢复进行中的战斗。治疗位为试玩占位；正式美术、更多关卡、民俗美食图鉴、正式存档和真实奖励不在此提交。

使用 Node 22，在项目根运行：
```powershell
$env:NODE_ENV = 'development'
node scripts/qa/pve-story-slice.mjs --play
```
把打印的本机链接打开；Ctrl+C 结束。不要用此入口对外开放。可选存档：用 `node scripts/qa/pve-story-slice.mjs --play --new-save` 创建，重开时把输出的 `--save-slot=...` 加在同一命令的 `--play` 后面。首通存档按固定关卡 ID 保留实际获得的奖励。现有格式会迁移旧三关存档；新格式不能用旧版试玩读取。自动化验证：`node scripts/qa/pve-story-slice.edge.mjs`（Edge 与 playwright-core）及 `node scripts/qa/pve-story-save.check.mjs`（独立 Windows 进程）。

本机战场预览已接昆仑山门、赤鱬候选立绘，并复用狰和陆吾。敌方仍用剪影，观山塔当前用暗色预览，未替代正式塔背景。赤鱬的鱼身人面来自《南山经》，治疗为游戏设定；未更改养成或战斗数据。
