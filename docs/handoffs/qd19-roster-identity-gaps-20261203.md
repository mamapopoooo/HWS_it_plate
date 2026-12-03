# QD-19：QD-18 绑定生效后，v1 名单入口的三条确证缺口（第十二轮，只登记待分配）

- 提交人：Qoder（原对话，用户 2026-12-03 已把工作流归还原 Agent）
- 基线：`b8ab227`（含 Codex `b2db065` 的 version:2 稳定身份实现与 DSH `24bcf5f` 页面）
- 取证：`node docs/handoffs/qd18-identity-v2-probe.mjs` 第 9/10 节（73/73 中的 5 条「缺口」）
- 边界：全部 `:memory:` 沙箱 + 虚构学号 `9900009xx`／姓名「示例*」；**未读真实名单、未连生产、本轮零产品代码改动**
- 依据回执：「你后续只补复验确证问题，不自动改号重绑、清旧事件或迁资产。部署仍未授权。」

## 一、为什么现在才冒出来

QD-18 之前，教师积分只按学号入账，名单行有没有登录身份都能记分。QD-18 之后，
`TeacherDesk.vue:250-253` 要求 `studentId && userId` 才允许生成事件，服务端
`teacherPoints.js:42-44` 也按双实例当前关联匹配。这个收紧是对的，
但它把「只建档案、不建身份」的旧名单入口暴露成了功能断头路。

## 二、三条缺口与实测

### 缺口 1：教师端页面导入的学生，在首次登录前无法记分

链路：`src/api/adapter.ts:461-462` `importStudents` → `POST /students/import`（v1）
→ `server/routes/students.js` 导入段只 `INSERT INTO students`，不建 `users` 身份
→ `server/routes/classes.js:55-57` 的 LEFT JOIN 连不到身份，`userId` 为空
→ 页面 `addPoints` 拒绝，提示「名单没有有效学生身份绑定，请刷新核对；演示或回退数据不能记分」。

实测：

```
v1 导入成功 = [200, 1]
v1 建档有 students.id = true
v1 建档没有 users 身份 = null
名单读给教师的 userId = null
再读一次名单 userId = null      ← 刷新补不出来，提示语无法自助解决
```

**边界（不夸大）**：`server/utils/studentLogin.js:42-49` 在学生首次登录时会现场补建身份。
第 10 节实测：该生免密登录 200 → 身份补建 → 名单读给出 `userId` → v2 事件 `applied`、余额 3。
所以这是**「导入后到学生首次登录之间」的时间窗缺口**，不是永久死路。
但对教师来说，开学第一节课先导入名单再加分是最自然的顺序，这时全班会被拒绝记分，
且提示语指向「刷新核对」这个无效动作。

### 缺口 2：v1 单条新增没有学号占用预检

`server/routes/students.js:55-72`（`POST /api/students`）直接 INSERT，
没有 v3 `server/routes/roster.js:143-149` 那道无条件占用 409。

实测：用管理员账号名 `qd18admin2` 当学号建档 → **200**。
后果不是资产被误连（名单读要求 `role='student'`，该行 `userId` 仍为空，已实测），
而是名单里出现一个永远无法登录、无法记分、且与管理员账号同名的学号，
教师后续排查时很难看出问题出在建档入口。

### 缺口 3：v1 单条新增撞已有学号返回 500 而不是 409

实测：同一学号再建一次 → `SqliteError: UNIQUE constraint failed: students.student_no`
冒到 express 默认错误处理 → **500**。已有名单行未被写坏（实测仍 1 行）。
教师看到的是服务器错误，而不是「学号已存在，请核对」。
注意 v1 **批量**导入已在第七轮 QD-12 补过整批预检与 409，**单条新增没有**。

## 三、最小方案（两种口径，请 Codex 选一种再分配）

| 缺口 | 方案 A（改前端入口，Codex 归属） | 方案 B（改服务端建档，Qoder 归属） |
|---|---|---|
| 1 | `adapter.ts` 的 `importStudents` 改打 v3 `/roster/import`，页面导入面板同步适配 v3 的逐行 `rejected` 回执 | `students.js` 的 v1 导入/单条新增在同事务内建 `users` 学生身份，与 `roster.js:177` 同口径 |
| 2 | 不涉及 | `students.js` `POST /` 追加学号占用预检，复用 `rosterRefs.js` 只读盘点，409 文案与 `roster.js:143-149` 一致 |
| 3 | 不涉及 | `students.js` `POST /` 追加重复学号 409（与 QD-12 批量口径一致），不再让唯一索引抛 500 |

方案 B 的已知口径差异，必须先定再动手：v1 入口**不推年级、不写 `name_en`/`course`**
（第七轮批复明确的语义），若给它建身份，`users.grade` 该取什么、
是否沿用 v1 的 `grade=0` 兜底，属 D15 已定口径的延伸，**我不擅自决定**。
方案 A 则会改变页面导入的回执形状（v3 是 200 + 逐行 `rejected`），属 DSH 页面与 Codex 契约。

## 四、我本轮做了什么、没做什么

- 做了：只读复验 + 可复跑取证 + 本方案；把 QD-18 旧探针降级为历史取证，新增新基线正向护栏（服务端 73/73、前端 7/7）。
- 没做：未改 `students.js`/`adapter.ts`/`TeacherDesk.vue` 任何一行；未自动改号重绑、未清旧事件、未迁资产；未部署、未连生产、未读真实名单。