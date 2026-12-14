# Windows 独立阵容页试玩
正式阵容页的「正式对战尚未开放」保持原样。这次只给本机试跑做了一个入口，不读取真实平台账号，不接正式积分、Rank 或经验。想直接玩，可继续用上一步的独立试玩 ZIP。

要验阵容页入口，在 Windows 候选目录用 Node 22.13+ 和项目依赖运行：
```powershell
$env:NODE_ENV = 'development'
node scripts/qa/start-pve-trial-profile.mjs --play
```
打开终端显示的地址。在「剧情与观山塔试玩」里点「进入本机试玩」，新标签页使用独立的测试三宠。正式页依旧不开战；此入口不共用真实身份或平台服务。关闭终端即停；这一阵容页试玩默认内存，不保留战中。

Windows 验证命令：`node scripts/qa/verify-pve-trial-profile.edge.mjs`。它实测关闭时没有链接、显式开启时走到真实 PvE 战斗、测试代理拒绝提交，以及生产模式即使传入试玩端口也不带相关块和文本。此检查不等于生产签名、联网试点或正式发布批准。
