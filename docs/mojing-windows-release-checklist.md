# 墨境首发候选：Windows 验收清单

基线：候选提交 `b5f00ef95f79867b17081fec9987b8f35d47255f`。以下是隔离结果和放行条件，不是上线批准。普通商店、榜单和校级教师流程保留；不把开发演练误当正式计分。

| 模块 | 候选已有证据 | 放行前必须满足 |
| --- | --- | --- |
| 商店 | 虚构学员购买皮肤、装备后重查仍保留；重复请求防止重复扣款 | 固定品类与标价，切换版本后已购权益不能丢；未实装消耗路径的旧道具不开放购买 |
| 榜单 | 学生只查同年级，匿名显示，旧未用入口关闭 | 无公开名单；不同年级账户、未登录和非学生再次复验 |
| 校级教师 | 隔离环境旧校级入口能对虚构学员发分 | 保持现有校级权限，不默认授予班级权限；新的限班账号和入口暂不挂载 |
| 六宠同场 | Windows Edge 三种尺寸都完成同段 AI 演练，群攻、护盾、治疗、终局断线另有回归 | 玩家亲测确认当前六宠同场版本，不拿旧轮换页面代替；现有离线及 DEV 只读演练不等于正式战绩，无服务器权威结算就不发分、不发奖励 |
| 学币、学习积分 | 虚构题库验证达标、续做、钱包防重；满分周奖与月榜奖只算预览 | 默认不接真实题库、不发真实奖励。真实班级开放和撤回必须经过服务端授权与账本验收 |
| Windows 发版/回退 | Windows 实包和合成造物库完成升级、回读、再升级，见下文 | 固定正式拟用包的摘要，独立确认签名配置、旧会话失效及当前会话可用；仅回退到与当前签名和数据兼容的已验包 |

## b5f00ef 隔离验收记录

- 仓库 Windows 回归：55/55 个测试文件、707/707 项测试通过；`vue-tsc --noEmit` 退出码 0。独立 Windows 实包亦通过类型检查、Vite 构建和清单验哈希。
- 实包 Edge（390、1280 像素，合成学员与管理员）：教师发分及重试、按报价购装与刷新、匿名榜、活动与图鉴只读通过。任务、成就及活动领奖关闭；造物写入关闭，历史读取和管理员审核保留。已拥有但缺立绘的三只宠物按卦象显示，检查中无缺失静态资源或页面脚本错误。

| Windows 隔离实包 | release-manifest SHA-256 | 结果 |
| --- | --- | --- |
| `abce67b1b17c09c441cc7d1654e02994b2b811fd` | `ED05EBCA11D977BA51070C7E5303D2FD6BAA697E50217FB62AE3DFA517C2A70C` | 旧包干净启动后，造物审核因缺 `updated_at` 失败；仅作为回退对照，不是放行候选 |
| `b5f00ef95f79867b17081fec9987b8f35d47255f` | `82D954FE84F4F97547FF0F5A2B5CCB68FD5E7158B59BBC47B04E8371D6D4D170` | 干净启动及历史 005 库升级均通过，管理员可审核 |

在独立合成库中，`abce67b → b5f00ef → abce67b → b5f00ef` 四次真实启动通过。回退阶段只验证 GET：迁移列、审核状态、历史记录及图片关联路径保留；未测旧包审核写入或真实图片文件。切回新版可审核第二条投稿且第一条不变。这不是正式环境回退证据。

## c6027d0 Windows 实包复验

- 测试包源提交：`c6027d088dbf2b43346ed5b7ddfb5bae568a628f`。release-manifest SHA-256：`7251A1FDD0BA12002F9DBEA3D577BB34533EA60AD2B373B0C322688A9F37CBF6`。总 1,400 个文件，其中公开静态 365 个、后端运行文件 108 个。
- 在 Windows Edge，旧 Duel 正常进入；阵容准备可从四只合成持有宠物选三、更换，正式开战仍禁用且该页零写。商店购买和装备刷新、匿名榜、教师发分重试均通过；未发现缺资源、页面错误或外域请求。
- 隔离包使用生产模式，即使设置开发旗标，开发斗法页面与匹配脚本也未编入发布包，匹配及三宠校验接口返回 404。正式 PvE 结果上报仍拒绝。这不是正式站上线验收。
- 本轮未重测生产签名轮换与旧库回退；旧库隔离证据仍仅适用于上节固定版本。正式权威战斗、真实签名、用户整局试玩和发布授权仍是放行条件。

### 隔离签名与回退

两测试包都使用经过审核的隔离签名实现，仅从环境变量读值。以新建合成库复验：c602 缺签名配置拒绝启动；更换测试签名后旧会话返回 401，新会话正常。回退到 b5 时保留新配置，新会话及既有余额正常，旧会话仍返回 401。未核实公开候选自身的签名实现或正式环境配置，不能据此放行。

## 旧版宠物皮肤的 Windows 换版回归

