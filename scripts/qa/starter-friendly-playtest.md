# 新手首局 · 本机试玩

在 Windows 项目根目录，用现有 Node 22、Edge 和 Playwright 运行：

    node scripts/qa/verify-six-pvp-starter-friendly.mjs --open-edge

A 号从零持有开始，先点「领取三只试玩灵宠」。A、B 任一方复制自己大厅的合成接收码，另一方用它发起友谊邀请。接受后各自进入房间；每回合选好动作并确认。关任一窗口或 Ctrl+C 退出。

不带参数时全自动验收。两个账号都是虚构的，只监听本机，不计 Rank、不发奖励；退出后清理临时试玩数据。
