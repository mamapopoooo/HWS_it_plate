# Windows 双窗 PvP 试玩包（本机 QA）

只用于 Windows 回环合成试玩；不属于正式构建产物，不使用生产账号、签名、数据库或排行。

准备受审候选的干净 checkout、Windows Node 22 和 Edge。提供同一候选锁文件验过的 Windows `node_modules` 来源，其中已有 `better-sqlite3` 本机同架构/ABI 二进制、`bindings`、`file-uri-to-path`，及一个另行审核过的 `playwright-core` 包目录和精确版本。脚本不安装任何东西，不调用 npm 或下载浏览器。

```powershell
$Node = 'node.exe' # 或已审的 Node 22 可执行文件路径
$Commit = '<完整的 40 位候选提交>'
& $Node .\scripts\qa\build-windows-pvp-playtest.cjs  $Source $Commit $Output $ReviewedNodeModules $ReviewedPlaywrightCore $PlaywrightVersion
& $Node .\scripts\qa\build-windows-pvp-playtest.cjs --verify $Output $Commit
```

- `$Output` 必须不存在、父目录已存在且在源码目录之外；不覆盖旧包。只复制清单中审核过的源、资源和指定依赖运行文件。若构建失败，未完成的临时目录不会成为正式输出。
- 重建验收：进入包目录运行 `Launch-PvP.cmd --check-headless`。需要指定 Node 时先设 `$env:MOJING_NODE_EXE`，否则使用 PATH。双击 `Launch-PvP.cmd` 才打开两个可见 Edge 窗口。
- `manifest.json` 保留 Git 提交、依赖版本、Node ABI、各文件 SHA-256 和大小，不带电脑路径、会话凭据、测试日志或数据库。
- 正常默认模式是合成真人排位试玩，两窗各一个虚构账号，不联网匹配、不计分、不发奖励，仅可在同一进程内刷新续局。
