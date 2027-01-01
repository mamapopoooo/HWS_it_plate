# 墨境 / 魔境 版本日志（公开可同步版本）

核对日期：2026-12-25（北京时间）。此文档独立于实际程序；按两个项目分别保留版本名称，不把墨境和魔境相同编号误作同一版本。

## 当前发布

- 墨境 V58（2026-12-24 23:55）：单方退出后的结果页及房间清理，未结束回合重连，等待房间房主移出与重新允许加入。合并版本真实本机合成双客户端四组验收、房间后端26/26；正式公开文件31/31、独立公网36/36。仅客户端公开资源在公开同步范围内，私有服务端部署不随本仓库发布。正式账号真实对战未独立复验。
- 魔境 V44 的 215/1405 后续发布（2026-12-24 17:09，发布批27）：两套召唤物贴图上线。独立公网13/13；实际真人战斗视觉尚待确认。此记录沿用已有版本基线和批次标识，不擅自重编号为 V45。

## 公开仓库同步状态

目标分支 `rc-mojing-20261213`；核对时远端 HEAD `ba3d1348734b112859ab950e159b7fb72ded49b9`。以下公开差异已在本地保留，尚未上传该分支。版本日志本身亦仅为待提交稿，不代表 GitHub 已更新。首次组合差异清单 SHA256：`47758178fe45b22684afb8a39b08fa652ecea4957f4b2f24563f5e7512cdc608`；其文件当时已保存，实际历史版本号未重命名。

“历史冻结”表示本地存在对应差异记录，不能仅凭文件名推断当时正式上线；“历史正式记录”表示已知此前发布记录，本次未重新验证历史版本线上状态。标注正式时间和公网检查数量的是有独立正式回执的当前/近期版本。表中历史日期为归档日期，不冒充精确发布日期。

| 版本/批次 | 归档日期 | 改动简介 | 证据状态 | 回退根 SHA256（旧→新） | 差异清单 SHA256 |
|---|---|---|---|---|---|
| 魔境 V45（旧发布记录） | 2026-12-23 | 动态刷怪、融合与动效持续时间 | 冻结记录；非当前服 | `4cf2f743ea54a3f462d8103c8bd5dcdb8f3fd147868aa22a32596c06335ecef5` → `b7ffa005bf22365148aae57d060d3718121fe594e372292a040360c783ecfc5d` | `6e81f0a2297903bc96d74b89b0a31472954426f7f9247609231f47bd0e913e42` |
| 墨境 万灵背景批28 | 2026-12-23 | 万灵背景绘制 | 历史正式记录 | `fb7224e0b46584a13b9c22b595e101043028e148c376a38523feeb010c9f72f6` → `9b461ce814708f31ec33e202ffa3e28bd975c3d4dde9ac1841838cfce7211363` | `2ee5acdef000b96459614dbe40b8ae72a8952eb1877bd908199320a0b77d554f` |
| 墨境 V34 | 2026-12-23 | 大厅与建筑布局 | 历史冻结 | `9b461ce814708f31ec33e202ffa3e28bd975c3d4dde9ac1841838cfce7211363` → `062be23a13138cdfb2b2b46e07417f97a0714d299fd86cf6f65f85e2750e2f25` | `3fb33c11799e5e2f5cbf3ffdebdbe845de3ffc13989887a5f11e93f05570d128` |
| 墨境 V35 | 2026-12-23 | PvP角色及灵力条 | 历史正式记录 | `062be23a13138cdfb2b2b46e07417f97a0714d299fd86cf6f65f85e2750e2f25` → `dbc93d1af80956e99b881360b773286c3d6e6e236d54447b811dfe1865b76cf9` | `88bd4242d3cbbbf3531e0ce6046bdc3af675ecce376bed258cf6c36e94cd104a` |
| 墨境 V36 | 2026-12-23 | 大厅牌匾水墨字 | 历史冻结 | `dbc93d1af80956e99b881360b773286c3d6e6e236d54447b811dfe1865b76cf9` → `74c237e5191310a7bbe53da54e8428e91eceaa6de0aca3267156716c4721f7e0` | `ee11dc794801d9ed0a7c618a1ecf23f2f38a1a0932ea7e276ed6a64931031f76` |
| 墨境 V37 | 2026-12-23 | 大厅牌匾对比度 | 历史冻结 | `74c237e5191310a7bbe53da54e8428e91eceaa6de0aca3267156716c4721f7e0` → `d819d0537d2b366174a289ec51cd76c26f3abe7317a516581eacfc9e008e0920` | `dfbc056dd0edcfcc77192691e21c81d0e5831b5aab7310e6d135d909f9afd661` |
| 墨境 V38 | 2026-12-23 | 大厅牌匾去描边与发光 | 历史正式记录 | `d819d0537d2b366174a289ec51cd76c26f3abe7317a516581eacfc9e008e0920` → `1f04a8f0d9d2e4b6217d9ffd5e8ebefbf27e16d79d3ce4951cdf74067b42293c` | `a3d945264e369a877f297c33aad05598a9e1b42ea406343483d0dfac18b4c1ae` |
| 魔境 V39 | 2026-12-23 | 召唤物资源候选 | 旁支；不直接用于当前链 | `b7ffa005bf22365148aae57d060d3718121fe594e372292a040360c783ecfc5d` → `330b71a6bf576120545cd2b6341b305aace99aef04b51e53336a536e95c9d8f4` | `1ee5e45e726684390fc9a219656ef31a0c23fdc3ed04f711eeb32e8b075cd514` |
| 墨境 V39 | 2026-12-23 | 山门与万灵资源 | 历史冻结 | `1f04a8f0d9d2e4b6217d9ffd5e8ebefbf27e16d79d3ce4951cdf74067b42293c` → `2cfb35c3aeae0d4e6d367c53b94929d74fabb126e8a750770907d9f420cfc7ea` | `82c1e29e918abe53c6ccdcd77c3158eab53c8b6deee19de305346910bdcc51d4` |
| 魔境 V40 | 2026-12-23 | 召唤物路由 | 历史冻结 | `b7ffa005bf22365148aae57d060d3718121fe594e372292a040360c783ecfc5d` → `41842dbb7f6a9316f0ec94cc4de724df0ad9b66ddff610a71af80d0f98324570` | `0ca362394df02cb0ed0488ab11a13e645ec63050ae57423a673bdcad572b3524` |
| 魔境 V41 | 2026-12-23 | 毒系召唤素材 | 历史冻结 | `41842dbb7f6a9316f0ec94cc4de724df0ad9b66ddff610a71af80d0f98324570` → `5cca6bfc559ea6efe718dbc3b68571aa250ebf10548f398bd6775c314e281bb4` | `3aa5b5f59e43b7325219d5ec9cef854c4ee09df7ec10335de1027d31cc370b72` |
| 魔境 V42 初版 | 2026-12-23 | 复活火焰首领 | 已被V42修正版替代；不可直接续接 | `5cca6bfc559ea6efe718dbc3b68571aa250ebf10548f398bd6775c314e281bb4` → `ca3d2d603ee61ee3e7909628abb08fab437fe3769d13dc8a87ca778ab5c83d0e` | `de5ec02613112c7ba2ab8647f351c01e56245570a45c5de15c91369689aa1b78` |
| 魔境 V42 修正版 | 2026-12-23 | 复活火焰首领 | 历史正式记录 | `5cca6bfc559ea6efe718dbc3b68571aa250ebf10548f398bd6775c314e281bb4` → `9250d14bb3df2018118008cca529ffcef2e53c535a4bedfe602cf17707dae4c4` | `14966af6634cf2e7b5e20266ceac7416a8e969e30b1e3125b14e5164875527e0` |
| 墨境 V42 | 2026-12-23 | 四象60抽保底显示 | 历史正式记录 | `2cfb35c3aeae0d4e6d367c53b94929d74fabb126e8a750770907d9f420cfc7ea` → `a7134980ea3d5bc712cfd6a4f89df1190e1d52a87641e9c960d8cad352d29fc3` | `3f8dfee0d117efedf1a377726b195ba06cc9a9e58299aac0ddb1dc84c03e47a1` |
| 魔境 V43 | 2026-12-23 | 复活重甲首领 | 历史正式记录 | `9250d14bb3df2018118008cca529ffcef2e53c535a4bedfe602cf17707dae4c4` → `9b8280ebf7992eec0ffb52339867a616892e66c1f0056df9df2bbdb4948c2335` | `509b61fb52e9310019f1678ecfb79d78a4de99e3bb4e7e03af3321fb9cc5cf19` |
| 魔境 V44 | 2026-12-24 | 复活骷髅将军 | 历史正式记录 | `9b8280ebf7992eec0ffb52339867a616892e66c1f0056df9df2bbdb4948c2335` → `2dc4e20228f037662e4cd677761520637871ca606f3df48e903672ee8f777c7b` | `66a66d1fda49620c8f1d0e11d0fc78c07a316d3b8eef57cdadbcc34b48aec11c` |
| 墨境 V43 | 2026-12-24 | 灵兽技能图标批次 | 历史冻结 | `a7134980ea3d5bc712cfd6a4f89df1190e1d52a87641e9c960d8cad352d29fc3` → `cb8b337da8b8325e45e69d5c4ac9e4d605422b5a705607a90672ec0847a670d5` | `5ddcf9d6bd47d60b01a3f85ab3feb630c15de3d677fc7279a82e2fc2548c6218` |
| 墨境 V44 | 2026-12-24 | 灵兽技能图标批次 | 历史冻结 | `cb8b337da8b8325e45e69d5c4ac9e4d605422b5a705607a90672ec0847a670d5` → `f428c51506097d5c735e2454be9d585973c8d45fdb202fbc7090a5b2f55d2dd3` | `2627852d866e41a6ac2eda40f6672ad9b5eb2378cac603e5b70b34a88b8c141d` |
| 墨境 V45 | 2026-12-24 | 白虎动作 | 历史冻结 | `f428c51506097d5c735e2454be9d585973c8d45fdb202fbc7090a5b2f55d2dd3` → `3b865b94dc6e4b32517d3a58d1d9f999dde61d1a6186b485e1cd8971d91d673f` | `2526cfc0f48317f3812a72ce74b5f3f2a9930470284dcc96881112be7a3c2990` |
| 墨境 V46 | 2026-12-24 | 白虎护盾动作 | 历史冻结 | `3b865b94dc6e4b32517d3a58d1d9f999dde61d1a6186b485e1cd8971d91d673f` → `4d41280903220e1862da72e069762e50ad3b142bd3a7601d2b90f18a8ec2816f` | `e3104ee4c795779bf19b3e9a65db5b159ff45893ecda57804c753dd973b82e29` |
| 墨境 V47 | 2026-12-24 | 灵兽技能图标批次 | 历史冻结 | `4d41280903220e1862da72e069762e50ad3b142bd3a7601d2b90f18a8ec2816f` → `66dd3dc541e3c2c09551e7cfc7f173a9ce2cfeaf131276e5ee8182b01c203f28` | `3702640968609883af6473f962942419991a925b8d06df60f18e108bacf0dbd0` |
| 墨境 V48 | 2026-12-24 | 78只灵兽234技能图标 | 历史正式记录 | `66dd3dc541e3c2c09551e7cfc7f173a9ce2cfeaf131276e5ee8182b01c203f28` → `9aa011eb613e9573157da1db62d4678db95fdc0f893561f07d26f5091d054452` | `211fceb2dcee42b9068979d27a7eae9627c07f914aac062470f0d35ce8591fdf` |
| 墨境 V49 | 2026-12-24 | 青龙动作 | 历史正式记录 | `9aa011eb613e9573157da1db62d4678db95fdc0f893561f07d26f5091d054452` → `9bf867c6ec5cddd01a77ee88102463b7dd1a265f5bb56cbc23d187f7e270760b` | `0e424de7794336eea807adb59a6c02cfb629e99c55335b90d2357425d63c2c12` |
| 墨境 V50 | 2026-12-24 | 玄武动作 | 历史正式记录 | `9bf867c6ec5cddd01a77ee88102463b7dd1a265f5bb56cbc23d187f7e270760b` → `6b7f1dfbaf73649a9fb010e75fa0b31f9c1ab4c915f2cf8bd2d598f550fc9390` | `e9869c6eac43ee57ff3da15fd8ba9d753956e752221922149970905e7a715d5b` |
| 墨境 V51 | 2026-12-24 | 朱雀动作 | 历史正式记录 | `6b7f1dfbaf73649a9fb010e75fa0b31f9c1ab4c915f2cf8bd2d598f550fc9390` → `9605bbfd4be3e136151854e8ddb6483d8093af2f34d1cd2fc2f6e404ba79970e` | `b7f285809d8cbaa6498f82f0ec60a9f47e22efbe02797650dbd6d60f0ee2a883` |
| 墨境 V52 | 2026-12-24 | 太阴动作 | 历史正式记录 | `9605bbfd4be3e136151854e8ddb6483d8093af2f34d1cd2fc2f6e404ba79970e` → `2750eb6e88c03048580f315b3bc6eea1a3f344472af21b2e364bee2bd9ef146d` | `463e4ec27a08c26fab46bdb6524f1e980a47eecab259b39fa494d86562c4bc44` |
| 墨境 V56 | 2026-12-24 | 新增部分灵兽动作、教师重置流程与训练师显示 | 正式12-24 13:03；公网36/36 | `2750eb6e88c03048580f315b3bc6eea1a3f344472af21b2e364bee2bd9ef146d` → `e896fdba3dfa33f2706807b34e8259885b7f092fb842c4f42c62ea8f11cf218e` | `947bee3896abe5d45c2a8aa5d9be34282a33b2a605caa44aaf793eb739cbd3ce` |
| 墨境 V57 | 2026-12-24 | PvP图像引导及返回导航 | 正式12-24 13:17；公网34/34 | `e896fdba3dfa33f2706807b34e8259885b7f092fb842c4f42c62ea8f11cf218e` → `1817f2df7455e27f13c6ca5aef7d9649ddf3a8b45daccdb36d18291321d6f325` | `c438b82270484ed077b87eb330a90326d2848efcdaeea1f3b763d2735372196d` |
| 魔境 V44 后续（发布批27） | 2026-12-24 | 215骷髅大军、1405维修召唤物新贴图 | 正式 12-24 17:09；公网13/13 | `2dc4e20228f037662e4cd677761520637871ca606f3df48e903672ee8f777c7b` → `4bf496c2ff3990540436b9b41d483aab2d68dee43476dff13c13b30f46b93229` | `b64966e3213fa71d14a4cace5622a5f103b3652d22283f8fdc28be7acc7e09df` |
| 墨境 V58（发布批28） | 2026-12-24 | 单方离场结束、未终局重连、房主移出/重新允许 | 正式12-24 23:55；公网36/36 | `1817f2df7455e27f13c6ca5aef7d9649ddf3a8b45daccdb36d18291321d6f325` → `4397d3d9871d5e4189ea35b5f1f1b54a8342da1d77b27bbd5e333277c1e51d8a` | `f8c22790e4f213dd0056eab537d93843f30fd05d3b757ba5ef4c898cc00b6bba` |

## 回退与后续维护

每次发布先记录独立项目版本、北京日期时间、变更、验证范围、上一版本公开根哈希、新公开根哈希、差异清单哈希及实际同步提交。未上线的候选另列，不冒充正式服；同步完成后用远端已核实提交更新本表。回退须按准确前驱核对，不按编号大小猜测，尤其魔境 V39 旁支、V42 初版与修正版；GitHub 公共静态记录不等于完整服务端备份，不承诺由公开仓库独立还原私有数据或部署。禁止将账号、真实身份数据、密钥、日志或私有服务端实现纳入公共同步。历史条目只追加更正，不删除或重写既有发布事实。

## 2026-12-25: Magic 20261225-Visual4 (formal; batch 29)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic 20261225-Visual4 | 2026-12-25 08:39 +08:00 | 1701/1703/1733/1723 original art, three actual-radius cues, no other changes | Public HTTPS 17/17; live combat not yet verified | \`4bf496c2ff3990540436b9b41d483aab2d68dee43476dff13c13b30f46b93229\` → \`9ad477e9a28e96f5f3e9e7255acce40b4434f04f62c06bc6753a400a3401d562\` | \`2ad456796e5df012a4b0e61fe505aa1302a719acd0ea4fcf9d34aecc18aff48b\` |

Normal GitHub push unavailable; local delta frozen, no remote commit claimed.

## 2026-12-25: Magic 20261225-Visual4-Rbase (formal; batch 30)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic 20261225-Visual4-Rbase | 2026-12-25 11:44 +08:00 | All four careers rank-one common short teleport; older R levels and valid necromancer swap retained; no-target short teleport; no R specialization or revival, no art/backend changes | Static source 22/22, inline syntax 60/60, public HTTPS 21/21; actual battle not yet tested | `9ad477e9a28e96f5f3e9e7255acce40b4434f04f62c06bc6753a400a3401d562` → `1ee5278d22c9f2a25d83ef5b1352e45674d9cd85df020dd30c4e1ae50ef5d934` | `bdd4548eecdf57d204976c7f629437ff511bec3ed583e54e9f725fdac251fc62` |

Normal GitHub push unavailable; local reversible delta frozen, no remote commit claimed.

