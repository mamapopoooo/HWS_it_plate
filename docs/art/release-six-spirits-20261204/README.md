# 六灵卡面与主页视频前端发布 · 2026-12-04

用户确认暂定太阴/太阳稿，要求上传仓库，并明确“也更新线上网页”。开发交付ui/gpt-ink-gacha-20261203@1f2bc4d；实际发布从今天线上DSH源eb5685131123d2b4b46e38d6efbb52733cf0fcd4另建独立release/gpt-six-spirits-20261204，工作区D:/工作/pet-garden-gpt-gacha-release-20261204。

## 范围

只叠加六灵卡面与去FX的gacha组件、微量层次/标签样式、大厅视频遮罩/层级/播放兜底。二鱼真实背景+透明前景、轮廓光、轻微视差；白虎原版，其余三象各自场景。出金FX/音效保持移除，单次回执/概率/价格未改。

对eb56851的保护路径src/api、stores、router、config、utils、server、docs/seeds、TeacherDesk、layout与package清单逐文件无差异。GameLobby保留最新境界称号逻辑和常显三态切换，只移植视频修复；不拿旧开发GameLobby整文件盖掉DSH新工作。后端、数据库、名单、视频和海报不发布。

## 验证

39文件453测试，类型零错，构建及产物自检通过，CSS体积告警保留。verify-ui.cjs针对真实built包在1440/390验证二鱼独立层解码、题签区域指针连续、品阶可读、减少动态、无FX、无溢出，主页视频播放与三种模式切换。所有业务API显式SIM拦截，无真实消费或名单数据。

独立Codex实际查看三张截图并静态核查，关闭两项UI P2；部署脚本缺安全门P1已修正并由最终复验确认关闭。回执原文codex-review*.txt分别记录；不冒称独立审核重跑453测试。打包检查另有额外文件/改图拒绝两项真实故障测试。

## 发布门槛与恢复

发布前实际入口SHA d19c8b313553a2a5b1a5c54964f91ff356959db8284b31fb021b31616388e9c2，DSH记录对应index-DVKg0t9J.js。package-manifest.json精确白名单记录本次assets/index及11张选定gacha资源，不含其他public原稿/候选。打包前与打包后校验精确文件集、所有SHA、回执、checksum覆盖和tar路径，无符号链接；远端核包SHA及checksum文件SHA。

已有site-deploy受限账号，无sudo；密钥仍在仓库外。远端先校验webroot、获取锁、校验旧入口、创建备份并检查tar可读，再保留式复制新资源并逐项校验，第二次入口SHA确认后最后原子切换。任何门槛失败不切入口。回滚应独立暂存备份，恢复所需资源后再替换旧入口，保留旧hash资源，不实演生产回滚。

发布后将记录实际代码SHA、备份路径、102文件HTTP SHA、旧资源/原媒体不变及真实公开静态资源的双端SIM检查。线上业务数据始终不用于验收。

## 实际上线结果

已上线http://sherryworkspace.cn/pet-garden/；UI代码3690374，补齐直达路由入口后的最终发布包cb6a03bc420eee274cbb0e437bb3e4632e36bd66。根入口SHA为7bc7aafb4750c5db7d6ab20068ac76430f1592f01552f7d725dd3e1926031dd8；JS index-D1pw1JHq.js，CSS index-CYD_bLy3.css。公开回执releases/six-spirits-20261204-cb6a03b.json。

首次完整前端备份/home/site-deploy/backups/web-20261204-234409.tgz；直达入口补发前备份/home/site-deploy/backups/web-20261204-234701.tgz。两次均在复制前创建并tar目录校验通过，未实演回滚。

发布后发现/gacha与素材目录同名造成HTTP直达403，已在包内增加同版本gacha/index.html（SHA与根入口相同且纳入白名单/完整校验），不修改nginx或业务router。已实测直达200并完成双端抽卡流程。

线上102文件逐项HTTP SHA一致、原视频与海报SHA不变、旧入口依赖两资源仍200、API健康ok。第二轮并行HTTP检查曾发生一次请求超时，降低并发并延长单请求检查时限后全部通过；无跳过文件。live-http-checks.json保存最终102项结果。

公开站点实际JS/CSS/图片/视频通过Edge1440/390检查：两张二鱼大卡与回包、前景/背景解码、题签指针连续、减少动态、品阶可读、无FX/溢出，主页视频及常显三态切换均通过。所有业务API显式SIM拦截，不验证真实账号消费或生产名单。发布后独立Codex已查看三张实际线上静态资源合成截图、核查检查记录及直达入口打包方式，无新增确证P1/P2；原文codex-review-live.txt。未冒称其独立运行453测试或交互。

部署需使用PowerShell7执行UTF-8脚本；本机首次PowerShell5解析失败在任何远端操作前终止，随后用PowerShell7完整执行成功。
