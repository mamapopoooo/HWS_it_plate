# 项目标准与工作流索引

本目录是项目规范的统一入口。任何新任务在改动代码或生成素材之前，先阅读此索引及对应规范；旧版本只供回溯，不并行维护多份真源。不写入学生资料、凭据或私有路径。

|规范|当前版本|入口|状态|
|---|---|---|---|
|墨境角色、装备与饰品模块化生产/上架|v1 / 2026-12-27|[ink-wardrobe/README.md](ink-wardrobe/README.md)|规范已形成；正式独立装备须逐项验收|
|墨境大厅建筑、场景和交互生产|v1 / 2026-12-27|[ink-plaza/README.md](ink-plaza/README.md)|规范已形成；逐版真实视觉/交互验收|
|墨境/魔境战斗动作、召唤和技能特效|v1 / 2026-12-27|[combat-art/README.md](combat-art/README.md)|规范已形成；按实际图集与实战验收逐技能登记|
|墨境新装扮目录与品质定价|v1.1 / 2026-12-28|[ink-wardrobe/catalog-design-v1.1/CATALOG-DESIGN-PRICE-REVIEW.md](ink-wardrobe/catalog-design-v1.1/CATALOG-DESIGN-PRICE-REVIEW.md)|22系列设计候选；新SKU尚无完整可穿戴层，不等于正式销售|
|六象服装独立美术工单|v1 / 2026-12-28|[ink-wardrobe/work-queue-v1/WARDROBE-ART-WORKORDER-V1.md](ink-wardrobe/work-queue-v1/WARDROBE-ART-WORKORDER-V1.md)|六主题30SKU、60模型工单；待真实姿态与层验收、均不售卖|
|墨境通用换装渲染器 V2|候选 / 2026-12-28|[ink-wardrobe/COMPOSER-V2-README.md](ink-wardrobe/COMPOSER-V2-README.md)|真实契约50/50及正式根兼容23/23；等待真实分层原画和服务端权威登记，不开启空功能|
|灵兽独立动作203项制作队列|v1 / 2026-12-28|[combat-art/work-queue-v1/README.md](combat-art/work-queue-v1/README.md)|八卦11项、万灵192项，已有31独立原画保留；待真实制作|
|学习平台、交互实验、学习单和复习生产|v2 / 2026-12-29|[learning-platform/README.md](learning-platform/README.md)|按真实来源；正确率80%奖励、分班追加真新题、教师优先及历史档案规则明确；真实课堂验收另列|

|统一弹窗、对话框及覆盖层|v1 / 2026-12-28|[modal-dialog.md](modal-dialog.md)|视口居中、窄屏/键盘、焦点、退出和五视口真实回归必须遵守|

## Agent 开工前
1. 先读取本页和对应规范；核对当前正式版本的 manifest/rigVersion。
2. 复用已验收合同、基础模型、动作、锚点、资源注册和购买接口；不得自行替换原画或改动基座。
3. 新商品仅新增素材、manifest、价格档与验证记录；一旦需要改接口/动作/插槽合同，提交升级提案并提升合同版本。
4. 提交前完成机器验证与真实客户端验收，失败不得收费或上架。
5. 发布记录包括版本、变更、测试证据、资源 hash、回滚点。标准本身也需版本化，禁止悄悄覆盖历史。

建议仓库结构（先核对现有目录）：
- docs/standards/README.md
- docs/standards/ink-wardrobe/README.md
- docs/standards/ink-wardrobe/item-template.json
- docs/standards/ink-wardrobe/validation-checklist.json
- docs/standards/ink-wardrobe/validate_item.py
