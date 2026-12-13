# 学币答题到购买：Windows 隔离验收

执行 `node --test scripts/qa/study-coins/dual-wallet.check.cjs scripts/qa/study-coins/study-quiz-fixture.check.mjs scripts/qa/study-coins/study-quiz-wallet.integration.check.mjs`，要求 Windows Node 22.22（本机 SQLite）。这是一套 QA 小样，**不接入生产路由和真实题库**。课堂账户、题目、商品、价格和兑换值全为虚构；测试 SQLite 不入库。

- 实际生成题组、提交答案字符串、使用评分库冻结结果去领学币；2/5 不发，3/5 达标，同一天后来再合格不重复发；第 10 组可用、第 11 组不能领奖。模拟午夜前开题午夜后得分，成绩保留但无法兑今日学币。答题版本冻结，错题换题，续答不额外扣组次。
- 零课堂积分的虚构账号两天可攒足学币、买到一个示例饰品。课堂积分换角色经验限周，普通币与课堂分不串扣；原始回执、旧余额、境界、排位和宠物字段隔离。
- 明确未测试：真实题库权限、HTTP 登录和页面、题目审核流程、旧账迁移、正式金额。示例商品价与样例奖励不可用作上线定价。
