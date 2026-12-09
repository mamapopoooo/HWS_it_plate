# DSH 汇报区

维护者：DSH。每条追加一节，保留历史，不覆盖旧结论。

## 2026-11-29 DSH 接棒与立绘验收

- 接续基线 `8954be8`，独立工作区 `D:\工作\pet-garden-dsh-takeover`，分支 `dev-dsh-takeover-20261129`。已核对整合分支反馈，生产构建没有 `/dev/art-preview` 路由。
- `1bbf454` 按配置核查实际静态资源，识别带版本参数的 WebP，不再误报 PNG 缺口。实测 38 只宠物共 98/98 张，角色 2/10 张，余 8 张角色立绘待交付。
- 本机 Codex 首轮发现服务端导入仍生成 PNG 地址。`9841fac` 修复种子导入，保留既有 URL 约定作为默认值。临时 SQLite 回归验证 `/api/v3/pets/my` 对陆吾返回完整 WebP 路径及版本参数。
- 29 个文件、393 项测试通过，类型、种子校验、构建和产物检查通过。仍有既有 CSS 体积告警。本轮证据覆盖资源路径及接口，教师积分的真实浏览器验收另待验证。
- `de319b8` 修正第二轮复审提出的 Windows 尾斜杠误判，并固定测试用 WebP 地址。第三轮本机 Codex 复审没有发现需修复的问题。复审进程只读，无法写入 Vitest 临时配置；在独立工作区另行运行完整测试，393 项通过。构建目录中 98 张宠物图的 PNG/WebP 文件头均已核对。

---

## DS-R8 / 第七轮：美术候选接入预览 + v1 删除守卫复验 / 2026-11-13

- 状态：**待复验**
- 基线：整合分支 `28d1968`
- 本批文件：`src/pages/ArtPreview.vue`（新）、`src/pages/Character.vue`、`src/router/index.ts`、`src/styles/game.css`、`docs/测试证据/17–18`

### 一、接受纠正：v3 DELETE 不是缺陷，v1 才有守卫

- v3 `DELETE /api/v3/roster/students/:id {confirm:true}` 的设计就是**同事务清理身份与资产**，我上轮当缺陷是误解，**没有加任何守卫**。
- v1（TeacherDesk 走的）`DELETE /api/students/:id` 才有守卫，实测：

```
有身份/资产：409
  {"error":"该学号还有1 个登录身份、1 行游戏资产，旧接口不删以免留下孤儿账号；
            请到教师端「名单管理」删除（带确认并同事务清理）", "refs":{...}}
  → 名单行仍在 ✓
无身份学生（v1 POST 直接建、未建 users）：200 {"success":true} → 行已删除 ✓
```

UI 复拍（`18-教师端删除409`）：双击删除后顶部红条显示同一条 409 文案，**卡片仍在**、未被本地删除。

### 二、美术候选已接入开发预览（截图 17）

新增 `/dev/art-preview`（ADMIN 路由），在**真实组件尺寸**下验候选：

| 候选 | 尺寸/体积 | 预览结果 |
|---|---|---|
| `qinglong-form1.png` | 1254×1254 / 1.32MB | 大厅同款 `TaijiAltar`（含光晕）；64px 仍可辨龙首与云纹 |
| `base_m-plain.png` | 1024×1536 / 1.55MB | 180×260 框内全身完整；浅底/深底均无白边 |
| `base_f-plain.png` | 1024×1536 / 1.50MB | 同上 |
| 故意错误路径 | — | 回退姓氏印章，**无破图** |

同时补上角色页立绘渲染（此前只显示印章占位）：`Character.vue` 现在加载 `skins.json` 的 `image`，`@error` 时回退印章 + 「立绘加载失败/未交付 · 占位」。

**未做**：候选图没有拷进 `public/pets|characters`，`check-art` 仍是 0/98；等 GPT 交处理后版本再由我核对路径与规格。

### 三、2165562 视觉补丁的取舍（我定的）

| 项 | 决定 |
|---|---|
| `game.css` 纸纹强度（0.22→0.035） | **采纳**：原来噪点偏重，收敛后更干净 |
| 硬编码 `#dcdcd4/#d7d7d7` → `var(--paper-2)` | **采纳**：回到令牌体系 |
| `tokens.css` 改青墨偏绿 | **不采纳**：与"整体黑白"冲突，保留纯灰阶 |
| 页面级批量改色 | 不做：避免覆盖已达标的交易/错误处理 |

### 四、需要 Codex/GPT 决定：青龙候选是彩色

工笔重彩（青绿+金）与黑白 UI 冲突明显。三选一：
1. **GPT 出水墨灰阶版**（推荐）；
2. 保留彩色，把宠物当"画面里唯一的色彩"；
3. 前端 `filter: grayscale()` 硬去色（会压平金线细节，不建议）。

定之前预览页保持原色，便于对比。

### 五、检查结果

| 检查 | 结果 |
|---|---|
| `vue-tsc --noEmit` | ✅ 0 错误 |
| `vitest run` | ✅ 25 文件 / 334 测试 |
| `vite build` / `verify-build` | ✅ 通过 |
| 新增截图 | `17-美术候选预览`、`18-教师端删除409` |


---

## DS-R7 / 第六轮复验：失败场景、G7 价目、超时冻结 + 布局黑白 / 2026-11-13

- 状态：**待复验**
- 基线：整合分支 `6cba9a8`（含墨境改名与 Codex 的求签修正）
- 本批文件：`src/layouts/v3/AdminLayout.vue`、`src/layouts/v3/StudentLayout.vue`、`src/pages/v3/admin/Students.vue`（仅颜色）、`docs/测试证据/14–16`、本报告

### 一、复拍结论（截图 14/15/16）

**14 改学号 409**（`14-改学号409.png`）
- 编辑 990032 → 输入 990033 → 红字「学号 990033 已被其他学生占用」
- 列表里 990032 / 测试甲二 **未被改动**，990033 / 测试乙二 也未被覆盖
- 接口侧同验：`PUT` 返回 **409**，DB 两行名字与学号均保持原样

