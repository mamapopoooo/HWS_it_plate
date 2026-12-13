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