使用两份独立实包和新建的合成库：A 为 `b5f00ef`（manifest `82D954FE84F4F97547FF0F5A2B5CCB68FD5E7158B59BBC47B04E8371D6D4D170`），B 基于 `113a911` 的隔离测试包（manifest `5544A7F52AB7C0D801DE9B818AAF497F1D0BBBD882FA756B0F5FB5016C4571FB`），不是该 Git 提交的原样发布包。

- Windows 三个独立进程 A → B → A：由旧版宠物接口实际购买和装备；两次换版仍读到同一条已购皮肤和装备关联，保留购买后的余额。查询不写库；角色皮肤表没有新增记录。
- 两包内置宠物皮肤目录均为空。此回归仅在隔离库加入一件合成商品，不代表正式商店已上架、当前候选已打包验收或正式回退已获准。

## 同一候选的最短复验

只在测试用 Windows checkout、锁定依赖并使用合成数据；不要指向正式服务或账本。下列 Edge 命令需要本机 Edge 与 Playwright；Playwright 不在仓库依赖里时，将 MOJING_PLAYWRIGHT_ROOT 指向已安装它的独立工具目录。它们不是部署脚本。

- Windows 业务回归：PowerShell 先把 PET_GARDEN_DB 设为 :memory:，再运行 `npm run test:run`，并运行 `npm run build`。
- 六宠 Edge：`node scripts/qa/verify-ranked-practice.mjs`。覆盖宽屏、窄屏及矮屏完整对局，确认只读匹配不计分。
- 战场结算：`node --test scripts/test-aoe-bridge.mjs scripts/test-six-loopback-reconnect.mjs scripts/test-six-memory-replay.mjs scripts/test-six-offline-round.mjs`。覆盖群攻、重放、唯一终局和迟到治疗。
- 用户离线试玩：`node scripts/build-duel-six-offline.mjs <未占用的输出文件>`，在 Edge 打开生成的 HTML。确认同场六只灵宠、近战位移与爪痕、金蜂窝护盾与灰盾条、治疗绿光、静音和整局结算。离线版不验证联网排位与正式余额。
- 离线音效：`node scripts/qa/verify-six-sound.cjs <离线 HTML 路径>`。检查浏览器实际调度普攻、盾、治疗、范围法术以及单次约 540ms 横扫撕裂音，并验证刷新后仍静音；不替代人工听感。
- 已制备两套独立 Windows 测试包时，再运行 `node scripts/qa/verify-windows-unified-gate.mjs <A> <A manifest SHA-256> <B> <B manifest SHA-256> <标签>`；不把合成回退当成生产备份或真实迁移验收。

- 两个 Git 提交均在本机时，可运行 `node scripts/qa/verify-windows-production-inputs.mjs <已验的完整提交SHA> <候选完整提交SHA>`。只有已知 QA 目录及项目说明变化可沿用此前输入证据；共享源码、资源、依赖或发版脚本变化时需要重新构建。此检查不验证正在运行的站点、签名配置或上线授权。

- Windows 一键候选验收：`node scripts/qa/verify-mojing-windows-candidate.mjs`。加 `--full` 会再跑弱网、进程恢复、全量回归、类型、正式构建与已知 QA 标记扫描；`--list` 只列项目。只连本机合成环境，不启动正式服务。输出 `clean:false` 时，只说明当前工作区通过，不代表固定提交已验收。

## 48ecf0b：Windows 复制包复验

基于 `48ecf0b0f2cf20034b4e1f0132ff48d0346f0eea` 的正式模式前端构建与锁定版本的独立安装依赖，复制出 1,400 个文件（108 个运行时依赖包、365 个公开静态文件）。清单 SHA-256：`4CC01876612EBE1A3523E8D2577613CF3E2BA84839E61B8FAFBE3903F9995EB1`。逐一对照静态文件的本机 HTTP 哈希，复制包内独立后端的健康、配置、商品读取都通过；不含审核素材或库文件。包在本机回环用合成库验证，不上 GitHub、不开放访问。

该包只证明复制出的构建能独立冷启动，**未验证正式签名和双物理设备**。六宠真人/AI 对战仍是隔离 QA，不能从这个正式构建包打开；预发布要分别验正式配置和隔离对战入口，不能把两份证据当成已经部署。

## 放行结论

**NO-GO（仍未放行）：** 正式环境签名及旧会话失效、正式六宠服务器权威结算、用户亲测和明确授权的发布目标/范围均未验收。隔离包签名、离线六宠和自动测试不能替代这些门槛。先获准预发布目标和范围；只有人验通过并单独批准上线，才安排发布。正式签名材料、数据库、名单和日志不进公开仓库。

## 2026-12-16 `38bcd50` Windows 隔离包复验

构建输入固定为 `38bcd5026f17ab5603047043b61799556ab1272d`。不读、不复制原签名模块；临时包使用拒绝所有会话的测试替身，无真实登录能力。

