# QD-18 契约复核与补证（Qoder 原对话，2026-12-03）

复核对象：GPT3.4 接棒后提交的 [`qd18-stable-points-identity.md`](qd18-stable-points-identity.md)（`8f0ab99`，基线 `535c1b9`）。
本文**不改草案原文**，只做实测复核与增补建议；草案与本复核一并交 Codex 评审。
复核基线：`4aee041`（整合）+ `ecf3d26`（本分支接收草案的合并提交）。所有行号均在当前基线上重新核对过。

证据（可复跑，全部 `:memory:` 沙箱 + 真实启动链 + 真实路由 + 真实 token，学号姓名全虚构）：

- `node docs/handoffs/qd18-queue-identity-probe.mjs` → **46/46**（缺口 12 · 防线成立 7 · 事实 19 · 前置 8）
- 前端 inert 探针 `docs/handoffs/qd18-demo-queue-probe.vitest.ts` → **3/3**（复跑配方见文件头，跑完删临时副本）

Codex 2026-11-29 回执点名「不宣称改号队列及同号重建误投已闭环」。这两条本轮都拿到了**肯定性实测**，不再是推断。

---

## 一、草案成立的部分（实测确认，不需要改）

| 草案论断 | 实测 | 出处 |
|---|---|---|
| 改号保留原 `users.id` | 改号后 `students.id` 与 `users.id` 都不变 | `roster.js:234` 是 UPDATE 不是重建；probe 第 2 节 |
| 转班保留实例 | bulk move 后两个 id 都不变，原事件仍可入账 | probe 第 3 节 |
| 删除后重建生成新身份 | 同学号重建后 `students.id`、`users.id` **都**换新 | probe 第 1 节 |
| 同 eventId 同内容重放只返回 duplicate | 删除重建后重放仍 `duplicate`，余额不变、无二次入账 | probe 第 1 节对照组 |
| 账本无版本列，版本化只能编进 payload | 五列 `event_id/teacher_id/payload/user_id/created_at`，历史 payload 是三元素数组、首元素为学号字符串 | probe 第 6 节 |
| 账本无外键，删身份不级联掉历史 | `pragma_foreign_key_list('teacher_point_events')` 为空；删除后留存 1 行且 `user_id` 成孤儿 | probe 第 1、6 节 |
| `userId` 必须可空 | v1 导入只写 `students`（`students.js:221`），不建 `users`；该生 `userId=null`、名单读余额 COALESCE 落 0、发积分 409 | probe 第 7 节 |
| 去重历史不纳入资产删除 | `ledgerRows` 单列，不进 `USER_DATA_TABLES`、不进 `studentDeletable`/`purgeBlockReason` 阻断项 | `rosterRefs.js:45-48/59/76/112-136` |

---

## 二、必须更正或补强的九点

### C1「追加 studentId」是多余的，只缺 `userId`

草案第 1 条要求「追加 `studentId` 与可空 `userId`」。实测：`classes.js:55` 的 `SELECT s.*` **已经**把 `students.id` 带出来了，`adapter.ts:434` 把它映射成 `TeacherStudent.id`；`POST /api/v3/roster/students` 的回执也**已经**返回 `{ id, userId }`（`roster.js:185`）。

所以最小契约只需在班级名单读接口补 **一个**可空 `userId`。再加一个 `studentId` 会与现有 `id` 同义重复，违背「只加不删」的最小增量精神，也让前端有两个字段要同步。
**建议改写**：「班级名单读接口在现有 `id`（即 `students.id`）之外追加可空 `userId`；不新增与 `id` 同义的 `studentId` 字段。」

### C2 读侧权限比写侧宽，草案没覆盖这个不对称

草案第 1 条说「仅为有积分提交权限的管理员追加」。但现状是：

- 读侧 `canManage` = 班级创建者 **或** `role ∈ {admin, teacher}`（`classes.js:11-18`）；
- 写侧只认 `role === 'admin'`（`teacherPoints.js:12`）。

实测：**teacher 角色读班级名单 200，提交积分 403**。也就是说 teacher 能看名单、能本地攒队列，但永远发不出去，队列会永久堆积。班级创建者若是学生角色，同样能读自己建的班（`canManage` 的第一个分支不看角色）。