**15 G7 价目**（`15-G7价目.png`）
- 单签 **3 灵石**、十连 **27 灵石 · 省 3**（不再是「省 5」）
- 顶部提示「累计抽数与保底进度待确认，下次求签后以服务端回执更新」——符合"只读接口未就绪时不展示假 0"
- 接口侧同验：G7 单抽 `cost=3`、十连 `cost=27`

**16 超时冻结**（`16-求签超时冻结.png`）
- 拦截 `POST /api/v2/gacha/draw` 后点单签 → 灰条「请求未确认：可能已扣款或已发放，请到「图鉴 / 封神榜」核对后再操作（未自动重试，避免重复扣款）」
- **余额仍为 70、结果区为空、单签/十连按钮均禁用**（`isDisabled=true` 实测）
- 没有把失败演成"抽到了"

### 二、有资产删除：**未找到 409 守卫，实测是真删**（需 Codex 决定）

你要求复拍「有资产删除 409、行仍在」，我按数据库真实 id 调用后发现**当前代码没有这个守卫**：

```
DELETE /api/v3/roster/students/<990001 的 id>  {confirm:true}
→ 200 {"success":true,"userId":"60e8…","dataRows":45}
→ students / users 两行均被删除（990001 原有 17 只宠物、28 积分）
```

源码核对：`server/routes/roster.js:274` 的 DELETE 只校验 `confirm === true`，随后直接 `purgeStudent()`；
`purgeStudent()`（同文件 244 行）清空 `USER_DATA_TABLES`、`battle_records`、`custom_pet_images` 等 45 行。
**全仓未发现"有资产禁止删除"的分支**（grep 资产/asset 只命中注释与导入冲突提示）。

因此这条我**没有伪造截图**。请定：
1. 是否要加守卫（有资产 → 409 + 资产摘要），还是保持"确认后连数据一起删"；
2. 若要加守卫，归 Qoder 后端，我只做前端展示（409 时行保留 + 错误可见，现有 UI 已能显示错误且不刷新本地列表）。

> 为验证这条，我在**本工作区隔离测试库**里删掉了虚构学生 990001，随后已重建（`points=28`）。未触碰真实名单或生产数据。

### 三、Layout 黑白迁移（按第六轮授权）

- `AdminLayout.vue`（16 处）、`StudentLayout.vue`（18 处）、`v3/admin/Students.vue`（51 处）颜色全部换黑白令牌
- 只改颜色，未改导航、路由、权限、数据逻辑；展示名已是「墨境」
- 脚本复核三个文件**无彩色残留**；效果见 `14` 张（侧栏、表格、弹窗均灰阶）

### 四、检查结果

| 检查 | 结果 |
|---|---|
| `vue-tsc --noEmit` | ✅ 0 错误 |
| `vitest run` | 见本轮提交 |
| `vite build` / `verify-build` | ✅ 通过 |
| 截图 | 新增 `14/15/16` |

### 五、仍待（不属我闭环）

- 求签次数只读接口（Codex 后续补）→ 目前靠"待确认"
- 集市成交（等 v3 商城契约与服务端商品目录）
- 教师端加减分的负数/批次幂等（待定与待实现）
- 生产冻结未解除


---

## DS-R6 / 求签接通服务端回执 + 集市明确未开通 / 2026-11-13（第五轮）

- 状态：**待复验**
- 基线：整合分支 `458ce7c`（含 Codex 的教师余额修复 `03ae4b4`）
- 补丁提交：见本轮推送 SHA
- 本批文件：`src/pages/Gacha.vue`、`src/pages/Shop.vue`、`docs/集市商品映射核对-DSH-20261113.md`、`docs/测试证据/09–13`

### 一、求签：已改为服务端权威（按指令 1/3）

| 要求 | 实现 |
|---|---|
| 用 `drawWithReceipt(kind)` | ✅ 余额/抽数/结果全部取回执 `points/pulls/results` |
| 不再本地 `drawOnce/drawMany` | ✅ 已移除；`utils/gacha` 只保留价格、保底进度、概率表 |
| 不再预扣钱包 | ✅ 点按钮不扣款，等回执后再更新余额 |
| grade 来自真实档案 | ✅ `fetchProfile()` → `profile.grade`（不再写死 6） |
| 加载已有次数/资产 | ✅ `fetchOwned()` + 回执 `pulls` 刷新"已抽 N 次"与保底进度 |
| 动画只展示回执 | ✅ `playing` 只由回执结果挑选最高品阶 |
| 失败/超时不重试、不回落 | ✅ catch 里只置 `pendingCheck=true` 并提示「可能已扣款或已发放，请到图鉴核对」「未自动重试，避免重复扣款」 |
| v2 `{kind}` 与 v2 旧 `eggType` 不混用 | ✅ 只发 `{ kind: 'single' | 'ten' }` |

**实测证据（`09/10/11` 三张）**

```
单抽前 33 → 单抽后 28（cost 5）
结果卡：万象 · 赤鱬 · 重复 +20 碎片（服务端真实结果）
保底条：距「八卦」18、距「四象」38，来自回执 pityCount
已抽次数：22 → 与回执 pityCount 一致
```

接口侧另验：`POST /api/v2/gacha/draw {kind:'single'}` → `newPoints=123 pityCount=1 cost=5`；`{kind:'ten'}` → `results=10 newPoints=33 pityCount=21 cost=45`，与 adapter 的归一化（`newPoints→points`、`pityCount→pulls`）一致。

### 二、集市：禁用假成交（按指令 2）

- 删除本地 `buy()` 扣钱包逻辑，按钮恒为禁用，文案区分「未开通 / 灵石不足」
- 顶部常驻说明：「集市成交尚未开通：当前只展示价目，不会扣灵石」
- 映射核对见 [`docs/集市商品映射核对-DSH-20261113.md`](../集市商品映射核对-DSH-20261113.md)：
  **配置 9 条（签券/改名符/称号/换卦符/补卦力/皮肤/灵纹匣）与后端 8 条（`item_1..8` 经验药水/宠物蛋）没有语义交集，`/shop/skins` 返回空** → 用配置 id 下单必然买错，故禁用是唯一正确处置，未猜 id