## 2026-12-25: Magic 20261225-Visual4-Rbase-MobileV3 (formal; batch 31)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic 20261225-Visual4-Rbase-MobileV3 | 2026-12-25 (owner approval 12:26 +08:00) | Mobile landscape/portrait layout, joystick, R/E and touch aiming, full-viewport fallback, mobile skill selection and HUD; original desktop/Rbase/assets/guard/backend unchanged | Independent Edge DOM 6/6, R source 22/22, touch source 6/6, inline syntax 61/61; formal public HTTPS 21/21, actual phone and battle not yet tested | `1ee5278d22c9f2a25d83ef5b1352e45674d9cd85df020dd30c4e1ae50ef5d934` → `e09848741a341277ea74555cce9a57e4c432ab7f4a845621c0ed91400e738f2e` | `fbfd8d2b01bd65a21fa772ea71ef25ef7f5cc8e9b240b47a086827ed6486b9c9` |

Normal GitHub push unavailable; local reversible delta frozen, no remote commit claimed.

## 2026-12-25: Magic 20261225-Visual4-Rbase-MobileV4 (formal; batch 32)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic 20261225-Visual4-Rbase-MobileV4 | 2026-12-25 (Beijing; exact publication time not recorded here) | Mobile ordinary attacks auto-lock nearest living visible foe; PC mouse and R/E controls retained; native fullscreen then landscape lock, truthful portrait fallback and owned-lock exit; no other gameplay/assets/guard/backend changes | Independent Edge DOM 6/6, R source 22/22, touch source 10/10, inline syntax 61/61, native fullscreen/exit and mouse fixture; formal public HTTPS 21/21; V3 phone gameplay observed, actual V4 handset auto-rotation and combat pending | `e09848741a341277ea74555cce9a57e4c432ab7f4a845621c0ed91400e738f2e` → `1437d6bb2df72353859371bb7f90fdc541930ab1bd94adaaead2b741a3b55e6c` | `313a33f86ecff4e544ae236c277779e72982edc201527a1aabc0d1dfdecc1ad0` |

Normal GitHub push unavailable; local reversible delta frozen, no remote commit claimed.

## 2026-12-25: G6 W09 Archive R2 (formal; batch 33)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W09 Archive R2 | 2026-12-25 (owner approval 13:09 +08:00) | G6 W09 RFID course entry, curriculum and student/teacher learning-archive integration; separate course and teacher static roots; W16/Ink/Magic unchanged | Local reviewed dossier 33/33 and guarded operator 23/23; actual service-UID context and approved startup; external public HTTPS GET 91/91 and protected anonymous refusal 3/3; real campus student completion pending | Course `e079b299431596521481e22792ec748e6ed3cf4383dcc585d1464d99e3cbc98e` → `62948648a34310d224d337450eea194e97e85814f0ba1f6fb1fba4e00326710c`; teacher `6a71a76278a5361f051be6c822907b8c723b257727d473378a9b2f1209c91c27` → `a3cac08e87ab0b1c079c164ab1cab30e68d5602f4e126fa0051cfa5f5d6eb62e` | `277d1d8142f5fe30e624368e49bbb2654ffef5bafceca4019c94337687deff3d` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. R1 failed attempt excluded from successful releases.

## 2026-12-25: Independent Practice R3 (formal; batch 34)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Independent Practice R3 | 2026-12-25 (approximately 13:54 +08:00) | Independent grade-specific review practice, two existing public entries plus five new static files; teacher CSP includes original W09 and reset paths; R1/R2 preflight only and not deployed; W09/Ink/Magic retained | Actual service-UID preparation and approved startup; formal external HTTPS 96/96 (one old asset timed out on first attempt, verified exact on retry); protected anonymous endpoints 5/5 refused (401); non-origin protection and teacher CSP verified; private paths HEAD 4/4 404; real campus student practice pending | Course `62948648a34310d224d337450eea194e97e85814f0ba1f6fb1fba4e00326710c` → `da42f50df9ce10e5dfadf59100a79f40c49bd9323d39041e1fcabe0746260772`; teacher `a3cac08e87ab0b1c079c164ab1cab30e68d5602f4e126fa0051cfa5f5d6eb62e` → `95ea643fdd5a273b64f0a37b6f8c13e7c4765c6fb5ddee95a193f9c6a57a5ec4` | `77e8725b8f16861d2fc2f94de467f8ada76a346f8da8fda6cca5d2e228572e1c` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment material and question banks excluded.


## 2026-12-25: G7 W06 Secret Mailbox R3 (formal; batch 35)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G7 W06 Secret Mailbox R3 | 2026-12-25 (approximately 14:10 +08:00) | New G7 W06 interactive Secret Mailbox course and student/teacher learning archive; W09, independent practice and other formal game entries retained; two updated public roots and five immutable additions | Actual service-UID policy context and approved startup; external public HTTPS 101/101 on first pass; exact anonymous protection 11/11 (W06 3, W09 3, practice 5); private paths HEAD 4/4 404; teacher CSP script/connect 14/21 and actual DOM refs checked; real teacher/student course use pending | Course `da42f50df9ce10e5dfadf59100a79f40c49bd9323d39041e1fcabe0746260772` → `a41e71d610ee12496fe2ac0ce89d1eb1c3eb3f93614d99bb066b8a5f2e7af06d`; teacher `95ea643fdd5a273b64f0a37b6f8c13e7c4765c6fb5ddee95a193f9c6a57a5ec4` → `9ed4c39ea3d3e4876aa6002d7bd5e04cd595249461e9fd128647ed05df2c7319` | `396dec5488949cceb638f1e457d619e14c0407a2ca29b8f665268b33615c7efc` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment material and question banks excluded.


## 2026-12-25: Arcade Access Bridge R2 (formal; batch 36)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Arcade Access Bridge R2 | 2026-12-25 (approximately 14:22 +08:00) | Ink-to-Magic iframe access-check bridge retains original access policy and guard; two entry roots and nine immutable JS additions, nine prior JS retained; R2 publisher fixes exact normal redirect handling; curriculum, teacher, backend and services unchanged | Legal synthetic HTTPS bridge 15/15, static Edge dependency graph 9 new/9 retained, publisher R2 tests 29/29; actual external public HTTPS 110/110 on first pass, old protected anonymous endpoints 11/11 refused exact 401 and original arcade CSP/guard retained; real campus game/student use pending | Ink `4397d3d9871d5e4189ea35b5f1f1b54a8342da1d77b27bbd5e333277c1e51d8a` → `e8f47caa62c5747d5b954e100ae159271d89dfa854b42d28800ba9e91fa623fe`; Magic `1437d6bb2df72353859371bb7f90fdc541930ab1bd94adaaead2b741a3b55e6c` → `3b1ac8b547830a87441852064516cad72a00be0a45d739312b692e69289fa698` | `83a7965a3212c10c01ecee7fd019f22284f6553fc43a279c74cb1114ee53e10f` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence excluded.


## 2026-12-25: G6 W05 MQTT Message Post Office R3 (formal; batch 37)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W05 MQTT Message Post Office R3 | 2026-12-25 (external verification 14:27 +08:00) | New G6 W05 MQTT interactive course and student/teacher learning archive; two updated public roots and five immutable additions; W06/W09, practice and Ink-Magic bridge preserved | Actual service-UID policy context and approved startup; formal external public HTTPS 115/115 on first pass; exact anonymous protection 14/14 (W05 3, W06 3, W09 3, practice 5); private paths HEAD 4/4 404; teacher CSP script/connect 17/22 and actual DOM refs verified; real classroom use pending | Course `a41e71d610ee12496fe2ac0ce89d1eb1c3eb3f93614d99bb066b8a5f2e7af06d` → `beeffb0736b7c0e439501d0dfd0108477dc4ae6f0c9fbae1c0a6a6fbf55edb7d`; teacher `9ed4c39ea3d3e4876aa6002d7bd5e04cd595249461e9fd128647ed05df2c7319` → `281f01105b58f97d18d899d69d8e9998f1e2ca88097348b3ce2c0bdac6e47b7d` | `d2adf1cc3763ac0fca7823783706ef2276798ac274a6ad01d7b9f5a9a7694ea8` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence and question banks excluded.


## 2026-12-25: G6 W06 mPython Workbench R3 (formal; batch 38)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W06 mPython Workbench R3 | 2026-12-25 (external verification 14:40 +08:00) | New G6 W06 virtual control-board interactive workbench and student/teacher learning archive; two updated public roots and five immutable additions; W05/W09/G7W06, practice and Ink-Magic bridge preserved | Local legal synthetic course 24/24; actual server policy/service verification; formal external public HTTPS 120/120 on first pass; exact anonymous protection 17/17 (four course routes x3, practice 5); private paths HEAD 4/4 404; teacher CSP script/connect 20/23 and actual DOM refs verified; real classroom use pending | Course `beeffb0736b7c0e439501d0dfd0108477dc4ae6f0c9fbae1c0a6a6fbf55edb7d` → `d7366c5436e4d7faa07add93133fc02d300c12597ae11978514e387e82d5261b`; teacher `281f01105b58f97d18d899d69d8e9998f1e2ca88097348b3ce2c0bdac6e47b7d` → `3b595bcbb54631097f0eb3750d9fd2a666685ce5d1838cc577865bee4c961094` | `2973d676262d522b22e0b7c74a2558a3d88af34422496c087219a37434d224e5` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence and question banks excluded.


## 2026-12-25: Portal Cache R2 (formal; batch 39)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Portal Cache R2 | 2026-12-25 (external verification reported by 14:58 +08:00) | Exact 19 mutable public locations (16 HTML, 3 unversioned shared assets) now revalidate on ordinary navigation; versioned assets and existing access policies retained; no static file contents changed | Actual server 141/141 public byte hashes and 17/17 anonymous guard checks; independent Windows HTTPS 31/31 exact routes and cache headers, 17/17 strict anonymous 401; original client's stale-page cause not established and existing cached client may need one ordinary refresh. R1 failed and automatically reverted; not a successful release | All 141 public content hashes retained; no static roots replaced | `c4dd5cf6d1a4455e00cde1d72e3244ab6dfebc3dfd07d4c15d9d78b3fba95026` |

Normal GitHub push unavailable; local public-facing policy-only delta frozen, no remote commit claimed. Private configurations and deployment evidence excluded.


## 2026-12-25: G6 W07 Heartbeat and Rock-Paper-Scissors R4 (formal; batch 40)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W07 Heartbeat and Rock-Paper-Scissors R4 | 2026-12-25 (external verification reported by 15:14 +08:00) | G6 W07 interactive course and student/teacher archive, two updated public roots and five immutable additions; twelve archived courses, practice and Ink-Magic bridge retained. R3 publication failed and reverted; R4 fixes a long CSP parameter while preserving exact effective protection, not relaxing policy | Actual service-UID and six server markers verified; after convergence 147/147 public hashes and 33/33 cache routes; independent Windows HTTPS 147/147, cache 33/33, teacher CSP 23/24 exact, 20 strict anonymous 401 and 4 private HEAD 404; real classroom use pending | Course `d7366c5436e4d7faa07add93133fc02d300c12597ae11978514e387e82d5261b` → `798550b91910d63338b1a3b1385d3b01c1e03b7f2ea2167a7b04f6f809e4f543`; teacher `3b595bcbb54631097f0eb3750d9fd2a666685ce5d1838cc577865bee4c961094` → `e27b52eb77d5b5f4e18c353ffea218639de98c1850c8fa2ce0749e4051a48aa4` | `c25f3f39c68a243cd6d511fb10a7d31ed9b9afc346193a8bad76b82d6494d813` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence and question banks excluded. The failed R3 is not a successful release.


## 2026-12-25: G7 W07 Network Express Station R4b (formal; batch 41)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G7 W07 Network Express Station R4b | 2026-12-25 (external verification reported by 15:28 +08:00) | G7 W07 interactive network course and student/teacher archive, two updated public roots and five immutable additions; thirteen archived courses, previous cache revalidation and privacy protection retained. Initial R4 preflight failed on filename typo without production change; R4b is the actual formal release | Actual syntax both pass and seven startup markers verified; formal server 153 public hashes, 35 cache routes and 23 anonymous protected endpoints; exact effective teacher CSP 26/25. Independent Windows HTTPS 153/153, 35/35 cache, anonymous 23/23 strict 401 and 4 private HEAD 404; real classroom use pending | Course `798550b91910d63338b1a3b1385d3b01c1e03b7f2ea2167a7b04f6f809e4f543` → `c3656bd8827d8cf2c38f867c017b29a1fc5cf6aa9306695d6de7422871635974`; teacher `e27b52eb77d5b5f4e18c353ffea218639de98c1850c8fa2ce0749e4051a48aa4` → `627dbc350cfd59e095d79ac234469d2e2071eec22862b20e88178367d4c671ad` | `1c994df23d7ad9223b7e0965753659b5f92ecd82fe42aedc52f17c57e4105677` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence and question banks excluded. The initial failed R4 preflight is not a successful release.


## 2026-12-25: G6 W01 Home Network Sandbox R4 (formal; batch 42)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W01 Home Network Sandbox R4 | 2026-12-25 (external verification reported by 15:41 +08:00) | G6 W01 interactive home-network course and student/teacher archive, two updated public roots and five immutable additions; fourteen archived courses, prior cache revalidation and privacy protection retained | Local legal synthetic Edge/API 25/25 and boundary 16/16; actual eight startup hooks; independent Windows HTTPS 159/159 public exact hashes, 37/37 no-cache routes, teacher CSP 29/26, 26/26 exact anonymous protection and 4 private HEAD 404; real classroom use pending | Course `c3656bd8827d8cf2c38f867c017b29a1fc5cf6aa9306695d6de7422871635974` → `42a615377cbb66267421f66da0136480e3114599e22db15a403001a4265281d8`; teacher `627dbc350cfd59e095d79ac234469d2e2071eec22862b20e88178367d4c671ad` → `6c0ed20a507c5acaa144667eecf2b8657d96062093e478e8d021750301867007` | `ac8c64126329ebe6f21fb0a0292650ee4ca05067240e06a498aa19412a7ac8b2` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence and question banks excluded.


## 2026-12-25: G6 W02 Network Clinic R4b (formal; batch 43)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W02 Network Clinic R4b | 2026-12-25 (focused external verification reported by 15:57 +08:00) | G6 W02 interactive network clinic and student/teacher archive, two updated public roots and five immutable additions; fifteen archived courses, existing cache and privacy preserved. Initial R4 preflight had a filename path typo, no production change; R4b is actual success | Local R4b 87 exact tests; actual server 165 public byte hashes, 39 cache routes, 9 startup hooks and 29 strict anonymous guards, teacher CSP 32/27. Independent Windows full 165 scan incomplete due network read timeout; focused 44-route union passed (all 8 changed and 39 exact cache routes), CSP32/27, 29 strict anonymous 401 and 4 private HEAD 404. Real classroom use pending | Course `42a615377cbb66267421f66da0136480e3114599e22db15a403001a4265281d8` → `085ee796dd84a4e3701f86df17e9c0bd26b4fe081f7604621a60527bae22861d`; teacher `6c0ed20a507c5acaa144667eecf2b8657d96062093e478e8d021750301867007` → `a2c28bbf2f6a3ec660eab6de5235acc10daa9a218f3b7b18342edbfd56eea0c0` | `947c2f3ae471cd7fb57b23fe3981ccca8998ed12480e043448794eec619e442f` |

Normal GitHub push unavailable; local public-only reversible delta frozen, no remote commit claimed. Private deployment evidence and question banks excluded. Initial failed R4 preflight is not counted as a successful release.


## 2026-12-25: Mobile R4c (formal; batch 44)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Mobile R4c | 2026-12-25 (Beijing) | Independent full-screen mobile layout and E above-right of R; original controls/desktop retained | Windows Edge multiview 7/7, multitouch; exact formal external game root and protected pages 200, gate204; real handset pending | `3b1ac8b547830a87441852064516cad72a00be0a45d739312b692e69289fa698` → `c22182d66bb36a436fe87353a35799403a1e178f73770fbd60ce0e4fe70d5e89` | `cfb693cc0fd0f6b2816eac8cd12d541c1de458ea5f463a2729c939cf6439015c` |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.


## 2026-12-25: Guest Rank R5 (formal; batch 45)

| Version | Date | Change | Validation | Former → current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Guest Rank R5 | 2026-12-25 (Beijing) | Anonymous guest leaderboard UI append; server ranking separate, preserves already-published R4c layout; earlier combined attempt rolled back, not counted | External exact game root 200, gate204, board200 (casual-unverified, empty, shape valid), profile401; protected pages exact200; independent Edge two profiles and synthetic terminal 7/7, 50-person private loopback; real natural game/handset pending | `c22182d66bb36a436fe87353a35799403a1e178f73770fbd60ce0e4fe70d5e89` → `427531639fc1bd38ce06ab74c5661bf6bdc10852b2d25a2cd4bf415c1f79e502` | `9574d71db35768eaf115c8ed8192bb3a3961171d273febed1ae08939bbe8b292` |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.


