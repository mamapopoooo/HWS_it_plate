# 发布准备实况（2026-12-06）

- 用户已授权本次前后端配套发布，当前不是等待逐项审批。
- 本候选41文件461测试、类型、构建/产物检查通过；CSS252.0KB告警。built Edge 1440/390分别验证模拟admin无trainer的真实0钱包和503未获取禁抽，共4场景，截图/结果在built/。这不是线上admin认证会话验收。
- 打包脚本已实际验证“后端额外漂移即拒绝”，随后恢复原字节再出包。仅钱包route/入口/新hash assets进入91文件白名单，包含既有业务之外的内容会拒绝。
- 发布包026232f0b7b2de1c4d29847f62cfb8c2dee650e62fefb62d4941f4c8da97681e已上传为/home/site-deploy/wallet-release-20261206-v2.tgz，解包在/home/site-deploy/wallet-staging-20261206-v2，全部文件SHA验证通过。早先无v2暂存包不采用。
- 已创建并校验备份：/home/site-deploy/backups/wallet-20261206-web.tgz（SHA dd1fb6076e02226572b46191cd379f3375e47c1961f1bcdd69efe5997f4fc798）；/home/site-deploy/backups/wallet-20261206-game-v2.js（SHA 82e168bf099752b3487d8533e2c99f59ab426ff7188f400c4eeb2ae697884569）。静态tar可读，原路由字节相符。
- 线上原路由是CRLF，Git blob与LF源码相同但原始SHA不同。第一次只备份门禁误用LF源码SHA而安全拒绝、未执行备份或发布；已明确记录原始线上SHA并重新核对，不把换行差异当成其他人的上线改动。
- 受限前端SSH身份可连接，无后端写入/重启权限。现有另一密钥无法登录后端管理账号；未改权限、用户或SSH授权文件，未绕过限制。已请求配置合法后端管理通道，并已直接排队通知-dsh协助及回报进度。
- 线上index仍7bc7aafb4750c5db7d6ab20068ac76430f1592f01552f7d725dd3e1926031dd8，路由仍82e168bf099752b3487d8533e2c99f59ab426ff7188f400c4eeb2ae697884569；仅暂存与备份，未切换index、路由或服务，未改数据库/余额/名单。部署及线上admin验证仍未完成。