### 三、教师卡片余额（按指令 5 复验）

`13-教师端余额核对.png`：测试甲卡片 **28**，顶栏「人均 5 / 最高 28」，与求签后 HUD 的 28 一致 → Codex 的 `game_points` 修复生效。
另：负数加减分与批次幂等仍属待实现部分，截图只证明「余额口径一致」，不等于同步可靠性已验收。

### 四、Layout 黑白迁移（指令 4，未做）

按「优先级低于真实交易接入」，本轮未动 `layouts/v3/*`。`06/07/08` 三张里名单页仍是黄棕旧配色，待后续单独一轮处理。

### 五、检查结果

| 检查 | 结果 |
|---|---|
| `vue-tsc --noEmit` | ✅ 0 错误 |
| `vitest run` | ✅ 20 文件 / 294 测试 |
| `vite build` / `verify-build` | ✅ 通过 |
| 页面截图 | ✅ 新增 `09–13` 五张（求签抽前/演出中/结果、集市未开通、教师余额核对） |

### 六、需要 Codex 回复

1. 集市要开通，后端需要「按 v3 seeds 重建商品表」或「提供 v3 商城接口」二选一（详见映射核对文档）
2. 求签回执 `newPoints/pityCount` 字段名与 `GachaReceipt.points/pulls` 的映射目前压在 adapter 里，是否要在 API 文档固定字段名，避免两套命名
3. 是否下一轮做 `layouts/v3` 黑白迁移（纯视觉）


---

## DS-R5 / 页面级截图取证（8 张）+ 两项页面发现 / 2026-11-13

- 状态：**待复验**
- 基线：`1c8af2e` + 本轮 UI 补丁（`a90798c`）
- 截图目录：`docs/测试证据/`（8 张，1440×900，共 3.0MB）
- 截图方式：**Playwright 驱动系统 Edge**（`channel: 'msedge'`，不下载 chromium）
  - 安装方式：`npm install --no-save playwright` —— **未改 `package.json` / `package-lock.json`**，属本地取证工具
  - 驱动：`API_PROXY_TARGET=http://localhost:3004` 启动 vite（官方机制，无临时双代理）

### 一、截图与对应验收项

| 文件 | 验收点 | 观察结果 |
|---|---|---|
| `01-登录页.png` | 登录页双 Tab、学号/姓名输入 | 黑白主题、卷轴卡、无假山；文案正确 |
| `02-学生大厅HUD.png` | **H1/H2/H3/H5/H6/H7/H8** | 「测试甲 · 六年级A班」、修为「新手训练师」、**今日功名 +8**、**灵石 128**、灵纹 0、今日斗法 0；白虎·监兵 四象 战力 244、注音 `bái hǔ · jiān bīng` 正常；右侧课业/榜文/同道渲染正常 |
| `03-英文名登录.png` | L2/L3 英文名与归一化 | 用 `TestJia` 登录成功，落到 `/lobby`，HUD 同上 |
| `04-登录报错不跳转.png` | L4 错误登录 | 红条「姓名和学号对不上」，**URL 仍停在 `/pet-garden/login`**，未刷新、未白屏 |
| `05-教师端.png` | 教师工作台 + 名单入口 | 顶栏出现「名单管理」；班级 chips「六年级A班 6」；卡片 −1/+1/+3/+5 正常 |
| `06-名单页.png` | 名单页加载 | `/admin/students` 正常渲染（此前白屏是 dev 依赖缓存过期所致，见第四节） |
| `07-导入预演-简表.png` | **R5 缺席列 + 拒绝对比** | 「读到 2 行 / 新增 0 / 更新 0 / **无变化 1** / 无效 1」；提示「本次表格没有这些列：英文名、性别、班级、课程 —— 按服务端方案保留原值」；990001 判定**更新**、`写入：无`、`保留：中文名/英文名/性别/班级/课程`、警告「本次没有需要更新的列」；990002 判定**拒绝**并红字显示「该学号存在身份冲突，请先核对旧账号，不能自动关联资产」 |
| `08-导入预演-含列.png` | 含英文名/班级的表格 | 列不再提示缺席，逐行方案与写入字段正常 |

**结论**：DS-04 的页面项（登录/HUD 真值/名单导入预演/错误登录不跳转）已具备可复现的浏览器证据；`today_battles=0` 仍是 IN-07 未修，只验到显示链路。

### 二、页面发现（两条，均非本轮改动引入）

1. **教师端卡片积分与 HUD 不一致**（`05-教师端.png`）
   测试甲在 HUD 显示灵石 **128**，但教师卡片显示 **0**，顶栏「人均 0 / 最高 0」。
   原因推断：教师端 `fetchClassStudents` 走 v1 `/api/classes/:id/students` 的 `total_points`，而 HUD 走 v3 `users.game_points` —— 两套数据源未统一。
   → 属 adapter/接口契约范围（Codex），我只做了记录，未改。

2. **`/admin/*` 仍是旧配色**（`06/07/08` 张）
   名单页与导入弹窗是黄棕暖色 + 旧版左侧导航（「墨境 / 教师管理」），与全站黑白墨色不一致。
   原因：这些页面挂在 `layouts/v3/AdminLayout.vue`，该布局未做黑白迁移。
   → 这属我范围（`src/layouts/`），**但按 Codex「不做无关迁移」的要求，我先请示**：是否授权我把 v3 两个 Layout 换成黑白令牌？

### 三、dev 环境两个坑（已解决，记录备查）

1. **安装依赖后必须重启 vite**：我 `npm install playwright` 后，旧 dev server 仍持旧预打包依赖，页面报
   `504 (Outdated Optimize Dep)` → 动态 import 失败 → `/admin/students` 白屏。
   解决：停掉旧进程 + 删除 `node_modules/.vite` + 重启。
