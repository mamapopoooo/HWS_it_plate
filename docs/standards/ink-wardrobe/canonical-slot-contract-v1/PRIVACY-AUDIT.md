# 包内容隐私审计与建议放置位置
候选目标（仓库相对路径）：`docs/standards/ink-wardrobe/canonical-slot-contract-v1/`。当前旧装扮标准目录中已有模块化文档，本包作为独立子规范，不覆盖旧版。建议将来经审核后在旧标准目录README加入一句入口：“模型/衣装一次认证 + 饰品一次认证 + 变更协议代表回归，禁止N×M；详见 canonical-slot-contract-v1/README.md。” 本候选不包括对旧README的实际修改。

包中仅UTF-8标准文本、独立JSON元数据schema、虚构无实际资源的样例、纯元数据校验及自测，不包含真实R1–R5注册表、图像、截图、真实源SHA清单、账号、学生、真实权限、业务价格、后台实现、数据库/日志、密钥、个人路径。样例的实际SHA字段为null、文件名均明确不存在，且输出renderAllowed=false、officialAuthorityVerified=false。真人模型验收证据仅保留本地私有记录，不随本包复制。
文本规则扫描检查盘符及本地绝对路径、网络地址、邮箱/个人号码类标识、密钥格式、私有文件ID、长真实哈希以及二进制/资源文件类型；唯一预期HTTPS为公开JSON Schema标准地址。无实际仓库写入、Git操作或生产动作。文件哈希清单附后，不包含清单自身。

