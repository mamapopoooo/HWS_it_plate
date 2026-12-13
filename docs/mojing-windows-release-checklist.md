# 墨境首发候选：Windows 验收清单

基线：候选提交 17c3d01。以下是隔离结果和放行条件，不是上线批准。普通商店、榜单和校级教师流程保留；不把开发演练误当正式计分。

| 模块 | 候选已有证据 | 放行前必须满足 |
| --- | --- | --- |
| 商店 | 虚构学员购买皮肤、装备后重查仍保留；重复请求防止重复扣款 | 固定品类与标价，切换版本后已购权益不能丢；未实装消耗路径的旧道具不开放购买 |
| 榜单 | 学生只查同年级，匿名显示，旧未用入口关闭 | 无公开名单；不同年级账户、未登录和非学生再次复验 |
| 校级教师 | 隔离环境旧校级入口能对虚构学员发分 | 保持现有校级权限，不默认授予班级权限；新的限班账号和入口暂不挂载 |
| 六宠同场 | Windows Edge 三种尺寸都完成同段 AI 演练，群攻、护盾、治疗、终局断线另有回归 | 玩家亲测确认当前六宠同场版本，不拿旧轮换页面代替；现有离线及 DEV 只读演练不等于正式战绩，无服务器权威结算就不发分、不发奖励 |
| 学币、学习积分 | 虚构题库验证达标、续做、钱包防重；满分周奖与月榜奖只算预览 | 默认不接真实题库、不发真实奖励。真实班级开放和撤回必须经过服务端授权与账本验收 |
| Windows 发版/回退 | 两套隔离包验证健康故障可切回；合成共享数据保留已购记录 | 固定实际待发布包的摘要，独立确认签名配置、旧会话失效、当前会话可用；只能回退到支持当前签名配置的已验包 |

## 同一候选的最短复验

只在测试用 Windows checkout、锁定依赖并使用合成数据；不要指向正式服务或账本。下列 Edge 命令需要本机 Edge 与 Playwright；Playwright 不在仓库依赖里时，将 MOJING_PLAYWRIGHT_ROOT 指向已安装它的独立工具目录。它们不是部署脚本。

- Windows 业务回归：PowerShell 先把 PET_GARDEN_DB 设为 :memory:，再运行 `npm run test:run`，并运行 `npm run build`。
- 六宠 Edge：`node scripts/qa/verify-ranked-practice.mjs`。覆盖宽屏、窄屏及矮屏完整对局，确认只读匹配不计分。
- 战场结算：`node --test scripts/test-aoe-bridge.mjs scripts/test-six-loopback-reconnect.mjs scripts/test-six-memory-replay.mjs scripts/test-six-offline-round.mjs`。覆盖群攻、重放、唯一终局和迟到治疗。
- 用户离线试玩：`node scripts/build-duel-six-offline.mjs <未占用的输出文件>`，在 Edge 打开生成的 HTML。确认同场六只灵宠、近战位移与爪痕、金蜂窝护盾与灰盾条、治疗绿光、静音和整局结算。离线版不验证联网排位与正式余额。
- 离线音效：`node scripts/qa/verify-six-sound.cjs <离线 HTML 路径>`。检查浏览器实际调度普攻、盾、治疗、范围法术以及单次约 540ms 横扫撕裂音，并验证刷新后仍静音；不替代人工听感。
- 已制备两套独立 Windows 测试包时，再运行 `node scripts/qa/verify-windows-unified-gate.mjs <A> <A manifest SHA-256> <B> <B manifest SHA-256> <标签>`；不把合成回退当成生产备份或真实迁移验收。

## 放行结论

当前没有放行。第一次预发布前要单独批准目标和范围；先完成签名换钥、验证旧会话不能恢复，并核对浏览器与数据回退证据。真实签名、数据库、名单和日志不进公开仓库。用户确认当前战斗试玩并单独批准上线后，才安排发布。