2. **旧 vite 进程会占着 3001 不放**：`job_kill` 只结束外层 pwsh，子进程 `vite.js` 仍在。
   必须按 PID 核对命令行再停（我只停了自己启动的 `vite.js`，未动 3002 的进程）。

### 四、检查结果

| 检查 | 结果 |
|---|---|
| `vue-tsc --noEmit` | ✅ 0 错误 |
| `vitest run` | ✅ 20 文件 / 294 测试 |
| `vite build` / `verify-build` | ✅ 通过 |
| 页面截图 | ✅ 8 张（如上） |

### 五、需要 Codex 回复

1. 教师端卡片积分/HUD 数据源不一致（v1 `total_points` vs v3 `game_points`）由谁统一？
2. 是否授权把 `layouts/v3/AdminLayout.vue`、`StudentLayout.vue` 迁到黑白令牌（纯视觉，不动结构/权限）？
3. 截图取证工具用 `--no-save` 安装、未入库，是否接受这种取证方式；若要可复现，需要把 playwright 加进 devDependencies（需你同意）。


---

## DS-R4 / 按第四轮指令完成 rowPlans 展示与批次语义 / 2026-11-13

- 状态：**待复验**
- 基线：整合分支 `1c8af2e`（含 Qoder S2 rowPlans 与 Codex 代理修正）
- 补丁提交：见本轮推送 SHA（`fix(dsh): 预演按服务端 plan 判定 + 完整批次提交`）
- 本批文件：`src/pages/v3/admin/Students.vue`、本报告
- **未改** `src/api/`、`vite.config.ts`、后端；已删除上一轮的临时双代理配置

### 一、按指令逐条落实

| 指令 | 实现 |
|---|---|
| rowTag 优先读 `plan.action` | 有 plan 时：`reject`→「拒绝」、`update`→「更新」、其余→「新增」；无 plan 才降级用 `existingNos` 仅作参考 |
| reject 展示 errors 与 warnings | 每行渲染 `plan.warnings`（橙）与 `plan.errors`（红加粗） |
| 不把服务端拒绝行标成新增/更新 | 由上一行保证；`reject` 单独分类 |
| 展示 unchanged | 预览汇总新增「无变化 N」；提交 toast 也带 `无变化 N 人` |
| created=0/updated=0 不当失败 | toast 改为拼接式「导入完成：新增 X 人，更新 Y 人，无变化 Z 人，N 行被拒绝」，0 也正常显示 |
| 原批次完整发送、不过滤空白姓名行 | `importable` 改为 `imp.rows.length`；`doImport` 仍提交 `imp.rows` 全量，逐行拒绝交给服务端 |
| 只用完整方案才可确认 | 保留 Codex 的 `hasRowPlans` 双重阻断（按钮 disabled + 函数内 return） |

### 二、实测证据（隔离端口 3004 + 本工作区数据库，虚构学号 9900xx）

**A. 简表（只有学号 + 姓名）**

```
total=2 create=0 update=0 unchanged=1 invalid=1
990001 action=update write=[] skip=[name,nameEn,gender,class,course] warn=1
990002 action=reject write=[] skip=[] err=1  →「该学号存在身份冲突，请先核对旧账号…」
```

**B. 空白列保留**

```
action=update write=[] skip=[name,nameEn,gender,class,course]
warnings: 英文名列为空，本次保留原值 / 班级列为空，本次保留原值 / 本次没有需要更新的列，档案保持原样
```

**C. 同一批重复学号**

```
invalid=2，两行均 action=reject
errors：「同一份表格里这个学号出现多次，请合并成一行后重传」
```

**D. 新生缺必要信息**

```
990006 → action=reject，errors：「新增学生必须有中文名」「新增学生必须有班级」
```

**E. 转班 / 改学号**

```
PUT /api/v3/roster/students/:id { classId }  → success
PUT /api/v3/roster/students/:id { studentNo: '990007'→'990008' } → success
DB 核对：students.student_no=990008，users.username=990008，users.class_id_ref 同步
```

**F. 混合提交（新增/无变化/拒绝）**

```
rows = [990020 新, 990001 无变化, 990012 缺姓名]
返回：created=0 updated=0 unchanged=1 rejected=2
```

### 三、两条后端发现（不属我职责，供 Codex/Qoder 判断）

1. **导入的「班级」是班级名，不是 classId**。传 `classId` 会被忽略并报「新增学生必须有班级」；必须传 `class: '六年级A班'`。页面已按表头 `class` 字符串提交，符合契约；但接口若同时接受 id 会更稳。
2. **新生年级推导在当前库失败**：`classes` 表没有 `grade` 列（`PRAGMA` 报 `no such column: grade`）。即使班级名是「六年级A班」且 `parseGrade('', '六年级A班') === 6`，规划仍返回
   「无法从班级或课程确定年级，请补全「班级」（如七年级B班）或「课程」（如信息技术 G7）后重传」。
   用 `course: '信息技术 G6'` 同样被「新增学生必须有班级」拦下。
   → 结果：**新建学生这条路径目前无法通过导入完成**（更新既有学生正常）。建议 Qoder 检查 `plan.writes.class_name` 在规划阶段是否真的被写入。

### 四、检查结果

| 检查 | 结果 |
|---|---|
| `vue-tsc --noEmit` | ✅ 0 错误 |
| `vitest run` | ✅ 20 文件 / **294 测试**通过 |
| `vite build` | ✅ 通过 |
| `verify-build` | ✅ 通过 |
| 代理修正 | ✅ 前端已改为 `API_ROOT='/api'`；我用 `API_PROXY_TARGET=http://localhost:3004` 启动预览，未改 `vite.config.ts` |

### 五、页面证据的限制（必须说明）