## 2026-12-25: G6 W04 R4 (formal; batch 46)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G6 W04 R4 | 2026-12-25 (Beijing) | Signal-flow course, personal archive, teacher overview; retains mobile and guest ranking | Server 171/171 public, 41 cache, teacher CSP35/28, 10 startup markers; external Windows 107/171 cumulative (focus48/48, cache41/41), 32 strict401, 9 legacy guards, 4 private HEAD404; rank204/200/401; real classroom pending | 085ee796dd84a4e3701f86df17e9c0bd26b4fe081f7604621a60527bae22861d to 5e4a49e007bb2d096f380bcec203f07e3e4ecd942e75fb85e061719d1137a090; teacher a2c28bbf2f6a3ec660eab6de5235acc10daa9a218f3b7b18342edbfd56eea0c0 to 76a7186b33df586f081c7b1082a055ac36bb2719a3ab3f735446f6605335d200 | 4c918f88fdb79026c5785c2cd9a43fc4b95da00dc32fba2d7a5cdc259dc0fa5d |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-25: G7 W05 (formal; batch 47)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G7 W05 R3 | 2026-12-25 (Beijing) | W05 web workshop personal archive; teacher overview and catalog, preserves W04 and both games | Server 183/183 public, 41 cache, 36 strict anonymous; external focused 60/60 (14 new or changed), cache41/41, 36 strict401, 9 legacy, 4 private HEAD404, teacher CSP38/29, W05 no-store and 2 exact inline hashes (verifier CRLF normalization), rank204/200/401; external full scan not attempted, real classroom pending | 5e4a49e007bb2d096f380bcec203f07e3e4ecd942e75fb85e061719d1137a090 to 1b046fd75f5c898b51b4f83a823afb0ec29831940807311d870f1f2e06c07cd4; teacher 76a7186b33df586f081c7b1082a055ac36bb2719a3ab3f735446f6605335d200 to 0d81682a6d6d66a663ff28fbd798f756ee6d6783f0f288b292d1d4c48c584fb0 | efeea6de3f50e7c3ba09141897daf8bd41a56f61425decbe8d3bb232a702477d |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-25: G7 W04 R2 (formal; batch 48)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| G7 W04 R2 | 2026-12-25 (Beijing) | G7 W04 workshop and personal archive; teacher overview and catalog, retains G6W04/G7W05 and two games | Server 194/194 public, 41 cache, 40 strict anonymous; external focused 71/71 (13 new or changed), cache41/41, 40 strict401, 9 legacy, 4 private HEAD404, teacher single CSP41/30, W04/W05 no-store and inline hashes normalized exactly, rank204/200/401, pet302; external full scan not attempted, real classroom pending | 1b046fd75f5c898b51b4f83a823afb0ec29831940807311d870f1f2e06c07cd4 to ce37324e6622bedcfd7c19ad04625acb4e8e5816d5f3970271d99f1c4b67bda6; teacher 0d81682a6d6d66a663ff28fbd798f756ee6d6783f0f288b292d1d4c48c584fb0 to af9aa2a275021dfe3340de39a207b553fb1da20b8d96a5cba957ec59ed0b7c16 | 8890bf8e4b6e79c0a8a60529734153ca2b2a785a12a343df6ef07c585ce901cc |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-25: Dual current W03 R2 (formal; batch 49)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Dual current W03 R2 | 2026-12-25 (Beijing) | One atomic release of G6 input-processing-output and G7 HTML tags/skeleton; new independent paths and teacher archive choices, both historic W03 paths and data preserved; 18 current courses plus 2 historic supplements | Server 206/206 public, 41 cache, 48 strict anonymous; external focused 79/79 (14 new or changed), cache41/41, 48 strict401, 9 legacy, 4 private HEAD404, teacher single CSP44/32, both current W03 exact no-store and normalized inline hashes, old W04/W05 retained, rank204/200/401, pet302; external full scan not attempted, real classroom pending | ce37324e6622bedcfd7c19ad04625acb4e8e5816d5f3970271d99f1c4b67bda6 to e81b9618a77324d70e6b8a969589b0f1ed83f5169c46d7c87d9ef2a8be893d4f; teacher af9aa2a275021dfe3340de39a207b553fb1da20b8d96a5cba957ec59ed0b7c16 to b39b8e82e8942b6425775d3660bebc7f7eaee7558c4115836671669a8802aefe | d0d5a83303c69f483f3826ae790a9e66ea72401f787bdf1b20087622d7481af1 |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-26: Guest Rank R5-CSP1 (formal; batch 50)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Guest Rank R5-CSP1 | 2026-12-26 15:54 Beijing (external verified 15:55) | Corrected the Magic entry Content-Security-Policy connect-src to permit only the seven existing exact guest rank endpoints while preserving access-check, all other directives, and the public game document | Actual isolated native Edge 3/3: old policy blocks registration before backend; new policy sends registration and stores one synthetic identity, no registration CSP violation. Formal configuration syntax/reload pass, gate204/board200/profile401/register HEAD405, 6 protected public routes unchanged, 2 anonymous strict401. Windows public HTTPS 12/12, no production registration writes; actual user refresh/registration pending | Public CSP canonical SHA256 2d58645dc6c0caa39cf256e71e8cc1411e733322ca360c006d4cda01d667110a to f634b451c3c4776db81417fa4aa4e40d255f630ed753282fb1666ef91b5d4e8a; unchanged game document 427531639fc1bd38ce06ab74c5661bf6bdc10852b2d25a2cd4bf415c1f79e502 | d46970f0b940ca3621fbb0cda1ee9a7078ef31624b45bcc1dd47687bf330878d |

Local public-only reversible policy delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-26: Guest Rank R6 / Mobile R7b / Audio A2-Lite (formal; batch 51)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Guest Rank R6 / Mobile R7b / Audio A2-Lite | 2026-12-26 16:03 Beijing (external verified 16:05); user explicitly approved | Retry-safe nickname registration, mobile automatic landscape fallback with CSS specificity repair, 36-second original BGM and 18 shared category cues (126 active skill mappings and 7 passive selection cues), separate volume and mute; embedded mono compressed audio, no extra network requests or CSP widening | Windows native isolated Edge 20/20 (HTTP/SQLite dropped response, refresh/retry; AudioContext decode/playback/pause/volume, rotated full-map physical touch R and pause/resume, E correctly disabled before learned, narrow/natural landscape); 367/367 assets, no JS/CSP/external network errors. Formal atomic two-file publish/restart-ready and private rollback backup; independent public HTTPS 11/11, exact root/unique CSP, rank204/200/401, two strict401, unchanged protected course/Ink/teacher pages and existing DB identity. Physical handset/earned E not verified; real user registration pending | 427531639fc1bd38ce06ab74c5661bf6bdc10852b2d25a2cd4bf415c1f79e502 to bb27740851d2951f9c7ecadf16578a451fc551a22ada859d5bb4e80cd7224c35 | e0ba758d6f59197a445727792d368eb1b26c1174736e4b3306b0e1497b3ef20d |

Local public-only reversible HTML delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-26: Magic 1201 Ward / Boss Marker Cleanup (formal; batch 52)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic 1201 Ward / Boss Marker Cleanup | 2026-12-26 16:09 Beijing | Activate exact original 1201 512x384 12-frame atlas, remove only the six old overhead Boss markers while retaining six floor hints, preserve nickname, mobile R7b and audio | Windows native Edge joined regression 20/20; 368/368 assets, 1773 natural ward body draws covering all 12 frames, six synthetic Boss native Canvas floor hints retained and overhead marker geometry absent; no JS/external/missing/CSP errors. Server atomic static publish and backup; external HTTPS 12/12 incl new immutable PNG, single unchanged CSP, rank204/200/401, old Ink redirect/login, teacher and both current W03. Six other missing body originals not fabricated; physical handheld and six natural Boss fights not verified | bb27740851d2951f9c7ecadf16578a451fc551a22ada859d5bb4e80cd7224c35 to 3b1b21c33ff3ff86075c35355c03c0e60cddd8a750050caea45c3d52946f46fb; new immutable atlas 6ceab9d810d22082d49cb7685454ce37696f16d28be6691352c15476c5ea410e | 15df62a20cf73b4c88763f0ab6fbf5db2c0ec27bf06df0e63e6314244fca4a3a |

Local public-only reversible two-file delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-27: Magic Six Summon Bodies (formal; batch 53)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic Six Summon Bodies | 2026-12-27 11:30 Beijing | Actual six original 512x384 RGBA body atlases for 201, 1203, 1613 and ice/thunder/poison echoes and corresponding enemy Bosses; 72 frames; nine existing body routes preserved | Windows native Edge 180 controlled body draws covering 12 frames and two directions, 4179 active battle draws after controlled skill acquisition, 374/374 assets, touch/audio/rank 20/20, no JS/CSP/external/missing errors; formal static atomic publish and external HTTPS 18/18, preserved teacher/Ink/course/CSP/rank/service processes. Full natural achievement and physical handset not checked | 3b1b21c33ff3ff86075c35355c03c0e60cddd8a750050caea45c3d52946f46fb to 4581dc653d9f3eb6ac0ce32f16fc428c728c86989b50ecd5352ab9f88ea04e3f | 215ef181b67e50d9cb0f403ab7c7514817c67efb1268c334116337a36eae9125 |

Local public-only reversible six-asset delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-27: Magic Startup R1 (formal; batch 54)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic Startup R1 | 2026-12-27 11:35 Beijing | Remove duplicate definitions and defer audio decode until selection, preserves 374 resources and six newly published art assets | Actual Windows Edge slow ABBA four fresh contexts with 1Mbps and 40ms delay: page load 7.48075s to 7.2398s (~3.22 percent), gzip -29060 bytes, first menu decodes 2 to 0; all four sessions movement/R, pause/mute/audio/restore, zero JS/CSP/missing/external. Simulated network, not simultaneous classroom tests; audio preparation cost moved to career selection. Atomic static formal release, external HTTPS 18/18 and all preserved pins | 4581dc653d9f3eb6ac0ce32f16fc428c728c86989b50ecd5352ab9f88ea04e3f to d656bd135a7f103a6dbb869df5451cda6203a8ef696776065a96136c42e04632 | 468d1ad3ed114aca99eec2330464098e872c7c5728b3e0fe7f1b1af5b4b83065 |

Local public-only reversible HTML delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-27: Magic Robot Construction V2 (formal; batch 55)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic Robot Construction V2 | 2026-12-27 11:39 Beijing | Two original fictional mechanical floating summon sprites; differentiate frequent light vs slower heavy game skill effects, cap summons; preserves six new summons, old routes and Startup R1 | Native isolated Edge 13/13, legal touch reward after controlled fusion prerequisites, 11.4167s active battle; two atlases each1976 draws all4 frames, cap2, 376/376 resources, zero errors, external20/20; static only, backend unchanged. Natural full growth and physical handset pending | d656bd135a7f103a6dbb869df5451cda6203a8ef696776065a96136c42e04632 to 8048c2f961b9cd7daabfc5884f9667813e19546af2c56a44a52226a162e38d2f | cf23d4f7358ccca91c4145d9c81a67d6d268d23ae6638f7d459a6026f1bb769f |

Local public-only reversible two-asset delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-27: Magic Rank R8 / Waves (formal; batch 56)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic Rank R8 / Waves | 2026-12-27 11:43 Beijing | Survival seconds first, kills tie-break, preserves legacy wave records; ordinary later HP fixed, higher density and XP, pre-boss 150 minions, active cap88 and Boss once only after completion. Feedback excluded, endless default-off, no account/reward changes | Controlled actual Edge6/6, natural Edge7/7 (19.633s, 10 kills, finish once, refresh/second visitor same), independent file SQLite 9/9 migration preserving four old tables and additive new metrics. Actual server preflight, private SQLite backup, single student-app restart, DB identity/legacy aggregate preserved, 24/24 external, modern normal enabled/endless disabled, anonymous401, eight new art pins and other courses kept. Full natural late-game/endless and physical mobile not verified | 8048c2f961b9cd7daabfc5884f9667813e19546af2c56a44a52226a162e38d2f to baf61a62244a188fded6baba0a4b5548d23204653edf13361a4d500cabcb41b8 | 3b746217507f186a60b400d04a2d40b6992720448627628274422a581b94f7f3 |

Local public-only static reversible delta archived; normal GitHub push unavailable. Private backend source and database are excluded from the public delta.

## 2026-12-27: Magic R11 Specials / Fire Survival (formal; batch 57)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic R11 Specials / Fire Survival | 2026-12-27 11:56 Beijing | 13 earned R specializations across four classes, approved fire dragon dash 0.5s invulnerability/10s cooldown/no extra damage; six original atlases, six R-only flags; revival, feedback and endless remain off | Native Edge 13 route tests, mobile/audio/rank 21, controlled 6 summon atlas draws180, robot13, normal wave5, natural ranking7/7, natural fire route attained after24.53s without state injection; 382/382 resources and zero JS/CSP/missing/external. Formal static atomic only and public HTTPS30/30, backend/other pages unchanged. Physical phone and full natural all-route growth pending | baf61a62244a188fded6baba0a4b5548d23204653edf13361a4d500cabcb41b8 to c219ebec83b74a6917021b400374aff8197ef5f53698d536838581138bf10749 | c5b27f699bde5c9fc7edfaef5927441277db4575264256653962add957fa76bf |

Local public-only reversible delta archived; normal GitHub push unavailable. Private deployment material excluded.

## 2026-12-27: Magic Endless / Unified Five-column Rank (formal; batch 58)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic Endless / Unified Five-column Rank | 2026-12-27 12:05 Beijing | Enable endless; a unified casual board chooses highest survival time then kills per device across ordinary/endless. Display nickname, survival time, class, actual player level, kills; unknown historical level shown dash. Endless game continues beyond 120-minute rank cap and valid score is sealed; old board/protocol remains compatible | Native Edge15/15, 264/264 HTTP, 382/382 resources; two real short terminal runs and controlled XP pickup/level3 true HUD/DB; 900s controlled accelerated gameplay 2852 kills, 53998 updates, save mode retained; 239 controlled real HTTP checkpoints and actual cap crossing 7200s, no duplicate score after continued play/death. Not natural 2-hour game/physical phone. Isolated SQLite six old tables preserved; server private backup, new additive levels table, one student-service restart, external32/32 | c219ebec83b74a6917021b400374aff8197ef5f53698d536838581138bf10749 to 90a6b2a60851a1e4b651345c1403ecea8bc4581bf53574471a69528eccfafa45 | 656cf2c34389cc93e97ac0a35f3a4b47d54eca890019af6320d7fec06b75b9cf |

Local public-only reversible HTML delta archived; normal GitHub push unavailable. Private service code and database excluded.

## 2026-12-27: Magic historical rank continuity (formal; batch 59)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic historical rank | 2026-12-27 18:57 Beijing | Restore eligible exact historical finished times to unified board, same-device best, unknown historical kill/level dash, independent history entry | Actual 5 old eligible + 1 modern/1 overlap, unified 5; Windows Edge18/18, Linux10/10, public HTTPS32/32 (774d5be0582fe5762ff558bbefb5c2e63a8cccfd59cd428d3a9d93fc4739f827); original 7 tables and DB identity unchanged | 90a6b2a60851a1e4b651345c1403ecea8bc4581bf53574471a69528eccfafa45 to d2b903ff393363e0cc160710454467507c61f9bcbcad9330ab569d75dff45f6c | efa6e6c9e9971c1ceff1bed8f2412900efb8ff16fa93a68465e8f48a423d67bf |

Public reversible HTML patch only; protected backend/DB/publisher excluded. Normal GitHub proxy unavailable.

## 2026-12-27: Magic player feedback / Ink teacher inbox (formal; batch 60)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic feedback + teacher inbox | 2026-12-27 18:59 Beijing | Feedback entry on Magic homepage, opaque embedded bridge, teacher owner-only inbox, private new feedback DB. Preserve history rank and prior routes | Native actual Edge direct8/8 + lobby7/7, 382 assets, no JS/CSP/external issue, public read-only23/23 (a754de032c3c00435b034a552b718b30f37c0487795af29b83dab7b346f32f01); validation rejects invalid input and anonymous teacher; old rank backend/DB unchanged | d2b903ff393363e0cc160710454467507c61f9bcbcad9330ab569d75dff45f6c to d16df5b332a65b00cedf3b66c50c31c019034870d3eaebc1a13167cd4e060150 | 96ab935bd3bf7eb576ec004932c010ef37fa254c962877bff3b4d4363b9543bc |

Public-only Magic reversible HTML patch and 13 published static files + hash manifest archived. No protected backend, policy, credentials or DB; normal GitHub proxy unavailable.

## 2026-12-27: Magic ranking places (formal; batch 61)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| Magic ranking places | 2026-12-27 19:05 Beijing | Prominent actual rank column with gold/silver/bronze top 3, original five columns retained in order; history column aligned | Real Edge26/26 desktop and 3 mobile viewports,382 assets; public7/7 (cd3ae033aaffbafc0f1ca2f356bbc6611fd599066b6dece43a13cd6de6762d6f); 5 real combined places and old DB/processes unchanged. Static atomic release | d16df5b332a65b00cedf3b66c50c31c019034870d3eaebc1a13167cd4e060150 to d1c730addd0fe1b9ce34a8540d39fdd50932e93bef5c6576a60e2e2ebb7ca4db | 946b1a4cadcf9979c1ac2a85e4db43bc04211353022b26d7f0d05fad76469418 |

Public-only exact reversible HTML delta; normal GitHub still unavailable.

