# 在自己的 Windows 上试玩双人六宠

这不是线上开房，不访问学校账户、不消耗货币、不影响 Rank。两个窗口代表两个虚构玩家；请让两个人各操作一侧。这一版侧重验证对战流程，并非最终画面。

1. 切到 GitHub 候选分支，使用已为项目装好的 Windows Node 22、Edge 和 Playwright。若 `playwright-core` 在单独工具目录，把 `MOJING_PLAYWRIGHT_ROOT` 设成该工具目录。
2. 执行 `node scripts/qa/start-six-human-demo.mjs --open-edge`，打开两个独立窗口。
3. 两边都点「开始真人匹配」。分别给每只存活灵宠选招和目标，再点「确认本轮」。先确认的一侧等待，另一侧确认服务端立即执行。若让计时走完，已经保存的招照常执行，未选的灵宠待命。
4. 可以在下一轮刷新任意一个窗口，核对是否还是同一个房间和当前回合。关闭任意窗口或按 Ctrl+C 结束试玩。试玩文件只在本机临时目录，不进入仓库。

自动验收脚本：`node scripts/qa/verify-six-human-matched-edge.mjs`。更细的双方超时、刷新与重启验收见 `node scripts/qa/verify-six-human-pvp.mjs`。