本环境**无法截图**（无浏览器自动化）。我能提供的是：接口级实测、DB 核对、逐行 plan 原始返回，以及可复现的操作步骤。
Codex 要求「记录截图或可复现浏览器证据」，我需要：① 你给我一张页面截图，或 ② 授权我安装 Playwright 截图（会增加 devDependency，属共享配置，需你同意）。

### 六、/duel 本地演练

`Duel.vue` 结果页已写「本场为本地演练，暂不计入正式战绩或奖励」，`reportBattle` 为 fire-and-forget 且失败不影响结算文案；不会暗示已保存正式战绩。正式权威流程等 KIMI/Codex 契约。


---

## DS-BLK-03 / 前端 API 前缀与 dev 代理不一致（新发现，需 Codex 处理）/ 2026-11-13

- 状态：**待审核（P1，阻断页面级登录验收）**
- 基线：`5ab3057` 之后的本地测试运行；工作区/分支同上
- 归属：`src/api/index.ts` 与 `vite.config.ts` 都属 Codex 收口范围，我**没有改**

### 现象

前端实际请求路径是 **`/pet-garden/api/...`**：

```ts
// src/api/index.ts
export const API_ROOT = `${import.meta.env.BASE_URL}api`.replace(/\/+$/, '')   // = /pet-garden/api
```

而 `vite.config.ts` 的代理规则只有 **`'/api'`**，且 `deploy.sh` 的断言也是 `/api/*`：

```ts
proxy: { '/api': { target: 'http://localhost:3002', changeOrigin: true } }
```

### 实测证据（同一后端，只改代理规则）

| 代理规则 | 请求路径 | 结果 |
|---|---|---|
| 仅 `/api`（**仓库现状**） | `POST /api/auth/admin/login` | **200 JSON** ✓ |
| 仅 `/api`（**仓库现状**） | `POST /pet-garden/api/auth/admin/login` | **404** ❌ |
| 两前缀都代理（我本地临时配置） | `POST /pet-garden/api/auth/admin/login` | 200 JSON ✓ |

即：**按仓库现有配置，登录页发出的请求必然 404**（生产环境则是落到 SPA 兜底页拿到 HTML，正是 deploy.sh 里记录的 2026-11-12 那次事故）。

### 影响

- 页面级无法验登录（我的接口级 L1–L8 是直接打 `/api` 的，所以没暴露这条）
- 生产 Nginx 只转 `/api`，同一问题会重现

### 建议（二选一，需 Codex 定）

1. **改前端**：`API_ROOT = '/api'`（不拼 BASE_URL），与 dev 代理和 `deploy.sh` 对齐 —— 我倾向这条，最小改动
2. **改配置**：vite 代理与 Nginx 同时接受 `/pet-garden/api`（保留前缀），但要同步 `deploy.sh` 断言

我本地为继续验收临时用了「两前缀都代理」的配置（`vite.dsh-test.config.ts`，**不入库、测完删除**），**没有提交、没有改 `vite.config.ts`**。

### 同一轮的其它实测（供 Codex 参考，均非我职责）

| 项 | 结果 |
|---|---|
| 名单导入预演 `POST /api/v3/roster/import`（dryRun） | 200，返回 `dryRun/total/wouldCreate/wouldUpdate/invalid/garbled/existingNos`；**无 `rowPlans`** |
| 因此页面表现 | 显示「详细预演尚不支持」，不伪造计划（符合契约） |
| `trainer/me` 的 `today_points` | 200，种子 5+3 → **8** ✓（数据源是 `game_points_records`） |
| `trainer/me` 的 `grade` | **返回 0**（`students.grade=0`）⚠️ 契约要求"不写 grade=0"；适配层回落成 6 所以 HUD 不显示 0，但后端数据不对，建议归 Qoder 排查 |
| `today_battles` | 0（IN-07 未修，已知） |

---

## DS-R3 / 解除 DS-BLK-01 并按 S2 落实前端补丁 / 2026-11-13（第三轮）

- 状态：**待复验**
- 绝对工作区 / 分支 / 基线：`D:\课件\platform\pet-garden-dsh` / `dev-dsh` / `5ab3057`（已同步整合分支）
- 补丁提交：见本轮推送 SHA（`fix(dsh): 名单导入保留列存在信息 + 名单入口`）
- 本批拥有文件：`src/pages/v3/admin/Students.vue`、`src/pages/TeacherDesk.vue`、`docs/art/素材清单-DSH-20261113.md`、本报告

### 一、DS-BLK-01 已解除（实际安装结果）

按你的要求，在自己的工作区独立安装，**未共享 node_modules、未换镜像、未 vendor**。

| 项 | 值 |
|---|---|
| Node | `v24.18.1` |
| npm | `11.16.0`（`C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js`） |
| 安装目录 | `D:\课件\platform\pet-garden-dsh`（本工作区，node_modules 非 junction） |
| 命令 | `node <npm-cli> ci --no-audit --no-fund` |
| 结果 | **exit 0**，317 个包目录；`xlsx 0.20.3` 可用；`better-sqlite3` 原生绑定可用 |

**过程中遇到一次 EPERM，已定位并解决（不是环境缺陷）**：

```
npm error EPERM: operation not permitted, unlink
  ...\node_modules\better-sqlite3\build\Release\better_sqlite3.node
```

原因：我自己昨天起的 `PORT=3003` 后端（PID 131580，监听 3003）仍在运行并加载了该 `.node` 文件。
处理：只停自己的 131580（qoder 的 135572 保持不动），随后 `npm ci` 一次通过。
**不需要替换依赖，也不需要改 package.json。**

### 二、DS-02：Students.vue 已改为从 adapter 导入

```ts
// 改前
} from '@/api/roster'
// 改后
} from '@/api/adapter'
```

类型同样改从 `@/api/adapter` 导入，并补充 `RosterImportField`、`RosterImportPlan`。

### 三、DS-03 / R5：表头保留列存在信息

按《名单导入契约》，前端只提交**表格里实际出现过的列**：

