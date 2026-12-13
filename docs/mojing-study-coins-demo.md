# Windows 学币试玩（仅本机）

在候选目录用 Windows Node 22.22 启动：

```powershell
$env:MOJING_STUDY_DEMO = '1'
$env:NODE_ENV = 'development'
node scripts/qa/study-coins/study-coins-demo.mjs
```

用 Edge 打开终端给出的 `http://127.0.0.1:端口/`。选本单元或旧单元，答五题，看分数和订正；3/5 可领学币。试玩暂以每次 10、测试饰品 20 演示，可点「演练：快进到明天」测第二天购买，不改系统日期。关闭服务即清空进度。

浏览器复验需要 Microsoft Edge 和 `playwright-core`；如 Playwright 已装在独立工具目录，设置 `MOJING_PLAYWRIGHT_ROOT`。保留上方两个环境变量后运行 `node scripts/qa/study-coins/run-study-quiz-edge-qa.mjs`。脚本为 Edge 宽、窄屏分别启动并关闭独立实例。

只绑定本机回环的新端口，无正式路由、真实账号、学校题库或账本。不开演练开关、或生产模式下都会拒绝启动。示例金额不作正式定价；满分积分与月榜奖励未接此页面。

### 教师学习奖励离线预览（不发放）

用 Windows Edge 直接打开 `scripts/qa/study-coins/teacher-study-preview.html`。只用 Demo 标识，可切换月份和周。当前月未冻结时不计算待发月奖；上月真实模拟包含第十名并列，并提示教师确认预算。课堂授予、学习满分与学习月榜分开显示，所有操作禁用，无联网、无实际发放。

可用 `node --test scripts/qa/study-coins/teacher-preview-model.check.cjs` 核对规则、再用 `node scripts/qa/study-coins/teacher-preview.edge.mjs` 在 Edge 验宽窄屏。若工具独立安装，设置 `MOJING_PLAYWRIGHT_ROOT`。这是数据和界面预览，不是接通了教师账号或定时奖励。

### 教师题库导入校验预览（仅虚构题）

在 Windows Edge 直接打开 `scripts/qa/study-coins/study-bank-preview.html`。校验草稿会报告重复题号、规范化后重复题干、错误答案、未配置年级/单元或版本，以及可用的不重复组数。5 道不同题只能出 1 组；要保证全天 10 组都不重复，需要 50 道合格变式。题量不足显示容量，不降低达标门槛来凑组。勾选通过仍只是模拟批准，不发布、不发奖励。

模型用 `node --test scripts/qa/study-coins/study-bank-lint.check.cjs`，宽窄屏用 `node scripts/qa/study-coins/study-bank.edge.mjs`（Edge、playwright-core；独立工具目录可设 `MOJING_PLAYWRIGHT_ROOT`）。预览和真实教师题库权限接口尚未连接。不要粘贴学校真实题库或学生资料。

### 学生页面的题库换版演练（可选）

保持上面的 `MOJING_STUDY_DEMO=1`，加 `$env:MOJING_STUDY_VERSION_DEMO='1'`，再运行同一启动脚本。该可选模式只用合成乘法和标注为演练的校验题；开卷时可模拟批准新版，页面分别标出当前题库版本和已打开题组版本。开题不返回答案或内部审批摘要；原有题组按原答案评分，次日再抽到变更题才按新版给分。同日不重复题、不重复发学币。关闭该开关，普通本单元/旧单元玩法仍可用，批准接口与版本信息则不可用。生产模式永远拒绝启动。

用 `node scripts/qa/study-coins/study-version-ui.edge.mjs` 复验，默认使用两个隔离实例（1280×800、390×844），自动关闭；没有学校题库、真实发奖或实际教师授权。