**建议补一条**：契约必须明确读侧与写侧的权限口径如何对齐——要么把可入队的名单读收窄到 admin，要么明确 teacher/班级创建者只读不可入队（前端禁用加分按钮并说明原因）。**这属认证与 `src/api/` 收口，归 Codex**，我不自决。

### C3「占位名单不生成可发送事件」是要求，现状完全不成立

草案第 1 条末句「演示数据、回退数据或缺失身份对的名单不生成可发送事件」。实测链路：

1. `fetchClassStudents` 走 `tryGet(..., DEMO_STUDENTS)`（`adapter.ts:445-446`），GET 失败**静默回落** 12 行占位学生；
2. `addPoints` 的唯一闸是 `if (!s.studentNo) return`（`TeacherDesk.vue:206`），占位行有学号，照样入队；
3. 入队条目实测为 `{"eventId":"b8a8…","studentNo":"20260101","amount":5,"reason":"课堂表现"}` —— **只有四个字段，没有任何实例 id、没有 version**；
4. 服务端只认学号：probe 第 5 节建了一个学号恰为 `20260101`（`demo.ts:121` 的公开占位值）的真实学生，同形状事件发过去 → **200 applied，2 分进了真实学生账上**。

结论：**服务端无法区分事件来自占位行还是真实行**，所以这条闸只能落在前端，且必须是硬闸（不是提示）。
**建议补强**：把「回落/占位名单禁止入队」写成 DSH 的**验收项**，并明确「服务端不承担来源鉴别」这一事实，避免评审时误以为绑定实例 id 就能顺带解决占位撞号。

### C4 409 响应必须带失败 eventId，否则第 4/5 条无法实现

草案第 2 条提了「使用结构化错误码和 eventId 定位问题」，但第 4/5 条的「逐条核对、隔离旧条目」依赖它，而**验收清单里没有这一条**。实测服务端当前错误文案是：

> 学号没有有效的名单与学生身份；可能已改学号或删除，请刷新名单并核对待提交记录，不要直接改写已发送事件

**不含任何 eventId**（probe 第 2 节断言 `/eventId/.test(error) === false`）。整批 409 时教师与前端都不知道是哪一条过期。
**建议**：把「409 响应体必须列出失败的 eventId（及原因码）」升级为**硬要求并写进验收清单**，归 Codex（`teacherPoints.js`）。

### C5 一条过期事件永久卡死整批，隔离标记本身也要持久化

实测（probe 第 2 节 + 前端探针第 2 例）：

- 队列两条（一条学号已过期、一条完全正常）→ 一次发 2 条 → **整批 409**，无辜那条余额 0；
- `flush()` 失败保留整批（`TeacherDesk.vue:222-230`），**原样重试仍 409**，队列无法自愈；
- 剔除过期条目后单发即 applied，改用新学号也能入账。

草案第 5 条的隔离是对的，但只写了「人工核对完成后持久化已处理状态」，**没写隔离标记本身要持久化**。`restoreQueue()` 只判 `Array.isArray`（`TeacherDesk.vue:27-29`），刷新页面后隔离状态若只存在内存里，旧条目会重新混进批次，卡死复现。
**建议补**：「隔离/待核对状态必须与队列条目一起持久化到按教师隔离的队列键，重挂载后不得自动回到正常发送批次。」

### C6「两个实例仍对应同一有效学生」必须显式查，不能假设数据库保证

草案第 2 条的校验依据是「当前学号关联」。但 D14 已定口径：`users.username ↔ students.student_no` **从来没有外键**，`foreign_keys=1` 只保护 DDL 声明过的关系。所以「`studentId` 与 `userId` 仍指向同一个有效学生」必须写成显式查询（`students.id=? AND users.id=? AND students.student_no=users.username AND role='student' AND COALESCE(is_guest,0)=0`），不能依赖级联或唯一索引兜底。
**建议**：把这条查询条件写进契约正文，避免实现时只比对两个 id 存在性。

### C7 名单读与积分写对「有效身份」的定义不一致（游客）

- 读侧 `classes.js:56`：`LEFT JOIN users u ON u.username=s.student_no AND u.role='student'` —— **不过滤 `is_guest`**；
- 写侧 `teacherPoints.js:31`：要求 `COALESCE(u.is_guest,0)=0`。