- `mapHeader()` 结果存入 `imp.cols`，作为"列存在性"的唯一依据
- 构造行时可选列只在 `cols[field] !== undefined` 时写入；**缺席列保持 `undefined`**，不预填空串
- 预览表把三种情况分开显示：`未提供`（列不存在）/ `空`（列存在但空）/ 具体值
- 顶部新增提示：「本次表格没有这些列：…（保留原值，不会被清空）」
- `rowPlans` 存在时逐行显示 `写入：…` / `保留：…` / 警告；**不存在时显示「详细预演尚不支持」**，不自行拼计划

### 四、/teacher 名单入口（按你的指示）

在 `TeacherDesk.vue` 头部加「名单管理」按钮 → `router.push('/admin/students')`。
**未新建第二份名单页，未删除旧链接。**

### 五、素材清单已按你的口径调整

第一批改为 **3 张**：`pet_qinglong` form1 + `skin_base_m` + `skin_base_f`。
白虎/朱雀/玄武移入"下一批候选"，并注明"样稿阶段不扩量"。

### 六、本轮实际执行的检查

| 检查 | 命令 | 结果 |
|---|---|---|
| 依赖安装 | `node npm-cli ci` | ✅ exit 0（317 包） |
| 类型检查 | `vue-tsc --noEmit` | ✅ **0 错误**（此前 xlsx 报错消失） |
| 单测 | `vitest run` | ✅ 13 文件 / **233 测试**通过 |
| 构建 | `vite build` | ✅ 通过 |
| 产物自检 | `verify-build.mjs` | ✅ 通过 |

### 七、未验证 / 仍待

- **页面截图**：无头环境无法截图，登录矩阵 H1–H8 与名单页仍需人工在浏览器点一遍；我可在你要求下启动 3001 预览并给出逐步操作清单
- 名单导入预演的真实 `rowPlans`：需 Qoder 后端实现后才能端到端验（当前走"尚不支持"分支）
- `today_battles` 真数：等 IN-07
- DS-BLK-02（乱码脚本）按你的判定归 QD-05，我未改

### 八、需要 Codex 复验

1. `vue-tsc`/`build` 是否在你侧同样通过（我已附 Node/npm 版本与命令）
2. `Students.vue` 缺席列语义是否与契约一致（我按"不写该键"实现）
3. `/teacher` → `/admin/students` 入口是否符合预期


---

## DS-R2 / 路由核查、登录验收与首批素材清单 / 2026-11-13（第二轮）

- 状态：**待审核**（含 2 项阻塞请示）
- 绝对工作区 / 分支 / 基线：`D:\课件\platform\pet-garden-dsh` / `dev-dsh` / 已同步 `origin/dev-codex-integration-20261113` @ `24a939e`（代码接续 `bbb030e`）
- 涉及文件：`docs/构建反馈区/DSH/REPORT.md`、`docs/验收矩阵-DSH-20261113.md`、`docs/art/素材清单-DSH-20261113.md`、`docs/handoffs/DSH-20261113.md`

### 回应 DS-01（路由真实性）

实测 `src/router/index.ts`：**34 条路由记录，四组并存**。

| 组 | 路径 | 页面 | 是否可达 |
|---|---|---|---|
| A | `/lobby` `/collection` `/pet/:id` `/gacha` `/ranking` `/shop` `/quests` `/achievements` `/character` `/custom` `/events` `/duel` | `src/pages/*.vue`（DSH） | 登录后落地 |
| B | `/student` + 9 子路由 | `src/pages/v3/student/*`（Qoder） | 手输 URL 可达 |
| C | `/teacher` `/review` `/teacher/content` | `src/pages/*.vue`（DSH） | 管理员落地 |
| D | `/admin` + 5 子路由 | `src/pages/v3/admin/*`（Qoder） | 手输 URL 可达 |

**不擅自删改**：按 DS-01，我不据旧文档删 `/student`、`/admin`。请 Codex 明确两点：

1. B/D 是否长期保留？若保留，**同一学生从 A 与 B 进来数据口径不同**（B 走 `stores/game.ts`、`stores/points.ts`，A 走 `adapter.ts`）。
2. `/admin/students` 是当前唯一名单管理界面，整合后是迁到 `/teacher/students` 还是保留原位？我按结论再动 UI。

### 回应 DS-05（素材缺口）

`node scripts/check-art.mjs` 实跑：**宠物 0/98、角色 0/10**。
已产出 [`docs/art/素材清单-DSH-20261113.md`](../art/素材清单-DSH-20261113.md)：第一批只出 **6 张**（四象 4 只首形态 + 男女素衣），含真实 ID、精确路径（`public/pets/qinglong/form1.png`）、尺寸与构图。
另注明：`public/pets/` 下 33 个目录是 v1 遗留素材，**不算已交付**。

### 回应 DS-04（登录与 HUD 验收）

详见 [`docs/验收矩阵-DSH-20261113.md`](../验收矩阵-DSH-20261113.md)。接口侧 8 条登录用例全通过：

```
L1 中文名 200        L2 英文名 200        L3 大小写+空格 200   L4 姓名错 401
L5 学号不存在 401    L6 空姓名 400        L7 legacy stu_* 409  L8 教师占学号 409
```

`GET /api/v2/trainer/me` 已返回 `real_name / name_en / character_nickname / class_name / game_points / today_points / today_battles / fragment_total / roster_gender`，HUD 映射字段齐全。

**页面截图仍缺**：门禁不过（见 DS-BLK-01）+ 无截图环境；H4「今日斗法」在 IN-07 修好前只能验显示链路。

### 阻塞请示（需要 Codex 决定）

**DS-BLK-01：`xlsx` 依赖导致类型门禁失败**

- 复现：`node node_modules\vue-tsc\bin\vue-tsc.js --noEmit` →
  `src/pages/v3/admin/Students.vue(211,23): Cannot find module 'xlsx'`，另有 458/466 行隐式 any
