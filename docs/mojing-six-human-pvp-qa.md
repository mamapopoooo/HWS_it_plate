# 六宠真人 PvP 本机验收

仅 Windows 本机 QA，非线上匹配。不改旧 /duel、任何正式入口、账号、Rank、奖励或 V8 画面/音效。依赖 Node 22、Edge、playwright-core；若后者装在独立工具目录，设置 MOJING_PLAYWRIGHT_ROOT。运行 `node scripts/qa/verify-six-human-pvp.mjs`。

两虚构学生由服务端绑定到两侧。进入后只能编辑我方存活灵宠，服务器保存合法草稿。默认策略时间 30 秒，计时由服务端决定；手动确认须完成每个存活槽，确认不可改。双方确认立刻同一次结算；截止时执行已保存草稿、空槽待命，即使两边不在线也继续。不会替填 AI，未同步的浏览器编辑不算提交。不显示对手草稿或锁定动作，只显示对手是否确认；已执行回合才公开。

手动验收：两人分别选技能与目标；一人确认后，另一侧只显示对方已确认，再确认双方应看到同一回合。下一轮只保存一只的行动但不点确认，时间到应只有该行动、其余待命。最后两人都不动，到时全员待命。刷新后仍是同一存档、上一轮不重复执行。

宿主可调用 `openHumanPvpRoom({enabled:true, accounts:[ownerA,ownerB], roomId, state, filename, turnMs})`，账号/对局 ID/归一化状态必须来自服务器自身的可信入场，不由浏览器送；`snapshot(account)`、`draft(account, body)`、`confirm(account, body)` 读取或提交，响应形状为 `{status,value}`；`tick()` 可显式检查但房间会自主计时，`close()` 停计时并关闭数据库。单房 SQLite 夹具暂不覆盖正式匹配、跨机器灾备、课堂授权或正式结算。短期限仅测试用。
