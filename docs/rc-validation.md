# 墨境候选：换机复验与发布清单

GitHub 的 `rc-mojing-20261213` 是候选，不是正式站。换设备时先拉同一分支，再核对 `git rev-parse HEAD` 与交接提交；不要复制 `node_modules` 或正式数据库。

```text
git clone --branch rc-mojing-20261213 https://github.com/mamapopoooo/HWS_it_plate.git
cd HWS_it_plate
git rev-parse HEAD
npm ci
npm run test:run
node docs/seeds/_validate.mjs
npm run build
npm run build:check
```

Windows 若拦截 PowerShell 的 `npm.ps1`，用 `npm.cmd` 执行以上 npm 命令。候选已用 Node.js 22.22.0 复验。`npm ci` 需要能下载锁文件中的依赖；不能拿旧的 `node_modules` 替代新机验收。服务端需要 `server/`、同层的 `docs/seeds/` 及依赖；名单和服务配置另行安全交接。

| 模块 | 换机验收 | 发布范围 |
| --- | --- | --- |
| 战斗 | 本地浏览器打开 `docs/previews/mojing-six-tactics-v8.html`，验护盾球、灰条、破盾、撕裂音效和静音 | 试玩单独交付；现有正式入口保持原玩法 |
| 同段 AI | 在隔离开发环境验同段、无合适对手、整局结束不记分 | 只在明确开启的开发环境可用，正式版不开 |
| 集市、装扮 | 测四款可买皮肤：价格、扣分、防重、穿戴与刷新 | 不销售无对应资源或发放逻辑的商品 |
| 学生积分、抽取、称号、榜单 | 用内存库和虚构身份从登录走完；验证年级范围和匿名名次 | 不打包名单；正式身份及数据迁移单独验收 |
| 美术 | 运行 `npm run art:check` 看完整库缺口；发布包自检另查页面 CSS 图片引用 | 有占位的图鉴和未完成内容不能按完整美术交付 |
| 上线 | 配置、备份恢复、服务健康、回滚和验收都通过后，才交负责人确认 | 推 GitHub 不等于上线；不要对正式站运行候选验收工具 |

如果候选回归失败，保留当前提交和失败证据，用 Git 拉取已验收的提交复查；不强推覆盖别人提交。正式数据回滚须走独立验证和批准，不用开发数据库覆盖正式库。

### 数据库恢复演练（不操作正式库）

`npm run test:run -- server/database-path.test.js` 使用系统临时库跑真实迁移，并检查开启 WAL 后的在线 SQLite 快照。恢复到新文件，核对完整性、外键、迁移版本、积分流水及穿戴。源库在快照后继续记账，恢复库应保留快照时点，不覆盖源库。

站内导出不是 v3 整库快照。正式演练还需核对私有备份的权限和留存、迁移前的恢复点、候选进程启动与健康、实际数据抽验及恢复后切换，全部在隔离环境完成后再报发布确认。