## 2026-12-27: 10-unit review, draw awards and classroom game gating (formal; batch 62)

| Version | Date | Change | Validation | Former to current SHA256 | Delta SHA256 |
|---|---|---|---|---|---|
| 10-unit review R2 | 2026-12-27 19:19 Beijing | 200 original bank questions, 10 real learning-sheet units per grade, each10; 100/100 and >=80% opens both games during Dec28 Beijing activity. Each completed unit earns one draw, idempotent max10, initial20 retained. Teacher global/individual denial, explicit review login return, campus direct gate and separate home guest. Existing courseware/R3 retained | 200 exact Q/A audit, actual Edge UI28/28, final login33 behavior+targeted20/20, authority teacher43/43, gate51/51, current economy29/29, isolated nginx9/9, public32/32 (dc244dd7defcb022ec031b74822b462a7787340242ae5ee8bef2f5254d41a380); protected DB identity retained, no real student test data | Magic d1c730addd0fe1b9ce34a8540d39fdd50932e93bef5c6576a60e2e2ebb7ca4db→61724cf5946ce3fb311ec60f50051f3cff65074dc94ccbf29a910f708402f121; Ink 0c0a6273b651697d10ee2bb4e20845031ffbe673b24d32295dd1f0a0d179328b→cb27bc70e7d113980752e699be3ba27c3d8cb0c9ac71988a2c448e59211e0364 | 6c65a8c9d2b46ba48976229964b92e780be8c82547a5212641e17e1b7904be31 |

Published 17 public static files and public manifest archived, including KB teaching content only (no answer keys); exact public Magic reversible delta. Private backend/selection/config/database excluded. Normal GitHub push unavailable. Classroom physical testing pending.

## 2026-12-27: Ink Magic ranking pavilion (formal; batch 63)

| Version | Date | Change | Validation | Former to current SHA256 | Public asset manifest SHA256 |
|---|---|---|---|---|---|
| Ink Magic ranking pavilion | 2026-12-27 19:29 Beijing | Sync real public mixed Magic board using read-only anonymous GET, actual rank+nickname/time/class/level/kills, top three gold/silver/bronze, teacher closure clears board, no visitor-to-student identity or economy rewards | Actual full classroom Edge51/51,107 requests94 assets, 7 anonymous GET zero credentials, 0 missing/JS/CSP/external; public19/19 (b3900159e3cd86a3c7a08768c1a98a7297862ec7bc1fed6900b81d2aaaf742c3); classroom source/policy and databases unchanged, 10 public static files only | cb27bc70e7d113980752e699be3ba27c3d8cb0c9ac71988a2c448e59211e0364 to 65706cda8cd5b5126279af656a3200a96e84c78c0cc9fc836ccd2479c97206c5 | c07c58c7dad554b5236e7c5a3c14f1aabc95f9a50bfad7338adc3fc14722b425 |

Published public static files, predecessor hash manifest and four original exact board-component anchors preserved; former public immutable files remain. No private DB/config/code. Normal GitHub push unavailable.

## 2026-12-27: Ink gallery and Kunlun chapter (formal; batch 64)

| Version | Date | Change | Validation | Former to current SHA256 | Public asset manifest SHA256 |
|---|---|---|---|---|---|
| Ink shop gallery / Kunlun PVE | 2026-12-27 19:37 Beijing | Read-only collection preview of 13 existing art pieces, academy uniform rename; no purchases. Original Kunlun chapter five playable encounters with independent progress, teacher experience under current owner authorization, no unsanctioned economy/academic rewards | Full classroom Edge64/64,172 HTTP,121 assets,0 errors/CSP/external; PVE5-stage actual18/18, actual joined API54/54, public52/52 (bf4dc31a5a7a01ed7b0ba6cfd8673c7b04b9cc1ad51c86fccf8e633577c9c198); existing classroom database identity and schema unchanged, separate PVE database; 45 file preflight/34 public post-check | 65706cda8cd5b5126279af656a3200a96e84c78c0cc9fc836ccd2479c97206c5 to 60bb0d1e6f2e9ddff25bd701696dbee9a393f589d96aa0c95e05e3489af13720 | f6001b778fc8f5c893c15f69e6c7e90e9caf3b3f42ae5c46b082f1e8625259aa |

Public static files and content hash manifest preserved. Previous immutable graph retained; private backend/config, database and student data excluded. Normal GitHub push unavailable. Actual physical school/phone test pending.

## 2026-12-27: Ink PVE Zhange chapter two (formal; batch 65)

| Version | Date | Change | Validation | Public asset manifest SHA256 |
|---|---|---|---|---|
| Ink Zhange chapter two | 2026-12-27 19:51 Beijing | Original approved 5 additional encounters after Kunlun first5; independent chapter2 room/receipt DB, old first chapter and review identities preserved, two approved map art files, exact same-origin shield pattern (no data: CSP), no awards or purchases | SQLite16/16, actual Edge full ten-stage27/27 strict CSP, combined actual classroom66/66, 9-file and 54 pin preflight, public23/23 (b7e6feb892b96c3fda2637687b7f6a54b174eeddd392fed327f0b7e25caadd0d); lobby root60bb0d1e unchanged | ccebea79e48870f2d825fa0d5963f565cc7d0843475a5ae9992899bfc855626b |

Four public static files and predecessor hash manifest archived; private backend, database and secrets excluded. Normal GitHub push unavailable.

## 2026-12-27: Teacher-owned independent grade test accounts (formal; batch 66)

| Version | Date | Change | Validation | Publisher SHA256 |
|---|---|---|---|---|
| G6/G7 independent teacher test profiles | 2026-12-27 22:43 Beijing | Two explicitly approved student-role test identities bound separately to grades 6 and 7; no teacher credential, role, or existing student data modification. Independent personal activation and progress. | Exact production authentication isolated HTTP 15/15, signed exact +2 review, original 256 preserved by row hashes, service active, public login and capability 200, anonymous teacher 403, two status-only checks 0/5; no real activation consumed, receipt b95f0ac5c8a059317c72210eb9897bae443ca78623501dee162b782869dd13a1. | e37d1a41d5b66070178413bc6b1b7da56b82fe09f07878f26235e18cecaa9b4c |

Private roster/config/credential values and publisher excluded from public GitHub; no new public static files. Normal GitHub connection still unavailable.

## 2026-12-27: Preserve student session when leaving Ink plaza (formal; batch 67)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Ink course gate session | 2026-12-27 22:53 Beijing | Student mountain-gate navigation maintains existing session and progress; explicit logout remains separate. | Actual native Edge42/42 full roundtrip and refresh, 65 protected pins, public10/10 receipt1e62d9f14d2f8d1b061b1f23f9a9e5a231d02eb22f7ca270cfa2b1cacfadcf22, root60bb→d46b220c8dc0e944ed284b6a99d6f2e38a81d525a11e8270925c95e48462a019 | 655b416290c01d250aef4fbcf569413e9268280237ddfba744c771b90a4c1efc |

Public-only ZIP SHA93ce9947fe7205975d0aaea06b82da8951a0a80d32bc6cf778a4cbbc2bf4b918; old immutable graph retained, no changes to classroom data.

## 2026-12-27: Continuous exam review availability (formal; batch 68)

| Version | Date | Change | Validation |
|---|---|---|---|
| Continuous review availability | 2026-12-27 22:57 Beijing | Logged-in students can review at home now and while teacher enabled; original Dec28 classroom game eligibility window unchanged, original plan hash and awards retained. | Actual Edge76/76 and prior records8/8; protected formal precheck, service active, actual early review true and original classroom gate false. Formal live receipt f3c9884510ec882a52dcb420fccf429b974d0a979074d2daa6f748e2ac1f9ebe. |

Only private policy/backend changes; no publicly distributable source, bank, config, or student data.

## 2026-12-27: Course session topbar, teacher review control and random practice corrections (formal; batch 69)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Course platform session combined R1 | 2026-12-27 22:58 Beijing | Four course entry pages show verified profile/avatar badge/explicit logout; distinct fixed 100-question review and free random 10/batch; teacher review widget near game switches; original random practice automatic cookie-only sync and correct green/wrong red with explanations. | Native Edge topbar11/11, teacher control49/49, original corrections9/9; 13-file preflight and formal 12 static files + exact CSP, actual public15/15 (A67F3E36725FDF1EA315CECA5B196F3C60AAAFD6336F622064558F92A8B26C64), DB identities/process retained. | ce62b14605dd7bc3796e14db859827de8cb8815e8994a39bc29c301d8d0dac7d |

Public-only ZIP SHA24c0811eccc83ea84b9faadde96c61271b104cbb97d00d8fd9bbd64e26fc1a1c; private Nginx configuration excluded, old immutable assets preserved. Normal GitHub push still unavailable.


## 2026-12-27: Ink right portal interaction (formal; batch 70)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Right ink-style Magic portal | 2026-12-27 23:03 Beijing | Far-right portal X95%, existing authentic ink architectural artwork reused; rightward contact prompts once, cancel debounce and leaving/reentering, retained original mountain return and permission guards. | Native Edge46/46 full synthetic course-to-portal and return, 41 assets/131 requests with no errors/external; formal external11/11 receipt9c3c75c49d831c197733ec23de9c751afab5d0e6b8bd740f56e2a5f1a81c5fcb; root781e94c55185d0af906657a1ed6fbf92217cecfebd19cb835287e23d1410dd80. | 77ef6b7ee46cba1d9850691380dab6026a778e44fecbf110d01a587e6ebb2330 |

Public-only ZIP SHA6f7dcfd034a83d353ef147e73fd7d6f9cdb4e1d83813f38caa8da4b951c75d9d; old immutable graph retained, former data and access control not changed.


## 2026-12-27: Ink universal external return rail and ESC (formal; batch 71)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Ink return rail / ESC R1 | 2026-12-27 23:10 Beijing | Visible top-left external highlighted return for subpages; compact mobile placement, preservation of existing navigation handlers; ESC active PVE/PVP confirmation. Retains latest right portal. | Actual combined Edge14/14 (receipt ffdd3217e8d0ff5817b295fb8e7ad2676ddac73142c921b9751fcbf239ebbab0), actual dual Edge active battle same turn snapshots unchanged on dismissed ESC/click (43835b8c8698ccaf025162adab388ba9ae383700a7a43beaa5a179f0c555a966); formal public5/5 (ae3d2f6923efb4935b3f7a951ac5789e31baa268fe63e4fe56a6ee134ce5d0b2), PVE no-cache retained; new root a21c3a592f39ea23a4a3114269232a6675b9f9357bcb799fcca34efbc93514b8. | 338c5ebdd6306d1205282fbd496ac41eeeaba0a50b299211bb423986f0134dcb |

Public ZIP SHAee37c8fe3c23569472d6935c5b935d1123db95d5a76ded0d99e04a15e2e995db; immutable assets retained, existing PVE story URLs no-cache, original backend and data untouched.


## 2026-12-27: Shop art selection and zoom (formal; batch 72)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Shop art zoom R1 | 2026-12-27 23:19 Beijing | All 13 original shop artwork, single select, double click enlarged native art, accessible mobile preview and ESC returning to shop. No charge or purchasing activation. | Native Windows Edge12/12, no mutation requests, balance unchanged, zero JS/missing/external; formal public3/3 receipt cb491b92647207b8dca6c9f2b20ad5d87fffe21d2e4e2c028049d347800fbaf9, root64d563eddf70afb3ef273cce9474173e5107c62cc2cad35a1cead1aa7168c339. | cc49ad79f57a30d5760e3a9db82adf013668ecbad4859e4bdc69939d40102b08 |

Public-only ZIP SHA1bb6239e3bbc22bc7147ff53bbabe1e21734e6e13d3c32f6d7ec786167ac3175; previous graph and return rail retained.

## 2026-12-27: Review unit spirit-stone reward and ticket exchange (formal; batch 73)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Review stones / ticket exchange R1 | 2026-12-27 23:37 Beijing | First completed ten-question review unit earns 5 spirit stones, up to 50 for ten units; old issued vouchers unchanged; grade-specific ticket exchange permits 9+1 and ten draws. | Isolated Windows Edge88/88, including post-commit HTTP503 recovery; production SHA4/4, anonymous same-origin401, invalid bearer403; receipt ef0b61ca5e21aed21c8e79619899b41b87eb5c41124b6b24ba1e498282017bf9; root cd57c53cdb454bfa4e854237fbf6b1996d64d8a1f488bb7b97223dac14c26a81. | 26ae5a9f12b3f3d23420c00cf271986ff32b9120157c51780fb975c3a22386ca |

Public-only ZIP SHA3e2295416cc79cea94052017d05a86cf5e68a10b869d9324773b576556481c6e; existing plan, teacher controls, historic vouchers and roster unchanged.

## 2026-12-27: Whole-look purchase and equipped rendering (formal; batch 74)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Whole-look transition V1 | 2026-12-27 23:45 Beijing | Four genuine complete school/hanfu outfits, grade6 28/grade7 17 spirit stones; gender-appropriate actual wear, atomic purchase, future component entitlements protected, nine incomplete cosmetics preview only. | Actual Edge authority29/29, teacher close/reopen preserving wardrobe and currency; prior dual PVP visual18/18; production new public11/11 and original art16/16, unauthenticated GET/buy/PUT401, wrong method405; receipt 54e2f233eb7439b40f1728425f6f075b45c415967a77b4c29a79ff09a3877427; root a185bde0e0c2813f1f922793f53d0d295cd6eea2e46551fb3b38193265271029. | 958a2f23c3ef25bf5988fb55a0f4a2bcacefbb3b4b1173ff26bb9da0f6e00fd5 |

Public-only ZIP SHA51445953a7ddddad3c8f3476dcf4a73f0cbd13fee4dc115536d0117f78c61e10. Existing teacher modules, review reward and original art remain pinned, no real student transaction during verification.

## 2026-12-27: Magic summon art scale (formal; batch 75)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Magic summon art scale R1 | 2026-12-27 23:52 Beijing | 1.5x visual scale for existing 19 summon/robot artwork routes, preserved attack ranges, damage, collision and gameplay anchors; adjusted culling/health indicator. | Native Edge desktop and emulated touch 53 assertions including duplicate clean-browser check, controlled skill then 2.5s live continuous battle; actual 65 script checks, 398 asset references unchanged, formal external10/10; receipt 60ae71efc66783a7572191ff15de5a4e7548afce639c7949997896cb7e2b7f79; root 6a10b092358993db1e3067c33ef8a117f53f18957cd30d6066be35ead9ba65c5. | 2361252412d26c163681efc7222fd6f4406ba1f83caafab46029b279fedd6ff2 |

Public-only ZIP SHA6f49d83fd014cfa73ab93e36b6c871637539e7521ae99a295f9262830b432bab; same DB identities/service PIDs, leaderboard counts unchanged. Physical phone and crowded natural battle still pending.

## 2026-12-27: Magic robot ground building anchors (formal; batch 76)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Magic ground placement R1 | 2026-12-27 23:56 Beijing | 1404 station and 1633 heavy construct hold stable world positions; re-deploy at distance >320 after at least 1.25s, nearby nonoverlapping anchors. 1406 floating construct and 1405/1634 drones retain movement. | Real native Edge12/12 controlled placement; four corner layouts, ≥142px pair clearance, actual 1.5x original body rendering, no old fallback; cadence, damage, TTL, count unchanged. 65 scripts, 398 resource references retained, external10/10; receipt 8366842717ca178be456144ab536c293b4b88e5cab404b552d75c6298db4e3d0; root 28aa22e41b529f07bf60a24bc13be927d92328d861721cc8c08613e9f1cd3efd. | de7a13e3ce9d4fd43baed825213477d2b64b9cc2f0e480ad4a01a923e77f549d |

Public-only ZIP SHA72de90eb01b4f436d94cb8cf4af629d9d0a703a37711290def2dddedd9c8de29; same DB identities/service PIDs and ranked counts. Physical device/natural full run not claimed.

## 2026-12-28: Magic late sustain and endless passive growth (formal; batch 77)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Magic V41 sustain R1 | 2026-12-28 00:05 Beijing | Four careers start with zero regeneration and lifesteal; true enemy-HP leech talent at level 8+, raw ranks 8/16/24%, soft cap10% then half, hard cap25%, heal at most4% max HP/rolling second, no shield or overkill/boss damage healing. Endless max-active pool boosts damage/evasion/leech; dodge cap40%. | Actual controlled Native Edge42/42 four careers and shields, stress/save10/10, robot placement12/12; source ON differs only enabled switch from verified OFF, 37 exact edits reverse, 66 scripts, 398 authored references; public10/10. Receipt df3c1d85faa951b9d583b39805acee704829e7c2aba246511652ce6d2a9627be; root ea44949763cf222a1985c01772d3cb14c977074cb48a4b9b4cde47a8c74f0fa7. | 60353b945d1e53c25d59367ae5a32cc3326c795de1207b62fbc92867bcbe76ed |

Public-only ZIP SHAc1e4128960f62fd1a7e9732987f06b0763335a233dadb343077932ecb47ec28b; original DBs, leaderboard counts and permissions unchanged. Long natural gameplay/mobile physical balance pending.

