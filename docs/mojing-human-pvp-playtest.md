# 在自己的 Windows 上试玩双人六宠

这不是线上开房，不访问学校账户、不消耗货币、不影响 Rank。两个人各操作一侧；排位 AI 演示只开一个玩家窗口。画面沿用已验收的六宠立绘、盾条、治疗和原音效，策略仍在旁边或下方选择。场景只播放服务器已结算的动作，不提前看到对手选择。

1. 切到 GitHub 候选分支，使用已为项目装好的 Windows Node 22、Edge 和 Playwright。若 `playwright-core` 在单独工具目录，把 `MOJING_PLAYWRIGHT_ROOT` 设成该工具目录。
2. 执行 `node scripts/qa/start-six-human-demo.mjs --open-edge`，打开两个独立窗口。
3. 两边都点「开始真人匹配」。分别给每只存活灵宠选招和目标，再点「确认本轮」。先确认的一侧等待，另一侧确认服务端立即执行。若让计时走完，已经保存的招照常执行，未选的灵宠待命。
4. 可以在下一轮刷新任意一个窗口，核对是否还是同一个房间和当前回合。关闭任意窗口或按 Ctrl+C 结束试玩。试玩文件只在本机临时目录，不进入仓库。

自动验收脚本：`node scripts/qa/verify-six-human-matched-edge.mjs`。更细的双方超时、刷新与重启验收见 `node scripts/qa/verify-six-human-pvp.mjs`。

Windows 也可以手动开其他两种测试：

- `node scripts/qa/start-six-human-demo.mjs --open-edge friendly`：两个窗口，终端仅显示这次生成的合成接收码。第一个窗口输入第二个窗口的码发邀请，第二个窗口接受后开打。
- `node scripts/qa/start-six-human-demo.mjs --open-edge ranked-ai`：一个窗口。点击匹配，等待 12 秒后演示高 Rank 找不到对等真人时补明确标示的 AI。12 秒仅用于演示，不是正式服匹配参数。

想用同一个大厅试两种入口，运行 `node scripts/qa/verify-six-pvp-qa-lobby.mjs --open-edge`。两个窗口共用这个本机大厅，可以分别进排位或发/收友谊邀请。排位进行中不能另开友谊赛，友谊赛中也不能再排位。