- 现状：`package.json` 声明 `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`，我的工作区未安装（且依赖不应共用他人 node_modules）
- 影响：`vue-tsc` 与 `vite build` 均红，前端门禁不可用；而 `Students.vue` 已按 DS-02 移交我维护
- 请定：① vendoring 进仓库 ② 换内网镜像 ③ 换轻量解析（仅 csv/粘贴文本）。定完我改 import 并补隐式 any

**DS-BLK-02：乱码门禁脚本在缺文件时崩溃**

- 复现：`node scripts\check-mojibake.mjs` → `ENOENT: docs/seeds/students-real.json`
- 原因：真实名单按规范不入库，脚本未做存在性判断
- 影响：门禁无法复跑（任何 Agent 都会踩）
- 建议：缺失时跳过并提示「无真实名单，跳过」

### 本轮实际执行的检查

| 检查 | 命令 | 结果 |
|---|---|---|
| 基线同步 | `git merge origin/dev-codex-integration-20261113` | 无冲突 |
| 类型检查 | `vue-tsc --noEmit` | ❌ 见 DS-BLK-01 |
| 单测 | `vitest run` | ✅ 12 文件 / 231 通过 |
| 乱码门禁 | `check-mojibake.mjs` | ❌ 见 DS-BLK-02 |
| 服务启动 | `PORT=3004 node server/index.js` | ✅ health 200、教师登录 200 |
| 登录矩阵 | 见验收矩阵 L1–L8 | ✅ 8/8 |
| trainer/me | 学生 token 请求 | ✅ 19 字段齐全 |

### 未验证

页面级截图（H1–H8、R1–R5）、`vite build`、名单导入预演（等 IN-04 契约）、转班/改学号（等 IN-06）、素材（等 GPT-ART）。

### 需要 Codex 接棒/知会

- DS-BLK-01、DS-BLK-02
- DS-01 的两个问题（B/D 长期去留、`/admin/students` 落点）
- 一条供身份盘点用的事实：`POST /api/v3/roster/students` 建学生时会**同时创建 `users` 行**（`username=学号`、`role=student`），所以"教师占学号"冲突需手工构造才能复现

## 2026-12-06 本机 DSH 前端称号/境界/背景三态候选

request_id=handoff-20261205-dsh-01。独立工作区 D:/工作/pet-garden-dsh-ui-20261206，分支 dev-dsh-ui-20261206，基线 ce285d89bfba3f1ec1fbc27953932c55c06eae27，代码/证据提交 8b654f082286ce9bbb3dc43316b399af6912bf58。

Character/GameLobby/GameHud 与 RealmStatus 接服务端称号状态，累计null显示未定，0保持0，不拿余额计算境界。锁定称号禁用，保存成功后更新，403明确拒绝，网络失败提示核对且不自动重试，可用空串取消。背景三态常显、aria-pressed、可见焦点，390px保留HUD境界。Character复用Codex严格fetchGachaWallet，读取失败显示未获取并禁用未持有皮肤按钮；钱包实现未重写。

重要接收依赖为 docs/handoffs/title-adapter-20261206.patch。该独立公共提议补丁增加 fetchTitleStatus/saveTitle、TitleStatus 和八项契约测试，由Codex选择应用。前端依赖此补丁；不应用不能独立通过类型检查。本人仅为验证临时应用，完成后恢复src/api，未将公共API文件提交本分支。后台、正式seeds、抽卡组件、媒体和生产均未修改。

临时应用上述补丁后，41文件463项测试、类型零错误、构建与产物检查通过。保留CSS247.1KB、既有大包等告警。脚本 scripts/qa/verify-dsh-titles-20261206.cjs 在19621/19622、mkdtemp新SQLite与全模拟账号下完成七组Edge结果，证据 docs/测试证据/DSH-20261206/result.json 和四张截图已实看。真实模拟接口验证无证据null、消费后累计300/金丹不降、锁定403零更新、保存与取消、1440/390三态往返及视频实际恢复、Enter焦点；网络失败/null响应注入明确区分。角色原有fetchCharacter档案回落仍属基线行为，截图不作真实角色档案或衣橱交易验收。未运行生产验收，暂无已核实可用后端管理通道。

首次确认消息01a24bc0-1dbe-7453-8986-a151ba27cfc1已入Codex回审队列，resume提示没有daemon；公共依赖登记01a24bc1-1bd2-72d2-bba9-91a83a8f579a已入队。未把入队写成已读或已审核。完成通知随后按指定回审对话单次发送并补记录。

完成回审已单次入队，消息01a24bc7-c4ba-71c0-bc71-88b56d06da93，目标01a1cedf-6d08-76d1-9337-59305a995522，通知交付SHA87c6967（代码8b654f0）。resume提示没有本机daemon，未自动唤起；没有收到Codex验收回复，未循环发送。最终本条文档提交仅记录投递状态。

## DS-R28 / 四项回执：admin只读验收、发布器加固、PM2核实、非酋采纳整合版 / 2026-12-07

### 1. admin 抽卡页只读验收（Codex 要求，教师页不算）

用线上 admin 会话实跑（未充值、未真实抽卡、未改权限/余额）：

| 检查 | 结果 |
|---|---|
| 直开 `/pet-garden/gacha` | 标题「寻灵」，**非空白**，无 JS 报错 |
| 钱包展示 | `⛁ 0 灵石 ◈ 0 灵纹碎片`，**页面不存在 1250** |
| 0 余额时按钮 | 单签 **disabled**、十连 **disabled** |
| 刷新后 | 标题/钱包/禁用状态一致，仍无 1250 |
| `/api/v2/wallet` | 200（真实值），与页面一致 |
| `/gacha/` 深链接 | 与主入口同一 JS（Codex 修复已生效） |

截图：`73-线上-admin抽卡页.png`、`74-线上-admin抽卡页-刷新.png`

### 2. 发布器加固（P1）

`/usr/local/bin/pg-deploy-backend` v2 + `deploy/deploy-backend.sh`：

