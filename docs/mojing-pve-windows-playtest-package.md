# 墨境 Windows 独立试玩包
这是本机试玩，不是正式平台。里面只有 PvE 两章、观山塔、图鉴与风物卡和测试存档逻辑；没有学生账户、正式钱包、平台服务或已生成的数据库。不用于联网试点。

需要 Windows 和 Node.js 22.13 或更新版本；不需要 npm 安装依赖。用指定候选的干净 Git 工作区生成：
```powershell
node scripts/qa/build-pve-windows-playtest.mjs
```
打开输出的文件夹，双击 `Launch-PvE.cmd`，把窗口显示的本机地址复制到浏览器。默认不保存；想保存的话，在该文件夹用 PowerShell 运行 `.\Launch-PvE.cmd --new-save`，下次用窗口显示的 `--save-slot=...`。关服务后，已通关关卡和测试奖励保留，战斗中途不续接。若 Node 没有在 PATH，可先在同一 PowerShell 设 `$env:MOJING_NODE_EXE` 为 Node 可执行文件的路径。

随包 `manifest.json` 有 Git 提交、文件 SHA-256 和大小，便于对照或保留上一版。打包器只接受干净候选，不覆盖已有包；可把整文件夹复制到另一台 Windows，但存档独立存于本机，不随包转移。更老的程序不保证读新版测试档。
`node scripts/qa/build-pve-windows-playtest.mjs --check` 通过真正复制后的启动入口核对二十关、十张素材、初始零账以及未连接平台服务。