## 2026-12-28: Ink teacher authority, login continuity, direct reset and moderation (formal; batch 78)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Ink teacher authority and moderation R1 | 2026-12-28 09:21 Beijing | Teacher manual control takes priority over temporary review rules; fixed review independently resumed with automatic gate off. Valid sessions retain identity on game denial. Teacher unlock and direct temporary password; password verifier only, no reusable cleartext. Server-side nickname/chat moderation, teacher-managed lexicon and public message review; forced rename without password or asset loss. | Combined isolated Edge/HTTPS 180 checks (overlap); live exact-source preflight 28 targets, public16/16 and anonymous4/4; student service restarted once. Formal public root 8a73094a3de76e2e0eef5f5f829128a843215fea2e18a1437feab3fc0a9dce64. | 16c30fe76a65e4cb2279a315f2526d23e892ca86fa9990b882f6d531a39acd97 |

Public-only successor ZIP SHA 728d111e3ce6998291d56699257848fc001360bde00fa6b912f3f906855494f6; private backend, configuration, databases, moderation reports and credentials excluded. Current classroom manual mode preserved; no claim of post-release physical full-class interaction.

## 2026-12-28: School moderation vocabulary reviewed hot update (formal policy; batch 79)

| Version | Date | Change | Validation |
|---|---|---|---|
| School lexicon R1-R3 | 2026-12-28 09:48–09:53 Beijing | Existing six rules retained; 573 curated bilingual additions, 52 teacher-specified name variants, and 309 reviewed short-video slang variants added. Total 940 enabled; policy revision 3. | Exact real matcher checks: 53 benign and 36 prohibited cases after all 940 rules combined. No service restart. Teacher edits retained. |

