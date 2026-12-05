# 其余角色皮肤上线 · 2026-12-05

用户直接授权“上线绘制的其余角色皮肤”。范围是已有skins配置的校服、云纹汉服、秋分、结业男女各一张，共8张；免费男女素衣保持原样。两张未绑定ID的旧装饰套装不冒充这些配置。

源自84fbfdf92f8e798ffe1dd97c09b135aa4d04adc0的gpt1-rgba标准尺寸图，逐字节复制到public/characters对应既有文件名；源码/源图SHA、PNG格式、尺寸、体积、alpha bbox和底边记录见manifest.json。8图均1024×1536、RGBA8、250000B以内；底边8%，四边全透明。原稿有损减色为历史处理，本轮没有再染色/去色或重画，学校真实制服版型未提供，不能声称与实体校服完全一致。

## 验证

- 独立Codex目审浅深底8图及指定桌面/手机实际页面，并独立核对8图与原ref逐字节相同，未发现确证P1/P2；原文codex-review.txt。
- 453测试、类型与构建/产物自检通过。CSS252.0KB告警保留。上次手动打包故障检查脚本误名为*.test.cjs导致Vitest误收集，本轮仅将文档工具改名check-package-rejection.cjs，随后39文件453测试通过，业务代码不改。
- verify-ui.cjs在实际built预览1440/390验证8图换装，共16项角色显示及4项大厅显示；所有业务API均显式SIM拦截，拥有皮肤列表模拟，不真实购买、赠送或扣款。ui-checks.json与截图为实际记录，独立审核未冒称重跑交互。

## 发布

新独立工作区D:/工作/pet-garden-gpt-skins-20261205，分支release/gpt-character-skins-20261205，基于当前线上发布2f421b7。只部署8张新增PNG与回执，不更新前端包/根入口、后台、皮肤ID/价格/解锁条件或名单；原素衣/二鱼/背景视频均保留。

create-package.cjs核对src/server/seeds/package/base图片不变、图片SHA、精确归档白名单；publish.ps1使用已有受限site-deploy账号，先锁、旧入口SHA、目标缺省检查、包SHA、备份及tar可读，再验checksum和复制、逐图复验，发布后根入口SHA仍须不变。私钥在仓库外，无sudo。

实际版本、备份及线上HTTP与双端SIM结果在发布完成后追加。该次上线仅补齐既有皮肤图片，不等于向所有账号自动解锁皮肤，也不验证真实购买流程。

## 实际发布结果（用户上下文 2026-12-06）

已发布代码77b1d4f，回执releases/character-skins-20261205-77b1d4f.json。只增加8张PNG与回执，前端入口、JS/CSS、后端、seeds/价格/解锁、原素衣未改变。入口SHA仍7bc7aafb4750c5db7d6ab20068ac76430f1592f01552f7d725dd3e1926031dd8。

备份/home/site-deploy/backups/character-skins-20261206-000346-132ce41f37814cc4bac85cb57f495288.tgz，发布前生成并tar目录校验通过，未实演回滚。远端精确归档白名单、全部文件SHA、目标缺省/无悬空链接、备份/入口门槛均通过；复制后8图与回执再校验，网页入口仍不变。

HTTP下8张图逐项SHA相符，健康检查ok；公开站点实际静态资源在Edge1440/390完成16张角色换装截图及4张大厅截图，记录live/ui-checks.json，错误列表为空。业务API仍全部SIM拦截，没有生产购买/积分写入/赠送。未解锁的皮肤继续按原条件解锁，并非给所有账号自动发放。

HTTPS检测两次出现EOF或超时，未修改证书/nginx；已用http://sherryworkspace.cn/pet-garden/character完成上线验证。该HTTPS连接异常作为已知网络问题保留，不把HTTP成功声称HTTPS成功。独立发布后目审原文codex-live-review.txt另存。
