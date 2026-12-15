# 墨境首发容量：Windows 本机排位基线

在 Windows 仓库中运行 node scripts/qa/verify-six-pvp-capacity.mjs。程序只在 127.0.0.1 打开开发 QA 大厅，在临时 SQLite 中使用 300 个虚构账号，结束后关闭服务和清理本轮数据。不导入正式账号、不访问正式站。人数是虚拟会话数，不是浏览器实例数。

每波依次并发切到排位、进队、读排队状态、读取自己对局、再次进队确认返回原房。所有人放在同档，专测真人房上限；不配置 AI。50 人要求正好 25 间房，每间恰有两人且各自只进入一间房；75 人要求 37 间房和一人等待。已匹配会话必须读到与配对一致的视角，重试不造新房。

| 本机一次实测 | 真人房 | 等待 | 同一波加入请求 p95 | 对局快照请求 p95 |
| --- | ---: | ---: | ---: | ---: |
| 50 会话 | 25 | 0 | 442 ms | 57 ms |
| 75 会话 | 37 | 1 | 609 ms | 59 ms |

这不是玩家等到对手的时间，也不是正式机器的容量结论。该波未覆盖真实登录、混合业务、完整出招结算、恢复、限流或安全验收。下一阶段组合登录、学习、商店、排行榜、排位/友谊/AI 终局、同场恢复等负载，单独度量玩家匹配等待；经另行批准后在目标配置使用虚构账号复验。


## 完整真人对战并发：正常请求、一次重启

使用同一脚本加 --battles。每名参测玩家给存活灵宠提交普通出招计划，首轮草稿写完后关闭并重开回环大厅；重新进入后比对同一房、原回合、原截止时间和自己的草稿。每轮双方正常确认后再用原确认 ID 重试；双方读到同一终局和同一结算序号，每个回合只增加一次。

| 一次本机实测 | 完整对局 | 权威回合数 | 恢复原房会话 | 确认请求 p95 |
| --- | ---: | ---: | ---: | ---: |
| 50 会话 | 25 | 150 | 50 | 294 ms |
| 75 会话 | 37 | 222 | 74 | 392 ms |

75 人中的最后一人保持等待；压测不开镜像。整个会话数据均虚构；只确认 PvP 对局结算，不代表正式 Rank、钱包、登录、学习或商店混合负载通过。同一台 Windows 回环，未用正式服务器。

## 2026-12-16 Windows 复测（北京时间）

代码基线：`07b7edd7fed3da97e287be13f85dd6efc5634092`。以下为 Windows 本机回环的两次独立测试，全部使用虚构数据。

- `node scripts/qa/verify-six-pvp-capacity.mjs --human-priority`：300 个虚构账号中，50 个会话同时进队，25 间真人房；重启后 50 个会话恢复原房与草稿，50 个有效回合各结算一次，镜像 0、错误 0。进队请求 p95 442 ms，恢复请求 p95 143 ms，确认请求 p95 185 ms。非终局测试。
- `node scripts/qa/verify-windows-mixed-capacity.mjs --sustain`：300 个虚构账号完成登录；50 会话（24 排位、12 学习、8 商店、6 查榜）混合演练 5 分钟，3,390 次业务请求通过（不含初始 300 次登录）。12 间真人房完成，24 份测试 Rank 回执；学币与购买重试不重复入账，旧钱包、课堂积分、正式 Rank 与正式库存无写入。匹配观察 p95 1.051 秒，含 1 秒轮询。第 60 至 240 秒内，每个 30 秒窗口均有 50 个活跃会话。请求起点至少间隔 50 ms，实测最多 1 个 HTTP 请求在途，不是 50 路 HTTP 并发。

本次没有测试正式站、公网或实际运行配置，也不证明友谊赛或镜像承载能力。

### Friendly-room capacity, separate Windows loopback check

On baseline `63ab1db` plus `scripts/qa/verify-friendly-capacity.mjs --run-qa`, 50 synthetic sessions formed 25 distinct invitation-only rooms. The candidate HTTP listener and room service were restarted after drafts; all 50 authenticated again and recovered their original room, team, deadline and private draft. Retrying each confirmation returned the same receipt; each room stored exactly one round. 375 successful requests; accept p95 312 ms, restore 72 ms, confirmation 180 ms. These are loopback request times, not public-network capacity or production pilot approval. The check covers the first round, not complete friendly matches.