实测：把某生身份置为游客并给 42 分，**名单读显示 42，积分写 409**（probe 第 4 节）。草案第 1 条说「要求角色为 student 且不是游客，与写入校验一致」——这是要求，现状不一致。
**建议**：明确由 Codex 决定是读侧补 `AND COALESCE(u.is_guest,0)=0`，还是保留差异并在契约里写明「名单显示的余额可能来自游客身份，不可作为可入账依据」。`classes.js` 的删班闸是我的、GET 的 `game_points` 字段是 Codex 加的，**跨归属，我未改，登记交接**。

### C8 复用已有删除闸，不要另造一套

草案第 2/3 条涉及「学生已删除」的情形。仓库里已有两道闸：`purgeBlockReason()`（旧 `stu_` 前缀身份、非 student 角色占用时 409 拒删）与 `roster.js:217-219`（改学号撞已占用身份无条件 409，Codex 在第六轮明确要求不得回退）。契约应点名**复用**这两道闸，而不是在积分侧重写一遍身份判定。
**建议补一句**：「删除与改号的合法性仍由名单侧既有预检决定；积分侧只消费其结果，不复制判定逻辑。」

### C9 第 6 条的「服务端暂停提交」本轮不实施

草案第 6 条要求上线/回滚时在服务端入口暂停积分提交。这是运维动作，**生产（110.40.142.247）仍在冻结中**：不部署、不迁移、不灌真实名单。
**建议注明**：暂停开关归 Codex，契约只描述机制；本轮及后续评审阶段**零生产操作**，不得把「已暂停」写成既成事实。

---

## 三、验收清单增补（草案现有七条之外）

1. **同号重建误投（现状反例 → 契约后必须拒绝）**：删除学生后用同学号重建，携带**新 eventId + 旧学号**的事件，现状实测 `200 applied` 且新身份余额 +3、名下多一条不属于他的流水；契约生效后必须 409，新身份余额与流水**一行不动**。
2. **队列学号快照不得被自动刷新**：名单刷新/改号后，已持久化条目的 `studentNo` 快照保持不变。实测「改用新学号即可入账」是**危险动作**——若前端自动把队列学号刷成当前学号，属于旧学生的事件就会投给新学生。草案第 4 条的「不自动改号」需要这条验收来钉住。
3. **409 带 eventId**：整批失败时响应体列出失败 eventId 与原因码，前端据此隔离；缺这一项则第 4/5 条不可实现（C4）。
4. **隔离状态跨会话保留**：隔离/待核对标记持久化，重挂载后不回到正常批次（C5）。
5. **占位名单零入队**：GET 失败回落 `DEMO_STUDENTS` 时，加分按钮不得产生任何队列条目（C3）。
6. **权限口径一致**：teacher 角色与非 admin 班级创建者不得攒出永远发不出去的队列（C2）。
7. **游客身份口径一致**：名单读显示的余额与积分写认可的身份必须是同一套判定（C7）。

---

## 四、归属与本轮不做的事

草案末尾的分工与 Codex 指令一致，本复核确认并细化：

- **Qoder（我）**：班级名单读接口追加可空 `userId`（C1）、名单侧内存库用例、`rosterRefs.js` 的只读盘点保持现状。**等 Codex 分配后再动代码**——回执明写「先提方案再分配」。
- **Codex**：`teacherPoints.js` 的事件解析/版本化 payload/账本比较/结构化 409（C4、C6）、`adapter.ts` 契约、读侧权限与游客口径（C2、C7）、暂停开关（C9）。
- **DSH**：`TeacherDesk.vue` 的占位名单硬闸（C3）、旧条目隔离与持久化（C5）、逐条核对与确认交互、学号快照不自动刷新（验收 2）。

本轮**零产品代码改动**：`roster.js`、`rosterRefs.js`、`teacherPoints.js`、`adapter.ts`、`TeacherDesk.vue`、`classes.js`、`vitest.config.ts` 一行未改。
禁止事项照旧遵守：不自动迁移资产、不删除旧账本、不把 `teacher_point_events` 加进 `USER_DATA_TABLES`、不扩大身份自动清理、不改外键、不动 v1 导入语义。
生产全程零操作；真实名单（`docs/seeds/students-real.json`）未读、未复制、未进沙箱、未进反馈区。