- Windows 类型检查与生产构建通过。复制包清单共 1,399 条，SHA-256 `C5B1DA5D7C2119999A9A9772A14CC11104544851B4FA9A394ABCB10A07E1CF16`。
- 隔离检查复核 407 个公开静态和服务端文件（不含签名替身）；正式入口在、旧结算关闭，不带真人/友谊赛、PvE 或学币的测试入口和数据。
- Windows 回环用包外新合成库独立启动，健康、配置和商品目录读取通过。复制脚本完整 HTTP 回执未收回，不把本轮算作全站浏览器、登录、签名轮换或回退验收。

仅本机校验，产物未上传或部署。正式放行仍需独立签名、回退、整局验收和授权。

### 2026-12-16 Windows shop restart replay (source 38bcd50)

- The shop restart harness passed against isolated Windows source. A committed V2 buy with a dropped response replayed the same receipt after restart without another debit; a distinct order charged once; insufficient funds and preview items made no writes.
- A V3 archived skin rejected an old quote without a debit. The paid owner could still equip it, and ownership and equip survived restart.
- Synthetic accounts, SQLite and a test identity adapter only. Not production signing or a two-version package rollback.

### 2026-12-16 actual Windows package switch and recovery

- A: b5f00ef (manifest 82D954FE84F4F97547FF0F5A2B5CCB68FD5E7158B59BBC47B04E8371D6D4D170, 1,400 files / 365 public responses). B: 38bcd50 isolation slot (manifest C5B1DA5D7C2119999A9A9772A14CC11104544851B4FA9A394ABCB10A07E1CF16, 1,399 files / 362 public responses).
- Verified the entire disk trees and public responses, switched to B, forced a localhost 503, and restored A with a full repeat verification. Final test pointer A; two separate synthetic databases. No authenticated shared-wallet or signer rollback established by this test.


### 2026-12-16 shared synthetic shop ledger through rollback

The actual Windows staged server route files from 38bcd50 and b5f00ef were exercised using the shop restart harness's scoped test identity and one newly generated SQLite database, with strictly serial child processes. On 38bcd50 a dropped purchase response and replay charged once, a distinct order charged once, and an archived paid skin was still wearable. b5f00ef was checked read-only: balance, ownership ID and equipped skin were retained, and both the receipt/ledger and entitlement snapshots remained exact. Switching back to 38bcd50 returned the first receipt without a new debit.

Do not reopen purchases on b5f00ef as a transparent rollback: the archived-skin detail field is absent there, and inspection found that this old purchase handler predates the current order-receipt guard. Old-package purchase writes were neither exercised nor approved. Deployed authentication/signing and live data were out of scope.


### 2026-12-16 rollback transaction fence rehearsal

An isolated loopback host using the previous b5f00ef routes loaded the QA-only rollback middleware before routing or parsing request bodies. Only the exact authenticated GET paths for wallet and character shop continued to the old handlers. Eight ordinary requests covering item purchase/replay, skin purchase/equip, other methods and non-allowlisted reads received 503, without changing either wallet, receipt, item or ownership state. The current slot resumed the original receipt without a second debit.

Production remains out of scope: before a live pointer switch, any equivalent outer fence must be enabled and verified before traffic reaches the old process. Keep the old listener inaccessible except through that fence. Do not reopen writes until a compatible package is active and checked.


## 好友邀请试玩与正式版边界（2026-12-16）

- 隔离试玩仅使用预设合成账号。当前学期和班级有效、两人均授权，才能接受邀请创建友谊房。发出后撤回，在本机 Edge 双窗不建房；在合成环境恢复后可打完一局，不发积分、学币或 Rank 分（623be09）。
- 正式学生页：拥有三只宠物只表示阵容准备好。即使隔离试玩的同学期、班级、接收码和双方授权齐备，正式状态接口仍返回两种模式关闭。
- 当前正式包不应包含好友授权读取模块、试玩接入代码或授权表标记。发版检查会拒绝漏带；不把标记扫描当成网络或签名验收。
- 真正试开前，需确认学校、学期、班级范围、双方授权来源及撤回后的入口行为。没有用户的单独批准，不创建正式授权记录或挂载正式入口。

## 2026-12-16 15:30：Windows 新隔离包

- 输入固定为 0d75e2a6747f5770df8faddbd815984aff6d2ecd。由 Git 重新导出构建输入，仅取正式资源；未导出原签名模块、好友授权候选或学校学期授权读取。隔离替身拒绝所有会话，不可用于正式登录。
- Windows 类型检查及 Vite 生产构建通过。从独立复制包冷启动，用新建的合成数据库；健康检查、配置、商店目录可读，未登录的正式斗法状态请求返回 401，两个隔离试玩接口未挂载。
- 清单 1,399 份文件，SHA-256 593B34D59F291A5C682E8904436E1A376E3ACE013AFBE9BE16D9E20560EE70AA。362 个公开文件逐一通过本机 HTTP 与磁盘哈希比对，运行包隔离扫描对比 407 个文件（不读签名文件），含正式入口，不含好友授权模块、六宠真人试玩或 PvE/学币试玩入口。
- 未部署、未接正式账号或正式签名，没有批准上线。正式放行仍需独立授权、用户整局试玩及正式签名与回退验证。