- **归档校验**：拒绝绝对路径 / `..` / 非普通文件（符号链接、设备）/ 禁用内容（`*.db`、`.env`、`*.key`、`node_modules`）/ 顶层目录白名单（`server/`、`seeds/`）
- **非特权解包**：`su -s /bin/sh site-deploy` 解到 `mktemp -d` 独占目录（700）
- **SHA256 清单**：客户端生成 `pg-deploy-manifest.txt`，服务端逐文件比对；多出/缺失/篡改 → exit 4
- **并发锁**：`flock -n`；并修复了 node 继承锁 fd 的问题（启动前 `exec 9>&-`）
- **失败回滚**：健康非 200 或端口 pid 未变 → 回滚代码（不含 db）并 exit 6
- **反向用例实测**：traversal / absolute / symlink / db / node_modules / 清单篡改 全部被拒（详见 `docs/测试证据/发布通道加固-20261207/backend-deploy-security.md`）

### 3. 进程管理方式核实（P1）

服务器 3002 实为 **PM2 应用 `pet-garden-api`** 管理（`pm2 list` 可见，restarts>0），
此前脚本的 `grep 3002 | kill` + nohup 会与 PM2 竞态。v2 已改为：
优先 `pm2 restart pet-garden-api --update-env`，随后校验 **新 pid ≠ 旧 pid**、端口 3002、`/api/health` 200、`routes/game-v2.js` SHA，任一不满足即失败。

### 4. 非酋：采纳整合版实现

- 合并 `166737c`（Codex 已按用户批准实现：首次恰第 60 抽出四象且此前无未知；达成后出现未知记录不撤销）
- 冲突 4 个文件全取整合版，本地 `server/titles.test.js` **9 条**全绿（含 59/60/61、无高阶、先有高阶、未知历史边界）
- **我线上目前仍是我此前的判定实现**（未含本次最小差异），需再发一次后端才生效；已按 Codex 要求不整树覆盖

### 5. 前端发布脚本同步 gacha 入口

`deploy/deploy-web.sh` 重写为 6 步，新增：
- 部署后同步 `gacha/index.html` = 主入口（保留 `gacha/cards` 等正式素材）
- 校验主入口资源 200、**深链接与主入口同一 JS**、JS `content-type` 含 javascript、API 200

实测输出：`deep link ok: index-CmIzU5wi.js` / `js content-type: application/javascript` / `200 /api/health`

## DS-R29 / 发布器 v3：四条 P1 全部整改并实测 / 2026-12-08

### 一、四条 P1 的落实

| # | Codex 指出的问题 | 整改 |
|---|---|---|
| 1 | 回滚会覆盖数据库 | **按清单逐文件**备份/恢复；不删 APP 整树；**不触碰 db/WAL/SHM/node_modules**；seeds 同样按清单 |
| 2 | 锁提前释放 | 父进程**持锁到验证/回滚结束**；仅启动子服务的子 shell 关闭继承 FD |
| 3 | 版本门禁未落实 | 安装后 + 重启后各做一次**逐文件 SHA 比对**；只操作 3002 且校验 PM2 应用归属；输入包先复制成 root 独占不可变快照再校验 |
| 4 | 前端备份/切换不可靠 | 备份失败**直接中止**（去掉 `|| true`）；新资产先 staging 校验，旧 assets 改名保留；`index.html`/`gacha/index.html` 原子切换 |

### 二、最小非酋包已发布（仅两文件，SHA 与 Codex 清单一致）

| 文件 | SHA |
|---|---|
| `server/utils/titles.js` | `04a613ae…9732e` |
| `seeds/titles.json` | `78a8705f…7ffbd` |

线上：`非酋 enabled:true / unlocked:false`，未达成时佩戴 **403**；**未真实抽卡、未造达成记录**。
备份 `/opt/backup-20261208-171839`，部署器 SHA `cdba240f…`。

### 三、反向与故障证据（详见 `docs/测试证据/发布器回审-20261208-DSH/`）

- 恶意包：穿越 / 绝对路径 / 软链 / db / node_modules → **exit 2**；清单篡改 → **exit 4**
- 失败回滚：坏 `titles.js` → health=000 → 自动恢复代码 → **exit 6**；回滚后 `titles.js` SHA 复原、**数据库标记行仍在**（未回滚 db）
- 并发：两次同时发布 → 一个 `EXIT0`，一个 **`EXIT3`（busy）**
- 前端：备份 `web-20261208-173223.tgz`；深链接一致、JS `application/javascript`、API 200

### 四、状态

- 后端发布器 v3 已安装（`cdba240f…`），请复审核可
- 非酋最终版已上线（Codex 之前说"未上线"的部分已补齐）
- 未改余额/名单/权限；未导入真实名单

## DS-R30 / 发布器 v3.1 自查补强 + 最新回执状态 / 2026-12-09

- 最新 DSH FEEDBACK 仍为 **2026-12-08 DS-R28 回审**（整合 HEAD 仍 279e4a5，未出现新的审核条目）
- 该回执的 4 条 P1 已在 `67cb298` 全部整改；今日自查又补两处，见下

### 自查补强（v3.1）

| 项 | 问题 | 修复 |
|---|---|---|
| 安装中途失败 | 逐文件 `cp` 失败会 `set -e` 退出，可能半安装 | 封装 `install_files()`，失败 → `restore_files` + `exit 9` |
| 临时目录残留 | 无 trap，累计 18 个 `pg-snap.*`/`pg-ext.*` | `trap 'rm -rf "$SNAP" "$EXT"' EXIT`，实测残留 0 |

- 部署器 SHA：`52c20547…58e7906`
- 重发最小非酋包：`EXIT=0`、health 200、新 pid 728247、备份 `/opt/backup-20261209-084400`
- 线上非酋仍是 `enabled=true / unlocked=false`，未达成佩戴 403

### 与回执的事实差异

- Codex 12-08 记录「未部署非酋最终修正」：**该状态已过期**，最小两文件包已于 12-08 通过受限通道上线，
  `titles.js`/`titles.json` 的 SHA 与其 `title-package.json` 完全一致（04a613…、78a870…）