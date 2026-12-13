# 真人六宠 · 权威结果画面 QA

仅本机真人房。Windows Node 22 + Edge + playwright-core 环境执行 `node scripts/qa/verify-six-human-pvp-arena.mjs`；已有独立依赖目录时使用 MOJING_PLAYWRIGHT_ROOT。两个真实浏览器上下文分别由宿主绑定虚构账户。

既有真人选择/确认通过原房接口，不替玩家选，不启 AI。战场为原 V8 的只读沙箱副本，禁本地“执行”与预测时间线，保留同一批角色、布局、盾条、治疗、受击和音效。音效沿用旧开关，实际发声需要在战场内点击开启。玩家身份改变时仅改左右归属标签，同一只宠不会换图。

服务端 /pvp/arena-state 只投影已结算事件与权威血量/盾量/终局；从不包含任一方草稿、锁序、随机种子、真实对局或灵宠实例 ID 或结算指令。公开事件只用左右各三席的固定别名。沙箱只收宿主最新公开数据，无联网；相邻有效回合可以按权威事件播放，同 seq 不重复；重连或错过回合只校准快照，不补播旧特效。原 Git/Library V8、共享房间和正式 /duel 不改，不计 Rank/奖励。供后续宿主接时可复用 renderHumanPvpBoard、renderHumanPvpArenaShell、projectHumanArenaFrame；窄屏确认保持在视口内；不宣称原 V8 技能控件已能提交动作。
