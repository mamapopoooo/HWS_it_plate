# Codex修正后的七场景实跑

原始DSH报告在../模拟试用-20261203-DSH，原文件保留为交付历史，不视为本次通过依据。修正后的scripts/qa/verify-points-browser.cjs使用仓库外Playwright（MOJING_PLAYWRIGHT_MODULE），Node22及Edge；MOJING_QA_OUT指定独立输出，默认临时目录不覆盖原证据。独立3198/4198端口预检、新临时SQLite、全模拟账号/学生，自有服务退出时按句柄关闭。

最终整合555d1ba后实际7/7通过，result.json与四张代表截图来自Codex重跑。S4在本次临时库将已入账记录转换为历史三字段payload，明确模拟升级前账本；S5直接在临时库创建不同ID管理员，探测等待中切token，固定原教师ID被后端403拒绝；S6同context共享localStorage和IndexedDB，两个独立点击必须精确+6；S7只重启自身后端进程启用暂停，真实POST503且合法v2队列/余额保留。测试失败会非零退出，修正期间曾实际退出1，最终运行退出0。没有生产、真实名单或默认库读写。