Sources: [LDNOOBW contributors / Shutterstock, CC BY 4.0](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) commit 5faf2ba42d7b1c0977169ec3611df25a3c08eb13 (selected and adapted); [Xinhua](https://www.xinhuanet.com/politics/20251104/014e7ab57cde4765be377d99029fa388/c.html), [People's Daily education](https://edu.people.com.cn/n1/2026/0917/c367001-40800618.html), [platform announcement](https://xapp.southcn.com/node_27c664f088/c3d222285d.shtml). Actual private moderation vocabulary and reports intentionally excluded from public archive. No claim of exhaustive slang coverage.

## 2026-12-28: Teacher dashboard five-section UI (formal; batch 80)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Teacher dashboard UI R1 | 2026-12-28 09:55 Beijing | Classroom controls, student accounts, learning data, boards/games, moderation/feedback separated; responsive navigation, active states; dynamic vocabulary searchable and paginated 12/page. All existing capabilities retained. | Actual native Edge103/103 across 1440 and 390px and 1000+ synthetic lexicon rules; live public3/3, anonymous2/2, exact CSP; no backend or student-service restart. Teacher root 75c6eaa563e23dcb8d04f94002127fcf1c0a6909c5d5c2e46502110c3bb31352. | b83afe8498c04450281224810aae99c662c2bd74fad3fc376b28da762b78d8aa |

Public-only ZIP SHA 55ff8c92288d896f5cd785adc12ebe7f2075d936cf1c5c0f434800f05c7c6484; no private records or backend included. Physical phone and post-release real teacher interaction not yet verified.

## 2026-12-28: Teacher arena authorization roster synchronization (formal policy; batch 81)

| Version | Date | Change | Validation |
|---|---|---|---|
| Teacher arena authority R2 | 2026-12-28 10:49 Beijing | Resynchronized the existing teacher arena writer approval with the current approved roster after roster maintenance. Existing approval expiry, scope, and actual student arena open/closed state retained. | Exact released policy projection accepted, teacher room capability true, 180-minute maximum; anonymous API 403. Student service PID unchanged, no restart or student records changed. Authenticated teacher refresh still to be confirmed. |

Regression rule: after every approved roster change, explicitly check the dependent teacher arena writer approval against the current signed release scope, profile binding, roster digest and route digest. Rebind only when the scope and all other checks match and current authorized owner policy remains valid; never extend an expired approval or silently reopen the student window. Validate the teacher controls and anonymous rejection before recording completion. Private policy values, roster, and backup excluded.


## 2026-12-28: Ink shop purchase, wardrobe and plaza contact shadows (formal; batch 82)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Ink shop and shadows R1 | 2026-12-28 11:07 Beijing | Gem icon and highlighted price, direct buy with confirmation, color-coded owned/equip state, rarity filter and sort, actual compatible avatar trial; profile owned wardrobe and dress/restore. Ground contact shadows under eight plaza locations and all characters, independent world layer. Existing prices, ownership authority and game rules preserved. | Actual Windows Edge 122/122 grouped regression (47 shop,26 shadows,20 PvP,29 teacher/login), public11/11 and anonymous403. Synthetic 26 rendered actors +8 structures median 4.2ms with/without shadows, not real network concurrency. No backend or service restart. | f8f8be02a6d474761c10bf4ec637ad5be2f2bda788b5751d452b9a88fcb0ffe4 |

Public-only ZIP SHA b89cc89931bb017ba16504b3908e86fca229bab0e1c48a97627d2c20e7ff623a; root 89d9ec26d5e4abeccc8ac9758824ba62b968bdb6c01636d944b13d79db69bebd. Old assets kept for already-open tabs, no student data or private server configuration included. Physical mobile and classroom peak testing pending.


## 2026-12-28: Workspace portal and unified Mojing / Yunjing canonical paths (formal; batch 83)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Workspace migration R1 | 2026-12-28 11:39 Beijing | Main website is the Sherry Workspace project portal; the learning platform is 墨境, its pet game is 云境 (云境广场), its survival game is 魔境. One learning login, canonical learning/game/teacher routes; original URLs and auth/data interfaces remain compatible. | Brand Edge106+128, migration portal Edge107 and isolated Linux Nginx208, game canonical Edge26 (including separate scoped teacher tickets and real logout), additional four trailing slash Nginx routes verified, full formal Nginx syntax, 101 server HTTP +16 external checks; no student service restart. Real teacher/student physical login and classroom use pending. | db9a9cbc02a7f186cb947ae0d759cdd26839224ca63d41fa3b53d4a9c9101ff8 |

Public-only ZIP SHA f491b3ed0089b8ba919e9e9dfd62fd8e99a916b412a3c8a5b71cb50cd2c32307, 56 public files, no private server configuration, account data or database. New URLs: `/mojing/login`, `/mojing/`, `/mojing/yunjing/`, `/mojing/arcade/`, `/mojing/teacher/`. Old bookmarks continue working.


## 2026-12-28: Mojing character-centered learning homepage and achievement tree (formal; batch 84)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Mojing character/achievement R1 | 2026-12-28 12:00 Beijing | Learning homepage reflects actual selected avatar, equipped skin, owned-pet companion selection and fixed review progress. G6 30 and G7 31 learning evidence badges, unique persistent receipts, original 5-stone unit rewards preserved; extra currency or exclusive pets not enabled. Teacher controls remain authoritative. | Actual synthetic Edge/HTTPS 82 grouped checks, dedicated activation policy tested, 16 server and 15 actual external checks. Dedicated badge-only database provisioned; student service restarted once by explicit teacher approval. No existing student records, balances or other databases replaced. Real classroom/device testing pending. | b78c425f1bbb4cfd08961c1501b044325062b8daeaeaa0415fa20aa9ff8292df |

Public-only ZIP SHA d1ec06f69f2aab1fe94fb09f478d372f54f09e63b9dd0ba02b2253581e96f679; 6 static files, no student/teacher data, backend, internal configuration or badge database. Canonical `/mojing/` and `/mojing/achievements.html`.

## 2026-12-28: G6/G7 ten-unit catalog and online worksheet preview (formal; batch 85)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Mojing ten-unit worksheet preview R1 | 2026-12-28 12:14 Beijing | Both grades use worksheet-based W01-W10 ordering across courseware, worksheets and achievement presentation; combined units split, older titles removed from current view, legacy routes and existing records retained. Online preview first, original Word download retained. Shared split-course achievement receipts are not duplicated. | Native Edge 62/62 catalog, original preview 802/802, mapped preview 300/300, isolated Nginx 61/61; formal server 234/234 and external 37/37; all 29 original DOCX exact; student service PID unchanged. G7 W01/W02 existing activities only partly cover worksheet operations. | 99dbe0af0ac20f749479afbe9a9c12e1380b0d88069dfbc5a7e28921cfb341cd |

Public UI-only ZIP SHA a4e0b911969ee591414073fac590848104712d4d62ae55cd0c5d72a15943ecb0; 62 static code/UI files archived, 164 worksheet PDF/image media hashes recorded without publishing document contents. Original Word files, private server config, student data and backend excluded.

## 2026-12-28: mojing-achievement-talent-orb-r2 (formal; batch 86)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| mojing-achievement-talent-orb-r2 | 2026-12-28 12:39 Beijing | Compact achievement talent tree with three branches and circular/polygon/diamond nodes. Hover/touch real current conditions, progress and reward status. Prior badge-only policy and fixed review rewards unchanged in this release; additional 5-stone reward requested afterward, not yet active. | Native Edge81/81, 9 server and 9 external, student service PID unchanged. Previous visual retained; no new reward or database changes. | 92c60127d95669661819503563500873c5d8f1ab7d17834ac105296a8c69be8c |

Public-only ZIP SHA 50856799faa2da436ec63fe0eb38fc73bb47d5762d01bb71295992b09cd0f65b; 3 static code/UI files. No private configuration, database, student records, or document media.

## 2026-12-28: yunjing-click-shop-portal-r1 (formal; batch 87)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-click-shop-portal-r1 | 2026-12-28 12:42 Beijing | Ground click/touch movement with keyboard takeover and existing obstacles, chat and entry. Shop defaults rarity ascending, numbers before crystal currency icon, prices/economy unchanged. Portal uses existing approved 45-degree gate mirrored, purple animated interior mask and reduced-motion support; other buildings unchanged. | Actual merged Edge 23 movement/70 store/43 portal checks, 9861 route source pressure checks (1415 detours, no penetration); server20/20 and external20/20, no restart. Physical mobile and full classroom unverified. Gait art separate pending. | 30fadca028f10ddf02d2742cbeff4ceca1b0ee36a37197f1c6fae6b569f8e41a |

Public-only ZIP SHA db448def1a1e4ce2099ca3e5ab733c1fc97166e4317fbcc0eadaa147ec664f81; 13 static code/UI files. No private configuration, database, student records, or document media.

## 2026-12-28: mojing-worksheet-answer-version-r1 (formal; batch 88)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| mojing-worksheet-answer-version-r1 | 2026-12-28 12:44 Beijing | G6/G7 W01-W10 online page segments, full PDF, and Word downloads all point to the verified existing answer versions, 20 units /11 original answer documents. Historical and blank originals retained. | Actual Edge407/407, 117 read-only preflight, 91 source assets verified before and after, server117/117, external37/37. No backend or Nginx changes, no restart. Original learning-sheet documents and rendered document contents excluded from archive. | 6f5781a4600eaad7527e147b7e61dfab50b8f07db372b0d33e001f608c1e2c53 |

Public-only ZIP SHA 38e532125587d83ce02cdc74fc742729b80a892c19e90f1da3e501ac856e92ea; 21 static code/UI files. No private configuration, database, student records, or document media.

## 2026-12-28: Yunjing default student opposite side gait R1 (formal; batch 89)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-default-opposite-gait-r1 | 2026-12-28 12:52 Beijing | Two new authored student atlas third frames for opposite-arm/leg contact; previous frames unchanged. Default male/female right and mirrored left only, no claimed update to other outfits/up/down/teacher. | Native Windows Edge30/30, all ten outfit 40 directions and 120 rendered cells (not new art), shop70/70 and portal43/43; 43 old public asset pins, server and external21/21, no restart. | 195ea600a836c34cf488b28e2dfe28340f8d2bb72a152ab6bd7d020a705a20aa |

Public-only ZIP SHA 937f1f2d22d77faf08c16cbe484aabbaec48d4f2165f1b45e7fa4676604d9c6d; 13 public static files including the two generic student WebP assets. No teacher private art, account data or server config.

## 2026-12-28: Achievement 5-stone reward and cosmetic badge wear (formal; batch 90)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| mojing-achievement-stones-badge-wear-r3 | 2026-12-28 13:02 Beijing | Each independently earned learning achievement grants 5 stones once; historical earned badges backfill on sync; shared aliases not duplicated. Game balance and unique reward receipt commit in one transaction. Existing review and 20-draw policies unchanged. Badge wear, change, remove on learning homepage only, cosmetic no battle stats. Display actual earned/pending status, no long receipt ID in UI. | Real synthetic HTTPS65, hard process crash17, policy15, UI Native Edge45; two pilot modes 70/70 each. Online backup, one explicitly approved restart while payments off, strict protection/health, then policy activation with unchanged PID. External15/15; no actual student credentials used. | d58a11c42b63a673b143e08b0862d89a99b267e04cc1cf9fc13f4d50c0dc1c13 |

Public-only ZIP SHA e6913a656f3debc04982a452ca7c4d3e701c70e1d1ad90d597543798ba37e1b0; 5 static UI files. No private server, policy, database or student data. Existing reward receipts retained on emergency disable; never restore older whole database over newly paid balances.

## 2026-12-28: Unified nickname rule and one-time student confirmation (formal; batch 91)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| mojing-nickname-visible-12-r1 | 2026-12-28 13:13 Beijing | Nicknames support 1-12 visible graphemes including Chinese, Latin letters, numbers, punctuation and visible emoji; whitespace/invisible abuse and existing moderation rejected. On next explicit student sign-in allow one persistent free keep/rename confirmation; valid old nickname preserved exactly, invalid or flagged must rename, old live sessions not interrupted, teacher enforcement retained. Magic visitor new-name validation same, existing rank and device identity unaffected. | Actual isolated Edge/HTTPS51/51 plus achievement/learning/ledger regression45/45, server25/25 and external25/25. One approved student service restart; current achievement policy unchanged; no real student credentials used. | df50a7d37fac411c67125b99aa376750dbc897605c1e70de5b769523c14c6c02 |

Public-only ZIP SHA f73c4a511a7175f54d40a0bb87d99f704d47c8df6a16c5fe66b10392c6a4e099; 15 public UI files. Private moderation vocabulary, identity databases, new server tables, private backend and authority configuration not archived.

## 2026-12-28: Student wardrobe opposite side gait R2 (formal; batch 92)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-wardrobe-opposite-gait-r2 | 2026-12-28 13:23 Beijing | Eight new generic student side atlases, original remaining three frames unchanged. Four currently available school/hanfu SKUs tested with real authorized purchase/equip; graduate/season only renderer-compatible art prepositioned, not available for purchase. Default male/female side R1 retained; vertical and teacher private art unchanged. | Native Edge56/56 incl purchase, wear, peer view, keyboard/touch, building; nickname51/51; ten costume sets 40 directions/120 rendered frames. Formal33/33 and external33/33, 48 old file pins, service unchanged. | 6ddc9620ef6cda2ab1af05e10b13936214cb50cfd982461feff5a4fd8bf32269 |

Public-only ZIP SHA 788655b84684a200735562601970bba9e83141aea79048f50d19e4b0d37d2a82; 19 public files, 8 original generic student WebP assets. No teacher private art, private policy, database, student identity.

## 2026-12-28: Teacher side gait public geometry compatibility (formal; batch 93)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-teacher-gait-geometry-r1 | 2026-12-28 13:31 Beijing | Teacher side stride updated through existing authorized private artwork endpoint. Public frame geometry adjusted without moving the world foot anchor; teacher image, binding and service config remain private. Student wardrobe, nickname and movement unaffected. | Isolated native Edge17/17, Linux authorization12/12, nickname regression51/51; formal public18/18 and external18/18, anonymous private image endpoint still hidden/no-cache. Independent teacher service restarted once; student process unchanged. Physical owner login/visual check pending. | 9d41ee703f6d51a062327dc16c60547917e9bd92fa444e46cd0613d8c235b050 |

Public-only ZIP SHA 5ceaaca95d6a29026a73ce7b8629972e611ba23b3719ec8537edce10f7ba3c91; 10 public renderer/entry files. No private teacher artwork, private configuration, private asset hash, credentials or student records included.


## 2026-12-28: yunjing-wardrobe-rear-gait-r3 (formal; batch 94)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-wardrobe-rear-gait-r3 | 2026-12-28 13:54 Beijing | Eight generic student outfit rear walk atlases; original first two frames retained and alternating support corrected. Four available outfits tested with actual synthetic purchase and wear. Graduate/season only renderer compatibility, not new sales. Default rear original retained. | Native Edge64/64 dual windows, 10 outfits 40 directions 120 independent frames, 83 resources; server27/27 and external27/27; student service unchanged. | c1dbe7c7601ce02ee4c047a97ce44257107b1de221762a0f54da3f7802ae8002 |

Public-only ZIP SHA 973af2d21db43e1f31b1c9d2cc6caf0ac4d8adf01e59f4f6ab03e7b701bb3c13; 19 public files. No private teacher artwork, bindings, private asset hash, server code, credentials, or student records included.


## 2026-12-28: yunjing-teacher-rear-geometry-r3 (formal; batch 95)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-teacher-rear-geometry-r3 | 2026-12-28 13:57 Beijing | Teacher rear gait corrected with two additional rear poses; public geometry compatible with existing restricted teacher artwork endpoint, world foot anchor unchanged; no other role or product changed. | Native Edge17/17 and isolated Linux authorization12/12; server27/27 and external27/27. Independent teacher service restarted; student service unchanged. Physical teacher login remains to be tested. | 19e9e7a2790b3c9ffb261dabb7d929a8f85d3153190c015af04c871e097c0941 |

Public-only ZIP SHA c30aa5cf83362209f3e5c025fe9e24c02fc81627fabf09a24e859818eff33982; 10 public files. No private teacher artwork, bindings, private asset hash, server code, credentials, or student records included.


## 2026-12-28: Fixed review next-unit action (formal; batch 96)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| mojing-review-next-unit-r1 | 2026-12-28 14:00 Beijing | Fixed review receipt now has a right-side start-next-unit action, retains retry, preserves scores/rewards and protects final unit, paused and qualified states. Extra fill-in/short-answer practice shown disabled, no access enabled. | Actual Edge30/30, server9/9, external9/9; no service restart, no backend or quiz data change. | 1c14a75a654740eb285fc4b0a6f315a15887bcfc90e2002610419dbc562dd63b |

Public-only ZIP SHA dc2f5836aaf64200bde72da88ed3c0f8ae083ea4b7b63947f45ba5a39938e7a8; 2 public UI files. No answer bank or student data.


## 2026-12-28: Student wardrobe front gait R4 (formal; batch 97)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-wardrobe-front-gait-r4 | 2026-12-28 14:11 Beijing | Two existing generic student outfits front walk fixed: hanfu_f real alternating support four phases; graduate_f preserves first two frames and reconstructs opposite phases. Graduate renderer-compatible only, not a newly opened SKU. Other orientations, costumes, teacher private art and game rules retained. | Actual Edge64/64 dual window, ten outfits forty directions 120 frames, 83 resources with no errors; formal server30/30 and external30/30; no service restart. | bbc5c6551da6b24e5bbfff438587464135e387f8d7484a2fe96a03c4ab16b72f |

Public-only ZIP SHA fe3fdccc3ba0d7ad0a42ff5a8b8c28a318ba92834cb8eb7941f1bbfb6971b0f1; 13 public files, 2 generic student WebP assets. No teacher private artwork, private configuration, answer data, or credentials.


## 2026-12-28: Teacher initial-password recovery and batch operations (formal; batch 98)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| teacher-initial-reset-batch-v2 | 2026-12-28 14:44 Beijing | Teacher-approved reset to school initial password, clear lock and forced new password, authorized campus browser-bound temporary flow. Teacher bulk approve, reset and clear lock; explicit selection and confirmation; idempotency per selected account. Student UI polls lock status and explains reapplication. Existing roles, identity, nickname, learning and economy remain. | Actual Edge/HTTPS57/57 isolated; official server16/16 and public16/16; private verifier checked internally, one student service restart; early startup transient 502 recovered, three root pages completed separately. No real student password reset. | cdee6ee9ed56a00fe548b1f73fd4db6eeccae7d55326cc24b02c570b485f8c37 |

Public-only ZIP SHA d1ae2f9ecd238b5caa27a2789dd068697c901256eb3dbbd287b5b15408ca88a4; six public UI files. No password, verifier, private backend, Nginx config, credentials, real accounts or data included.


## 2026-12-28: Magic three cloud save slots (formal; batch 99)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| arcade-cloud-save-v1 | 2026-12-28 15:20 Beijing | Authenticated cloud save three slots shared by normal and endless mode; restore across devices, optimistic revision, explicit overwrite, reconnect retry and no score award from saves. Existing guest play preserved; old local saves not overwritten, no automatic import. | Native Edge35/35 including complex real combat snapshot, cross-device and SQLite reopen; official ACTIVE_OK, both public entry hashes checked by server, anonymous slots denied and wrong method405; one successful restart. Initial Nginx syntax failed pre-exposure, rolled back without restart; corrected dedicated upload header. Separate Windows external parallel probe timed out; formal endpoint confirmed. | 3454294bb5e02945aaa04db487f23b04a515a2f6613c9f382a8eb326db3bd10a |

Public-only ZIP SHA 52b9165bdd2fd360eed27951ffd8dfa026d594c7814baf8223eaf95cc3b7e194; one public UI file. No private server auth, cloud saves, student data, or configuration.


## 2026-12-28: classroom-1532-integrated-r3 (formal; batch 100)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| classroom-1532-integrated-r3 | 2026-12-28 15:32 Beijing | Student portal now opens canonical Magic as a top-level same-origin page; login identity and teacher access checks preserved, refresh keeps Magic and cloud slots. New password minimum 8 for students only, teacher pending reset-request delete and batch operations, nickname modal and R specialization fixed viewport-centered. Per-account per-unit random question selection persists with original started units, history and reward policy retained. | Actual Edge portal18/18 (two accounts save, F5, restore, closed access), teacher/password86/86, nickname43/43, cloud save35/35 plus modal5/5, R specialization9/9, review real-bank/SQLite365 and Edge27/27; official31/31 root/protection probes after one restart; independent public combined37/37 and transient reload404 resolved. Three protected databases backed up; no actual student reset or save test. | 76ee794c56773bca3f32fa8a34bccaa7d48bcab0960669ae273e0a40cbb3f1e7 |

Public-only ZIP SHA 476bcdab54548d07112455e7a53a4c6e3fafcd4bd20bd0e2b31f2dc443d96453; 17 public UI files. No private question bank, random pool, private storage/authority, passwords, verifiers, private art, or student data.


## 2026-12-28: mojing-review-workbench-r1 (formal; batch 101)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| mojing-review-workbench-r1 | 2026-12-28 15:32 Beijing | Fixed review compact unit selection, central quiz with left/right knowledge columns, mobile folded knowledge; explicit retry and local cooldown, next unit, additional subjective practice still disabled. All 20 unit knowledge sources retained. | Actual Edge56/56, official10/10, no additional restart. Existing answer/identity/reward state preserved. | b7fb77e56c9abcacf57b6626b107c021b68f8a4ba0a6cf356afc7a3b13f1a84b |

Public-only ZIP SHA 4ea470e2f9603f51764931def945b63c2a2b1159949609b3c76b01c079afe716; 3 public UI files. No private question bank, random pool, private storage/authority, passwords, verifiers, private art, or student data.


## 2026-12-28: Magic pause and ultimate reward modal (formal; batch 102)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| arcade-pause-ultimate-modal-center-r1 | 2026-12-28 15:39 Beijing | Pause and ultimate reward menus centered relative to viewport rather than map container. Preserve pause/resume/escape behavior, compulsory reward selection, nested cloud-save confirmation and continue. | Native Edge29+45=74, six viewport centered for both dialogs, actual nested cloud-save and resume tests; server8/8 and external8/8; no service restart. | 1451be568b9f6f929a046f3c6117d194456bf4e6c2bd66638aad715c751a5f15 |

Public-only ZIP SHA f9975c14cb887ad56e591d70cc9079e4fb2fd2001d45e0b47e9b2149990592e3; one game HTML. No private save data, authority, or student records.


## 2026-12-28: Yunjing and teacher modal centering audit (formal; batch 103)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-teacher-all-modal-center-r1 | 2026-12-28 15:45 Beijing | Explicit own viewport centering and safe-area bounds for named student forced-password, settings, gate/portal and teacher confirmation dialogs. Existing PVP/PVE pages, full-screen try-on, card animation, and anchored UI unchanged. | Actual Edge92/92, 55 candidate viewport rectangles and corresponding 55 original A/B measurements; forced password and narrow gate overflow fixed; servers22/22 and independent external22/22; no restart. Other full-page or overlay classes audited against existing evidence, not re-played. | 8b58e58af66f4e4ac0485cd63ca87f383dc6e66dafb0d440c1f97d7c6aa1ab35 |

Public-only ZIP SHA 7621db542021955233236835c76d588ac47ceede8ccf269dfa6751c00b2e00e7; four static UI files. No private configuration, credentials, student data or test artifacts.


## 2026-12-28: Yunjing portal cloud save wording (formal; batch 104)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-portal-save-copy-r1 | 2026-12-28 15:51 Beijing | Correct outdated trial-only portal copy: student accounts have three cloud slots; refresh stays in Magic and saved progress can be resumed; guest cloud save unsupported. No gameplay, permission, or centering changes. | Actual Edge26/26; 82 HTTP and zero missing resources/errors; real two-account portal/cloud save/F5/resume and disabled-classroom rejection, four viewport layouts; server31/31; independent external 31/31; no restart. | 77230deec9cb1e684a935457fd6aa990ff955347173e5e644bbfaaeb0f128fda |

Public-only ZIP SHA f244bd639520c5fc17842756a667be1cba3df566f0a1b7c9005e03c1e360084f; ten public UI files, nine immutable version references, one root. No private configuration, credentials, student data or test artifacts.


## 2026-12-28: teacher-selectall-tabs-r1 (formal; batch 105)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| teacher-selectall-tabs-r1 | 2026-12-28 16:19 Beijing | Teacher dashboard true five tabs; existing standalone three tabs; visible-batch select all, clear all, partial state and 30 unique students cap; confirmation and exact prior permissions retained. | Edge124/124, isolated TLS/CSP7/7; initial reload CSP propagation check rolled back safely, verified continuation old root/new CSP then new root/new CSP two consecutive rounds; external13/13; student PID unchanged. | 9828b46ffce720d3f431a52a815028e611b448f9f3767ec95fcaaa9af35df060 |

Public-only ZIP SHA 2af286c72173d2ed99fec837d1a1eb8ac531c7295c02b2e18810c26ba7681305; 4 public static files. No private backend, configuration, credentials, student data, or test artifacts.


## 2026-12-28: learning-return-upper-left-r1 (formal; batch 106)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| learning-return-upper-left-r1 | 2026-12-28 16:20 Beijing | All current learning subpage navigation reviewed; nine pages normalized to a visible upper-left parent return and one shared CSS; three directories, random practice and five course labs; other 13 course labs and 20 previews retained. | Edge135/135 navigation and 59/59 review/session regression; server35/35, external35/35; no restart or DB change. | e8400c83e61805b823b83b050f88af873904a48f88e0c2250f154a2f37c20716 |

Public-only ZIP SHA fb649c763dc45838400410e4667f7037a7942fec1da58370209fed4fcb25b7b6; 10 public static files. No private backend, configuration, credentials, student data, or test artifacts.


## 2026-12-28: arcade-home-button-layout-r1 (formal; batch 107)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| arcade-home-button-layout-r1 | 2026-12-28 16:23 Beijing | Six home menu actions use uniform pixel rectangles and logical order, two columns in landscape; short viewport scroll; existing ranking unique control returns to original in-game position; cloud save/fullscreen/gameplay unchanged. | Native Edge39/39, four viewport configurations with zero missing assets or JS/CSP errors; server9/9 and external9/9; no restart. | 242c878edaad15465ee14f654d4e2ab29a2c72af7027b724d0ee8552e79440bd |

Public-only ZIP SHA 5f0808f345976650cfc8163a44804fb749f11cac7125ce3e890ca19f69074f1e; 1 public static files. No private backend, configuration, credentials, student data, or test artifacts.


## 2026-12-28: plaza-gate-poll-backoff-v2 (formal; batch 108)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| plaza-gate-poll-backoff-v2 | 2026-12-28 16:29 Beijing | Stop rapid denied plaza polling only after verified classroom/review restriction or nickname flow; 8-second permission check and foreground-only resume; keep session, position, chat draft; genuine 401 signs out, unknown/network failures not mistaken for classroom pause. | Actual Edge36/36, 195 requests, two independent sessions, real classroom 503 with authority false, actual individual403, reopen and chat/movement/nickname/401/exit, 9 seconds no rapid requests; student friendly entry checked, not full match or classroom/device load. Server21/21; independent external 21/21; no restart. | 09d1ca785e239587288b7eed48c5f2fa65616ca4e0af084de7164f3fa2961caf |

Public-only ZIP SHA 0ac560b3f5dbe7c1084b7e8e7b8cd20f7d87eb3b7c519eceff2f5338b77bb6e3; 11 public static files. No private configuration, credentials, data or test artifacts.


## 2026-12-28: review-unit-80-reward-r1 (formal; batch 109)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| review-unit-80-reward-r1 | 2026-12-28 16:56 Beijing | Award five stones once per unit only after 8/10 correct, allow retries even after overall qualification for unpaid subthreshold units, preserve actual historical awards and defer below-threshold unpaid historical outbox until qualification; no clawback. Existing random groups and global 100/80 gate unchanged. | SQLite27/27, real question bank362/362, Edge31/31, historical real HTTP8/8; three private SQLite online backups, explicitly approved one student service restart, ACTIVE_OK and required source pins/authorization probes; independent external 13/13. | c4ed706e1107e5cd34ee46c20de6a160163c7020674a100a964e89a657263f77 |

Public-only ZIP SHA df7fa73397dff26d60f2a3b8b42ca929b9719ad5abc547a61db6cec393709765; two UI files. No authority backend, question bank, credentials, actual student data, or test artifacts in archive.


## 2026-12-28: rare-draw-daily-board-r1 (formal; batch 110)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| rare-draw-daily-board-r1 | 2026-12-28 19:04 Beijing | Two Yi rare-draw public banner with nickname and actual spirit; three daily rankings frozen at Beijing midnight (learning, distinct correct question groups, and survival time/kill tie-break); teacher reports actual source status. No synthetic ranks for missing sources, old history preserved. | Isolated Edge 86, SQLite21 and release gate4; initial approved service restart succeeded, final continuation verified all 22 new targets and 25 preservation pins, two local TLS rounds and external 23/23. No second service restart or database rollback. Physical devices and first real midnight rollover not yet observed. | 93b7992a6974ec231f9dbebef0f38b9d1b95f0926c45aa287d81ba495c3f3031 |

Public-only ZIP SHA 81adb8bce79107a3ac42e9cee3899cee9d6051bd79369f97c03b924c490b2f23; 13 public static files. No private backend, configuration, records, credentials, question bank, or test artifacts.


## 2026-12-28: arena-return-hitbox-r1 (formal; batch 111)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| arena-return-hitbox-r1 | 2026-12-28 19:41 Beijing | Fix the actual arena upper-left return hitbox obscured by refresh-state at 1366x768, 844x390 and 390x844; preserve both controls and ESC, hide background review link only when narrow building panel open. | Two runs of 15/15 real isolated Edge, 91 requests without errors; local HTTPS9/9 and independent public9/9, no restart. Not full PvP match. | 5d728c5dace5d88848a6d552e8dc5e30ce8b911c3505cf1906d97ec5ffb4c866 |

Public-only ZIP SHA 5b165b8a7ed86023bb7fb5d1449954920a01ed57eae2f777bf14cc3f4c258f0c; 2 public static files, no backend, credentials, student data or test artifacts.


## 2026-12-28: three-bagua-v1-20261228 (formal; batch 112)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| three-bagua-v1-20261228 | 2026-12-28 20:40 Beijing | Three authored Bagua skill actions: Baize heal, Lushu heal and Fuzhu thorn. Four actual body poses per skill, independently drawn target VFX, server-authoritative per-target actions, facing, warmup, and cleanup. No damage, healing, mana, teacher permissions, database, or PVE story changes. | Dual Edge actual two-student rounds30/30, existing feature regressions46/46, no resource/JS/CSP/external errors. Local HTTPS46/46, independent public26/26, root-last static-only; no restart. PVE separate renderer unchanged. | ed82646f6d141e6495b5f11ac6e0c89a8aeb6bb9a8933d869dbdcdc0605fe1a7 |

Public-only ZIP SHA 6d62a5eceb1ab6cbdddda01a7df83f6fead30596d4cad472c2740127fe84a1b4; 16 previously published static files incl six authored WebP. No private backend, credentials, student data, question bank or test artifacts.


## 2026-12-28: luwu-shared-v1-20261228 (formal; batch 113)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| luwu-shared-v1-20261228 | 2026-12-28 21:05 | First genuinely shared PVP/PVE LuWu hit action and target VFX, one shared immutable asset source, optional victory-scroll delay for visible animation; original grade access, story, settlement and rewards unchanged. | PVP dual Edge LuWu30/30, old3 30/30, existing features46/46, PVE actual strict CSP6/6, external29/29; Nginx precise CSP reload only, no student restart. | 18d16e1445a3a9457b6e0e44e4f6bb24c7d7e8d9e6a06f707428f80f00a15239 |

Public-only ZIP SHA 1a5ee5721374c9dcadca648e291762424a6baa56876813bf02603e7a32ac909b; 14 public static files. No private backend, Nginx configuration, credentials, student data, question bank or test artifacts.


## 2026-12-28: second-bagua-v1-20261228 (formal; batch 114)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| second-bagua-v1-20261228 | 2026-12-28 21:31 | Three authored combat skills Fuzhu ward/heal and Diting thorn plus bounded atlas LRU with active leases, 36 items/144 MiB decoded-pixel budget, concurrent2 and bounded retries; original gameplay and shared LuWu/PVE unchanged. | Dual Edge new69 + old30 + platform46 =145/145; actual runtime50 registered stress; local HTTPS50/50 and independent public28/28 (one transient timeout rechecked exact); pure static no restart. | f5349c6d017f1fe3646cb5f646cefecf93e929379dd16f47e7c313b29a04d51a |

Public-only ZIP SHA 178fcc3fd1c9e77cc29634354524d906c26a0cee0c5213c8e63034d81ef05940; 17 public static files. No private backend, Nginx configuration, credentials, student data, question bank or test artifacts.


## 2026-12-28: ranked-authority-v1-20261228 (formal; batch 115)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| ranked-authority-v1-20261228 | 2026-12-28 22:01 | Public ranked lobby, live match UI and teacher control, Elo1000/K32, same grade/tier priority, explicit mirror after 30s; daily history, default closed. | Actual HTTP16/16; Edge21/21; independent55/55; formal external27/27; one student restart. | 352846cab0eed9cd9a6de20b9802ee2c49c50d367d33cc02079b4884c1a7925d |

Public-only ZIP SHA ff228848731ffc664a78fa17a19e0349c7d382d575acf716d2774b477ae28b27; 12 public UI files. No private backend, Nginx/protected configuration, credentials, account data, question banks or test artifacts.


## 2026-12-28: third-bagua-v1-20261228 (formal; batch 116)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| third-bagua-v1-20261228 | 2026-12-28 22:35 | Original Huashe hit and Diting ward action+effects, 40 real clips total, Rank and prior art unchanged. | True Edge116/116, old PVE pins8/8, local50/50, public25/25, no restart. | 7e694dd2bae0c0136dc518b8c09dcb272c2bba481a3b5d10e96a6017f3ad780e |

Public-only ZIP SHA 7997ac206e4e4626b300faf57fed9d2a63904cb9ac5c616cd65254a1ea082cae; 14 static files. No private backend, protected settings, databases, credentials, student data or test fixtures.


## 2026-12-28: review-start-cta-v1-20261228 (formal; batch 117)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| review-start-cta-v1-20261228 | 2026-12-28 22:41 | Central prominent Start Review CTA, replaces corner button, desktop/mobile and keyboard, retains existing unit actions. | Native Edge36/36, local12/12, public7/7; no restart or data change. | 3016a73fdb0b2149aeb108618b0849d4874e91d5cdcc779c56ccdd0d203bb922 |

Public-only ZIP SHA cc1103ba924e4bc9da2f2ba1f8f200b8e4794abadcb8020f39d9f4b57799f158; 3 static files, no private data or answer banks.


## 2026-12-28: class-review-ui-v1-20261228 (formal; batch 118)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| class-review-ui-v1-20261228 | 2026-12-28 23:10 | Class review public management/student UI. Fresh append independent, old pending/expired excluded, objective and subjective goals, dual tabs and teacher manual control; default no active plans. | HTTP18/18, independent23/23, service UID13/13, strict Edge35/35, local16/16 and public23/23. Initial Nginx validation failure safely rolled back; R2 isolated and actual preflight successful, current records intact. | 2413ad80c431290ee23212dd1622b9365cb89a84b9167916146f00b9b9a02415 |

Public-only ZIP SHA 368a6c91e9c16488bcb992931dcda2ac5fea32fbc8a29a237edf5b49f14006aa; 5 static files. No actual class list, student records, answer/keyword banks, private backend, protected configuration, credentials or synthetic fixtures.


## 2026-12-28: fourth-bagua-v1-20261228 (formal; batch 119)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| fourth-bagua-v1-20261228 | 2026-12-28 23:43 | Huashe wave + Diting heal original animation and isolated effect; 42 clips with previous40 unchanged. | Edge153, previous public pins11, local52, independent public27 all pass; no restart. | b72ea43a4cb82ee13a59935d3031cddef6bfcfc036fe6eddc8506efc6b7a9c37 |

Public-only ZIP SHA 11695a34c0807d9ab66ab00d3e5b6196862963e0f22cfa6a7972d619df7ea8b7; 14 static files. No private backend, configuration, credentials, roster, answer banks, or data.

## 2026-12-29: student-retirement-overlay-v1 (formal; batch 120)

| Version | Date | Change | Validation |
|---|---|---|---|
| student-retirement-overlay-v1 | 2026-12-29 00:09 | Separate active eligibility from immutable signed membership, revoke retired access without deleting historical grades, rewards or board snapshots. Teacher history read-only. | Real synthetic native Edge/HTTP 10/10, independent 57/57, signed census and old snapshots preserved after formal operation. |

Private authority files and real account data intentionally excluded. No student identifiers, names, credentials, roster, local state or private operator configuration in this archive.

## 2026-12-29: fifth-bagua-v1-20261229 (formal; batch 121)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| fifth-bagua-v1-20261229 | 2026-12-29 00:13 | Huashe ward and LuWu cleave original actions and separate effects; all 42 earlier clips preserved, total 44. | Native Edge162/162, prior public11/11, local TLS19/19, external24/24. No restart or data change. | 442f745b75a365fe8e289739bbe90ef7ef5b92e890c4bbaccf787ee5f0bfa548 |

Public-only ZIP SHA 0e82c9a44188b45f18be2f7c306c593d3bc6c96bc3ce9fd7856859cca9540ac9; 14 static files. No private backend, roster, assessment bank, configuration, credentials, personal data or fixtures.


## 2026-12-29: pet-growth-v3-20261229 (formal; batch 122)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| pet-growth-v3-20261229 | 2026-12-29 00:30 | Real pet level/ownership receipts and independent teacher control, old history preserved, active-eligibility guard, display only. Default closed. Previous 44 clips/class/Rank retained. | Worker16, Edge31+35, HTTP32, Linux5, real systemd/Nginx preflight, external23/23. | 539ed5e44930dc0b87a944ec3ec985a2511b4d242dc222c080ab3f0e28743a9e |

Public-only ZIP SHA ba27d7d6d3f9f8577d842799eea329d0f8b4d075565f1c4c4c9bf432d3e259a4; 12 public static files. Private backend, account identities, raw roster, ownership/level DB, game scores, worker policy and protected configuration excluded.


## 2026-12-29: review-current-w01-w10-20261229 (formal; batch 123)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| review-current-w01-w10-20261229 | 2026-12-29 00:46 | Current W01–W10 study sheet answer entry per authenticated grade, online preview before download, original review logic, study records, achievements, and legacy addresses retained. | Real Edge37/37, online answer pages20/20, local roots/pins, Windows external29/29; no restart. | b9bbec6244150e51247c4a11c55979f4709cac759f18fb2d19060b9c51785cc3 |

Public-only ZIP SHA 550c129b6f98259314a0a5da20a1ba936b56b7be8f1bf76c5d0b9bfa06e8d1df; 2 public static files. No private student records, answer banks, credentials, protected configuration, synthetic fixtures or private backend.


## 2026-12-29: teacher-retired-archive-v1-20261229 (formal; batch 124)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| teacher-retired-archive-v1-20261229 | 2026-12-29 00:48 | Teacher-only retired history archive, default collapsed and read-only, grade and course/history navigation, separate from active bulk account controls, clear stale session; prior permission switches unchanged. | Real strict Edge46/46, Nginx exact CSP actual syntax and alias convergence, external14/14; no services restarted. Initial immediate CSP check rollback, R2 convergence before root switch success. | 5d4e1bd585b9ed9f7e6d62b8affefbd95e2dcf7b0cda312dad2c404710c7034c |

Public-only ZIP SHA bf74c07c42d44977a843fcb545f9593b97c82c12c7194a9b4f7eee6964d0ac8e; 2 public static files. No private student records, answer banks, credentials, protected configuration, synthetic fixtures or private backend.

## 2026-12-29: sixth-wanling-v1-20261229 (formal; batch 125)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| sixth-wanling-v1-20261229 | 2026-12-29 01:02 | Kaimingshou heal and LuWu ward authentic four-frame motions and separate effects; 46 clips, all previous44 held. Learning, teacher and pet growth exact unchanged. | Native merged Edge40/40; local TLS19/19; external24/24, two timeouts independently retried. No service restart. | 89a21813a770d6e0604922d80ae8c6e52b39d491aff358a51eb920f0eb8a81e1 |

Public-only ZIP SHA 237cc2d8afbe5338d86c2142412feacfb7848e8241f21a5d6241a1022e4e0d48; 14 static files. No private backend, roster, credentials, answer banks, configuration or fixture data.


## 2026-12-29: teacher-poll-focus-v1-20261229 (formal; batch 126)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| teacher-poll-focus-v1-20261229 | 2026-12-29 01:22 | Teacher poll skips identical rows, keyboard/focus, selection and page preserved, real updated roster/status remains visible. | Scale13, focus Edge7, old regression46, precise CSP alias convergence and external14/14. No restart. | 200f3ce342f66f37b998cfb370044e1d7c9b4f6f3c35b7bb3e4532f1c67b157b |

Public-only ZIP SHA 8fe9cbc5f058d465d83c17d1073b818428fb624ac1d109e6157b89039fbeca69; 2 static files. No student data, backend, private configurations, credentials, or fixture contents.


## 2026-12-29: current-course-visible-labels-20261229-v1 (formal; batch 127)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| current-course-visible-labels-20261229-v1 | 2026-12-29 01:40 | Five course HTML visible labels amended to current W01–W10, shared pages label both units. Preserve old URLs, scripts, styles, identifiers and existing learning records. | Native Edge13, local alias10, formal external17/17, exact visible replacements16; no restart. | 23d0c9342f9923fde52e4332b2e89fa7e130e0a1b5e0a90d5a092db1b69f8733 |

Public-only ZIP SHA cfd1f58e9d62f8920e138d7b34403bb98d54a5f35000feb613d5af73d9dc844e; 5 public course HTML files. No private worksheet source, question bank, student records, credentials or protected configs.


## 2026-12-29: g7-w02-answer-errata-20261229-v1 (formal; batch 128)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| g7-w02-answer-errata-20261229-v1 | 2026-12-29 01:49 | Explicit shared W01/W02 erratum; corrected new version of answer Word/PDF and preview while original preserved and prior links remain. No grading or learning archive changes. | Actual 8 page Word render, remaining7 page hashes identical; Edge11, external33/33. No restart. | 98bb2b4284335caca103350f7ab7b7055185c34dd102db3300e8309200848adf |

Public-only ZIP SHA 38f4884cf8d200dc129f1ab9cfcc3c3ebf5cebc34d686fc1db469661b3aade6d; 2 public preview HTML references. Complete corrected answer DOCX/PDF/images not in archive or repository; manifest includes only hashes. Private question banks and student records excluded.


## 2026-12-29: g7-w01-w02-supplements-20261229-v1 (formal; batch 129)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| g7-w01-w02-supplements-20261229-v1 | 2026-12-29 02:01 | G7 W01 IP and ping; W02 URL and web interaction, two independent optional teaching simulations. Keep 20 original unit links, no learning evidence/reward/permission changes. | Actual native Edge46/46, precise Nginx route test and graceful reload, external17/17; no application restart. | 273f019cf747a7d17452a7911298692210f004a5d90aaeda9fdd228750c4e5b5 |

Public-only ZIP SHA 4f7a24606a009754764ae60888899d40c6c0109442aac9f72ebd031100d9294c; 6 public course static files. No private worksheet source, answer bank, student data, credentials or server configuration.


## 2026-12-29: learning-presence-v1-20261229 (formal; batch 130)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| learning-presence-v1-20261229 | 2026-12-29 11:35 | Authenticated learning activity contributes to teacher online presence independent of game switches; visible 15s checks, scope includes current course and worksheet HTML. | Native synthetic HTTP/Edge51, local disk53/HTTPS49, independent HTTPS49/49 and protected auth3/3; one student service restart. | 8bae34556ec6c5fe4b6453e1eb5d6e503a23ffff5e338a8f925971f205bebf13 |

Public-only ZIP SHA a3805eb65c408d909d4e8c84e5327a83fce6b021e8aecdb44136bdca06e39abc; 49 static HTML and JS files. No protected configurations, backend, personal data, full worksheets or question banks.


## 2026-12-29: teacher-review-records-r2-20261229 (formal; batch 131)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| teacher-review-records-r2-20261229 | 2026-12-29 11:42 | Teacher review records management: grade/class/student lookup, safe mistaken review deletion, question correction, distinct teacher evidence and audit undo; rewards and actual student receipts preserved. | Native HTTP30, presence9, actual Edge16; disk7, independent HTTPS3/3 plus protected API4/4. One student service restart. | e90ca176b551356d2f69ecdb38111372c994550c7272edbdb27ad2c8c7b115ec |

Public-only ZIP SHA 3f8cd8ac8babffa1bbfc1bcc4976fb575047051226f40c2183e0ae5c62e299b6; 3 static HTML/JS files. No actual student data, answers, backend, configuration or audit data.


## 2026-12-29: yunjing-classroom-ui-v1-20261229 (formal; batch 132)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-classroom-ui-v1-20261229 | 2026-12-29 11:47 | Prevent decorative texture dragging, nickname-only plaza labels with whisper identity preserved, top-positioned team save. Existing 46 clips and old gameplay unchanged. | Actual Edge21/21 plus combat/Rank40/40, independent external11/11; no service restart. | 97f7d0118cd1a113aae6fb6f4bd6c1bd1e89bd17d197be92c17b4a6a2f4ea2e9 |

Public-only ZIP SHA 936c879407850cc5ca1a9cbc5ccab71857a786ea7ac52fd365af42b44dee0c0d; 10 static files. No backend, data or protected configuration.


## 2026-12-29: yunjing-walk-continuity-v1-20261229 (formal; batch 133)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| yunjing-walk-continuity-v1-20261229 | 2026-12-29 11:54 | Retarget active walking without resetting the gait/RAF, preserve collision, position, actual stop and previous classroom fixes. | Real Edge walk25/25, classroom UI21/21, combat/Rank40/40, external11/11; no restart. Touch emulation only. | 0b52459b90d2483bdd325a6519c52fe9ebf94e9b20cfb24913145914941492d5 |

Public-only ZIP SHA 6ae2ecc9f831ce9ba01477bc90468478d3417f3f7c2504e0477036283e155709; 10 static files. No backend, data or protected configuration.


## 2026-12-29: g7-nslookup-retirement-r2-20261229 (formal; batch 134)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| g7-nslookup-retirement-r2-20261229 | 2026-12-29 13:08:45 | Retire six G7 nslookup-specific questions and shared variants from new draws; W02/W10 study scope amended. Retain DNS/IP/URL, old issued batches, historical work/rewards and G6. | Native HTTP16 + Edge9, disk9/HTTPS3; independent public HTTPS3/3 at 13:09:06, anonymous auth4/4, 6 unchanged entrypoints and 4 unrelated services unchanged. Initial dependency-stop issue safely rolled back before final restart restored the worker. | 60a943820a34789285ecf5dd2e084c15c96e1dde9b38577f6ecaf20957e2dba4 |

Public-only ZIP SHA 00313cc4c831da10f704502620514505990dfdad8cd21d082ebd3a10895290ab; 3 static HTML/JS/JSON files only, previous immutable assets retained. No private authority, deployment script, original question bank or answer sources, real student data, credentials, or machine configuration.


## 2026-12-29: teacher-class-cancel-goal-v1-20261229 (formal; batch 135)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| teacher-class-cancel-goal-v1-20261229 | 2026-12-29 13:16:47 | Explicit selected-class review goal cancellation, confirmation/refresh and clear inactive status. Retain previous unique practice, earned rewards, old pending work and unrelated classes. | Actual native Edge10/10; independent public checks6/6 including aliases/assets4/4 and anonymous authorization2/2; no application restart. | 7db7772b5ce862bc89dc24cbe29481d693320e795dd13def720a47f0cc7a1cf0 |

Public-only ZIP SHA 7b5e3aaab501422ab23c1eead2a081c2fa7a8a3cb7cf954f6540c0601db60013; 2 static HTML/JS files. Prior teacher root retained in batch 131, old shared immutable JS kept. No private backend, protected configuration, data, credentials or fixtures.


## 2026-12-29: student-class-target-priority-v1-20261229 (formal; batch 136)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| student-class-target-priority-v1-20261229 | 2026-12-29 13:27:52 | Active class review target prioritized; persistent actual cumulative progress and new-question continuation in both tabs. Historical fixed units/reward preserved, live policy changes retain ongoing work and cancellation restores legacy. | Real native Edge11/11, external HTTPS5/5 plus anonymous authorization2/2; no Nginx reload, restart or forced refresh. | 256aa90621fb11722ec976c2f3fdd94051ef2b5fc2cf5e91463c7b55742ec1c5 |

Public-only ZIP SHA 6f44c187ab577855848c277278e570e1492f05bc2f50f25f87d3d297588ef0fe; 2 static HTML/JS files. Prior root in batch 134 and prior immutable asset retained. No private backend/configuration, credentials, question bank or student data.


## 2026-12-29: class-review-subject-scope-retry-stats-r4-20261229 (formal; batch 137)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| class-review-subject-scope-retry-stats-r4-20261229 | 2026-12-29 13:47:50 | Independent objective/subjective class goal controls, same-batch and wrong-question retry with 15s shared cooldown, correction without duplicate completion/reward even after all 239 objective sources used, teacher read-only class/grade statistics. Preserve old records and permissions. | Native HTTP44/44, Edge55/55, formal independent public20/20 at 13:48:44 including unauthorized checks7/7; one student restart, dependent growth worker restored; independent arcade root and service unchanged, no forced refresh or live student data changes. | f9eaeae1ecec78c078069336667250051cb0932b6c495804f3e4206d1f357b40 |

Public-only ZIP SHA fbf5cceeeb97a0cdb54b70c19db0110e78adf1c6874933cc8837b66dd79995e8; 5 static HTML/JS files. Prior two roots retained in batches 135/136; old immutable assets retained. No private backend, configurations, student data, question banks, answers, credentials or fixtures.

## 2026-12-29: review-permission-generation-v5-20261229 (formal; batch 138)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| review-permission-generation-v5-20261229 | 2026-12-29 14:22:37 | Separate physical game switches, classroom practice pause and manual gate authorization; preserve original class/student targets and history, no legacy gate reactivation. Pending attempts remain submittable. | Native HTTP51/51, Edge70/70, independent public25/25 at 14:23:30 including anonymous7/7. One student restart, dependent worker restored; independent arcade root/service unchanged. | 508eb4f0d6409826afbebd1e21b85d8a320f7e89ecc47e9085b04f539ad316b8 |

Public-only ZIP SHA c997a04ca588e0c911035114392e415ddf7dc15166ce1f1f2a305629d4f97ecf; 6 static HTML/JS files. Prior roots and immutable assets retained. No private backend, configuration, question banks, answers, credentials, fixtures or student records.

## 2026-12-29: first-login-wrong-book-r1-20261229 (formal; batch 139)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| first-login-wrong-book-r1-20261229 | 2026-12-29 15:34 | Teacher first-activation reset/unlock, individual and batch; three practice modes and personal wrong book with no-answer hints. Preserve original history/rewards and synchronize growth serve and worker. | Native HTTP12+12, Edge13+12 combined25/25, wrong regression51/51, hints479; independent public29/29 at 15:34:45; one student restart, worker healthy, independent arcade unchanged. | 4d35fc440c939bd231455082c61219ab43ca39e921d12892d4662b50c78d3f8e |

Public-only ZIP SHA f0cbc416dc6930c44a6b0c9b4aa867705e28fa54fd117833c9ccc27220f745f5; 10 public static HTML/JS files. Prior roots and immutable assets retained. No private backends, policy, answer bank, student records, credentials or fixtures.


## 2026-12-30: three-realms-stable-rank-enrollment-r2-20261230 (formal; batch 140)

| Version | Date | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 墨境 V0.7.0 / 云境 V0.6.6 / 魔境 V0.5.3 | 2026-12-30 07:18 | Independent decimal version migration markers; Magic realtime all-history board, mobile modal/settings, summon order; teacher account lifecycle management with new enrollment OFF. Existing history retained. | Magic HTTP19/19, rank Edge14/14, full Edge152/152, army43/43; version Edge6/6; teacher backend137/137 and Edge57/57; formal independent public20/20 plus separate public pins9/9. Single student restart, growth worker healthy, independent Magic access service not restarted. | 6f64776612e4069ca863635c758c8b00a328999d75cd0edc01cf4270cabc3a0b |

Public-only ZIP SHA 50582f24122eafe5f3961230f76d7cfe50936ae5face36054f744966a072dbb5; eight public HTML/JS/CSS files. Prior static history retained. Version rule documented in docs/standards/three-realms-version-policy-20261230.md. No private backends, configurations, credentials, student records, raw receipts or fixtures.


## 2026-12-30: ink-v071-review-compensation-navigation-colors-20261230 (formal; batch 141)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 墨境 V0.7.1 | 2026-12-30 10:40 | 作业与复习默认十单元，班级/随机次级入口；订正按对错红绿、未判灰；教师授权首页去重100题且80%正确率奖励补差，活动内总额50，重新练习不重复发放，保留历史。 | Compensation52/52, navigation29/29, joint Edge20/20, correction17/17, formal 17/17 independently verified. Student service restarted once, growth worker recovered; Magic service unchanged. No automatic reward payment. | e0e5c68c51343b3acb30a150a917d699a8cb5b920e52f1377217c5d22afc51ca |

Public-only ZIP SHA 66c01b1489cfb691171bc0254603f86ed9f8100687cfc5cd20bae195af63ad6f; eleven actual public HTML/JS/CSS assets plus public manifest. Historic prior roots and immutable files preserved. No private backend/configuration, protected question bank, credentials, student records, raw receipts or fixtures.

## 2026-12-30: yunjing-v067-team-clear-20261230 (formal; batch 142)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 云境 V0.6.7 | 2026-12-30 10:42:55 | 灵兽对战队伍一键清空，仅清除待保存草稿；重新选择后保存，未保存刷新恢复服务器原队伍。 | Real Windows Edge45/45, structural46/46, formal static 10 targets; 8 aliases, 9 public new assets, 16 other Ink pins and all 6 service PIDs retained. No restart, reload or forced client refresh. | 59ad429210960353adce85259f91071cdaf2f1240075568bb364d2b8f8ca9c69 |

Public-only ZIP SHA 91192b1c0f2b1a0c371f113efc0fbbc064f094f79d11ee037c2be446e23d92e4; ten actual deployed public files (nine immutable modules + actual shared root). Root 3c667cdf02c9703fa766e41a1cf104c7090c6993cabfd69b7c9ea769c368cbab -> 01f867042651ce2c2305725d709ee9180defa05c73c75390d73d5575b3acb4bb. Old immutable assets retained. No alternate non-deployed root, private backend/configuration, credentials, student records, raw receipts or fixtures.

## 2026-12-30: arcade-v054-access-renewal-20261230 (formal; batch 143)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 魔境 V0.5.4 | 2026-12-30 11:43:10 | 权限核验提前、错峰、单请求、失败退避；在原15秒合法许可期内对正在玩的局显示非阻塞网络提示。未验证、许可过期和明确禁止保持原入口控制；自动云存档不变。 | Real Windows Edge152/152 plus permission scope7/7; mock-clock drop sampled block1→0 seconds, persistent failure13→7 (not a real network speed guarantee). Formal three public HTTPS aliases exact HTTP200 and six unchanged service PIDs; no restart, reload, forced refresh, or game data change. | d5759dad3b5add7d75e33544f79ffe85f09c33963bf90fd21d880dd47803241a |

Public-only ZIP SHA 128d77e42f3ce5d2fa56773a1df3d5e9d4bf7e58c2dcb7ffc0b5776f2862a6a6; one actual public HTML. Magic root a3ecff2bb8772e9078982280c0b0b21ab9913ff266c34f3d9adb8b730920c699 -> 04135fe279e8ba095b2e45a7fcfcbe924da8c1c0595a6273051ea5c76118ed7e. Verified rollback backup retained privately; no private installer/configuration, credentials, logs, student records or test fixtures. Ink V0.7.1 / Cloud V0.6.7 unchanged.

## 2026-12-30: ink-v072-cloud-v068-official-mail-perfect-review-20261230 (formal; batch 144)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 墨境 V0.7.2 / 云境 V0.6.8 | 2026-12-30 11:54 | 官方信箱双入口、未读与分页、教师授权发送通知和补偿、奖励直接到账且去重；100/200有效源题全对隐藏成就累计10/20灵石，旧80%补差和历史记录保留。历史隐藏资格单独受限系统结算，不在启动时隐式发奖。 | Core14/14, real teacher HTTP/Edge27/27, real student integrated Edge17/17 and isolated UI22/22, formal 20/20 independent SHA check, new anonymous mail API authorization protected. One student service restart and growth restored; Magic V0.5.4, other services and existing records retained. | fd4c884c1b468ea887511b2d435acd16804bcafbde0852ed1bc0ce8f403648b0 |

Public-only ZIP SHA 95024f28dac36416d37c9e49ed163e4b0a2db37a0b2cdc90a575e9a63613859f; seven actual public HTML/JS/CSS files plus public manifest, prior roots and immutable assets retained. No private backend, protected Nginx/permit, credentials, source bank, student data, payout receipt or synthetic fixtures. Magic V0.5.4 unchanged.

## 2026-12-31: arcade-v055-manual-save-autoaim-20261231 (formal; batch 145)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 魔境 V0.5.5 | 2026-12-31 08:55 | 手动保存弹窗在临时权限核验失效时可安全取消、不放宽游戏/写入权限；暂停页显示云端确认和网络未确认提示。新增普攻最近敌人自动瞄准选项，PC默认关闭、触屏默认开启，E/R不变。 | Real Windows Edge combined save13/13 + aim28/28; local synthetic save authority, touch simulation not physical phone. First static attempt automatically rolled back on transient anonymous endpoint error; original independently showed 504, two later healthy checks, unchanged full precheck and one successful retry. Three external HTTPS aliases exact 200; six service PIDs and all other roots unchanged. No restart, forced refresh or data write. | 720cd0f8d747b1579c2d065b0661321c7756a560323e5ec7dceb89025908a1f8 |

Public-only ZIP SHA 1d757c5098a628a4ca3cb5588b0a928e1ad72de97f569c314446f7aa4950c622; one actual public HTML. Magic root 04135fe279e8ba095b2e45a7fcfcbe924da8c1c0595a6273051ea5c76118ed7e -> 50f5902d999cf9feb020e5fd43a6cac3d41b29d70c047a477cafa658a1a39b49. Verified rollback backup retained privately; no private installer/configuration, credentials, logs, student records or fixtures. Ink V0.7.2 / Cloud V0.6.8 unchanged.

## 2026-12-31: arcade-v056-final-save-20261231 (formal; batch 146)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 魔境 V0.5.6 | 2026-12-31 | 保存并退出等待最终云端确认；失败保留暂停界面，允许重试或明确两次确认放弃；保留原自动瞄准及权限规则。 | Real Windows Edge: 22 final-save checks (1 old-version control), 13 manual-save, 28 aim (touch emulation), 5 skill/ultimate exit; 3 actual external HTTPS aliases matched exact 200 and SHA; all six existing PIDs unchanged, no server restart or forced refresh. | 015497c7a2524a7e2f064757af38d4aa7dfef92dc27213b5b80c0e3f411b043a |

Public-only ZIP SHA 03bee6fa0beade024f7aee5137b27ae4ec2ed8ee79e63b3da9ef799b23702939. Magic root 50f5902d999cf9feb020e5fd43a6cac3d41b29d70c047a477cafa658a1a39b49 -> 5cb06f052008498596818a1ebd27ffd2270536254e2efcdb6b109ab4620a8821. Existing cloud storage API and account permissions unchanged; the R6 backend/three-realm classroom candidate is not deployed. Prior public HTML backed up privately. No private code, configuration, student records, or test fixtures included. Ink V0.7.2 / Cloud V0.6.8 unchanged.

## 2026-12-31: ink-v073-review-option-shuffle-20261231 (formal; batch 147)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 墨境 V0.7.3 | 2026-12-31 | 重做选择题时随机重排ABCD选项，答案按新顺序判定；旧待交卷继续可用，判断题及原奖励规则不变。 | 7,176 permutation checks, 29 actual HTTP/Windows Edge checks including rollback compatibility. Five formal file pins and external HTTPS exact hash verified. Authorized student and dependent growth restart; four other service PIDs unchanged. Existing records, rewards and cloud saves retained. | 83a71363b452ffccf027c1774b43dbe8b63449c714ec28b1e6413bb41eba78ca |

Public-only ZIP SHA 7437a8595d59807bdafd41491941a5beccdc6d4bd2231b64782204b7784b99d3. One actual deployed public root, version marker only. Existing backend rollback backup retained privately; no private backend, configuration, credentials, protected bank, student records or fixtures. Cloud V0.6.8 and Magic V0.5.6 unchanged.

## 2027-01-01: cloud-v069-magic-v057-rank-chat-dialog-20270101 (formal; batch 148)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 云境 V0.6.9 / 魔境 V0.5.7 | 2027-01-01 16:43 | 五榜前三领奖台、4–10角色、11后公开昵称；大厅聊天时间戳、角色气泡尖角、可安全关闭弹窗；演武场常开/定时/关闭；魔王榜实时混合生存排名、末列成绩时间。 | Joint Windows Edge48/48, separate feature checks, exact 22-target formal pre/post-check, independent 6 public HTTPS root/legacy aliases exact hash and 27 realtime Magic entries with timestamp field. Student service and dependent growth restored; other four service PIDs unchanged. Historical record/award/save counts unchanged; no database write by deployer. | 17e668099074bd21123152a2cfccf3aa2bc96dfc727b8776993a9d0d60b714d4 |

Public-only ZIP SHA ba0e8c8ea56ff9a99d017736117d7f624116a81fed243a056e66cec7d472d20c. Sixteen actual public HTML/JS/CSS files (13 immutable assets + three roots). Ink V0.7.3 unchanged; official ranked access remains separate and unchanged, maintenance notice not yet installed. Missing timestamps remain unknown. Old immutable assets and privately backed-up original files retained; no private backend, configuration, credentials, source banks, student records, receipts or fixtures included.

## 2027-01-01: three-realms-v074-v070-v058-maintenance-r2-20270101 (formal; batch 149)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 墨境 V0.7.4 / 云境 V0.7.0 / 魔境 V0.5.8 | 2027-01-01 20:37 | 三境维护滚动公告（首次为未激活），20个真实课件顶部布局避开公告，云境对战公开身份昵称显示统一；现有游戏、学习记录与发布前历史保持。 | Formal operator summary: public GET60, HEAD53, 4 aliases; all six service processes unchanged. Corrected 60-static package retained; two server configuration changes are intentionally excluded from the public archive. First installation will not notify earlier open pages until refresh/navigation; future maintenance uses the reviewed notice gate. | d3cc912189c4b39b32daa09ddfaacc37b667b4fa2432e4de76454e62425e955d |

Public-only ZIP SHA 588c5ac986d1ec3aa5b4b5c6f57f487e163d9a8b47a04930a95f8089c2001ed7. Exactly 60 actual public static files (48 HTML, 10 JS, 1 CSS, 1 initial inactive JSON); no private server code/configuration, credentials, authorization, logs, student records, bank, or test fixtures. This is the formal aggregate release summary, not a copy of original server receipts. Later visual-course, worksheet errata and cosmetic candidates are excluded.

## 2027-01-01: magic-v059-formal-art-readiness-renewal-20270101 (formal; batch 150)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 魔境 V0.5.9 | 2027-01-01 | 已有召唤素材按需就绪，1634 无人机及 1404 固定工事四相位原画，健康权限轮询节奏修正；技能数值、存档机制、排行榜、课堂权限规则不变。 | Formal aggregate: 95.354-second advance notice; independent public checks 8/8 (three HTML aliases, four art aliases, inactive notice); all six service processes unchanged. Earlier isolated actual Windows Edge evidence: 21/21 joint, 26/26 station, 6/6 final version/start. | 498c8b7349fb8d8b49ea83db66493d060025aeff920584b7bc3ce7c185d67232 |

Public-only ZIP SHA 6f5baf50cc0109ee7516b5fe40122d2e6066324b2efafcf7b711dd2072b64661. Exactly three actually released static files (one HTML, two PNG). Other platform versions unchanged. No runtime notice history, backend, operator, authorization, backup paths, internal infrastructure, logs, student data, future four-class progression design or Cloud cosmetic candidates.

## 2027-01-01: ink-v075-visual-course-home-20270101 (formal; batch 151)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| 墨境 V0.7.5 | 2027-01-01 | 六个课件视觉交互与示意资源、主页成就徽章布局及版本显示；题库、成绩、学生记录、其他两境不变。 | Formal aggregate: 76.708-second maintenance advance notice, independent public 15/15, all 11 public static targets exact SHA/bytes, homepage alias exact, inactive announcement, two near paths still unavailable, four new public resources GET/HEAD verified, existing CSP unchanged and all six service processes unchanged. Earlier isolated actual Windows Edge: six courses 100/100, home/version 6/6. | 53338d49225fe1dc2fdfc866e6f4bc9153f292ec2f74cb89cb3126120c898d8b |

Public-only ZIP SHA c28aa0214492a590abb8ecbc0fa0233fcc88d27ed5fd377bd2b5bdbf08b72cd7. Exactly eleven actually released static files (7 HTML, 2 WEBP, 1 JS, 1 CSS). Private operational materials, runtime notice history, student records, assessment data, learning-sheet candidates, question-bank changes and later cosmetic/game candidates are excluded.

## 2027-01-01: ink-v076-g7-worksheet-answers-20270101 (formal; batch 152)

| Version | Date (CST) | Change | Validation | Public manifest SHA256 |
|---|---|---|---|---|
| Ink V0.7.6 | 2027-01-01 | G7 U05 HTML/CSS answer corrections; G7 U10 DNS/URL scope correction, nslookup overview only. Historical preview and original downloads retained. Homepage version label only. | Formal publication, 90.697-second advance notice, independent public 29/29, all 19 static targets SHA/bytes verified. Historical public files and preview policy preserved; six service processes unchanged. | 26d176cd702d9a3bc03b0ba4ffc3773c4310946ae13160e418e3cd0fafebfc2e |

Public-only ZIP SHA 6f5bc04ba15a2f5be690182a74b111a1a01f7f66bf6e1ee8e53cccb697c695e0. 18 exact public payloads (6 HTML, 9 JPG, 2 PDF, 1 DOCX); the remaining published DOCX is recorded as URL/checksum only because of embedded personal-editing and account/device-associated metadata. Neither original metadata values nor private operational materials, logs, authorizations, keys, student data or question bank are archived.
