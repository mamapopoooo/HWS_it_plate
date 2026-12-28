# 墨境装备模块化生产与上架规范 v1
版本 2026-12-27 | 用途：以后按同一套接口批量新增商品，不重复改角色移动、战斗与商城代码。本文为生产合同，不是已上线渲染器；实现、验收通过后才启用。

## 1. 一次搭建，长期复用
角色动画由唯一 PoseClock/CharacterRig 提供（方向、站/走、phase、世界脚点），任一衣物只消费 pose，不自行移动/计时/碰撞。统一资产注册表读取内容寻址清单，由服务器发已装备 SKU+版本+revision，客户端仅匹配已批准清单；广场本人与远端、PVP左右侧、个人主页预览同一 compositor，商店只读 registry + 服务端报价。购买与装备分别事务化；添加一个 SKU 只增加图/清单/价格与审核记录，不改业务源码。渲染/模型合同发生破坏性变化须升新 rigVersion、双轨兼容并迁移；不能改旧 URL 或已购 SKU 的语义。

截至本次审计：13件展示品中只有4件完整旧整套（男女书院校服、男女云纹汉服；每套1原画+每方向4行走帧，3方向12帧，左镜像），其余9件只有展示图。独立装备层0；新可穿戴原画0；旧全身42资源、30图集120帧已审计，不是分层。新男女全覆盖中性角色15姿态/性别尚未完成；不得把旧原画水平切割冒充胸腿等部件。旧整套首批可作独立全身槽的过渡商品，须真实本人与他人站走、战斗、刷新可用才售；买整套保留未来对应五部件权益，不虚称当前可拆、不重复收费，不买不适配性别的外观。

## 2. 美术模板（固定 rig v1）
|规格|值|
|---|---|
|站姿原稿|1024×1536，脚点(512,1413)|
|站姿运行层|427×640，脚点(213.5,589)，right/up/down独立绘制|
|行走单格|214×320，脚点(107,294)，严格透明同画布|
|行走图集|856×320，横排位序0/1/2/3；right/up/down各一张|
|左向|默认整体镜像，围绕脚点，不镜像文字/姓名板；不对称纹样必须明确 leftAuthored，当前渲染候选不支持独立左帧，默认拒绝上架|
|总姿态|3独立站姿+12走姿=15；身体固定一份，所有层按同姿态/帧序绘制|
|身体基准|男女分别使用批准的全覆盖素衣中性身体；原图参考 base_m.png、base_f.png，不等同新 rig 已批准|
|材质|透明 PNG 或无损 WebP；不可有画布底色、外框、其他身体部件。保存分层母稿、完整透明导出、原始生成/授权证据|

每层每姿态均同脚点与画布，不单独裁边。每个方向/帧从已批准底模记录 headTop、eyeLine、nearEar、farEar、neck、shoulderL/R、spineBack、waist、hipL/R、wristL/R、handL/R、ankleL/R、footL/R；实际坐标表由美术在批准基模测量，禁止凭空填数字。挂点登记偏差1–2px以内，使用合成叠图检查，脚底不能跳动；地面/碰撞盒始终来自角色控制器。已有 walking frame 节奏原样保留，不擅自另设 FPS/速度。左右不对称必须明确禁镜像或新 rig；姓名板文字、徽章、称号独立于角色图像。

## 3. 逻辑槽 vs 绘制层
一件 SKU 可绑定多个前后图层，槽位只能各选一件；覆盖条件由 manifest 声明，而不是写 SKU 专属 if。
|槽|绘制层(z)|挂点/要求|
|---|---|---|
|背饰 backEffect|backEffect -30|spineBack；翅膀/光环/飞剑互斥，纯装饰，禁止额外命中或战斗属性。扩幅428×320是后续能力，v1仅标准画布；超框资源不可卖。|
|发型 hair|hairBack -20 / hairFront 34|headTop+eyeLine；帽子遮挡需独立前后可见标签|
|头 head|headwearBack -18 / headwearFront 36|headTop，冠饰不盖坏眼睛|
|胸 chest|chestBack -12 / chest 20|neck/肩/腰；长袍后摆前摆仍同一槽，不能裁半|
|身体 base|base 0|免费全覆盖、不出售；无内衣裸露展示|
|鞋 shoes|shoes 8|ankle/foot，裤口覆盖|
|腿 legs|legs 10|hip/waist；裤脚覆盖鞋后部|
|手 hands|hands 24|wrist/hand|
|手饰 handOrnament|handOrnament 26|手套/袖口声明 inside/outside 或互斥|
|妆造 makeup|makeup 30|眼线和脸部挂点，不整体替换脸|
|耳饰 earrings|earrings 32|nearEar/farEar；头发遮挡逐侧定义|
|名牌 nameplateCosmetic|非镜像层90|显示区锚在头顶，不烧文字，不遮昵称|
|称号|非镜像层100|服务端授予，外观商店不可售榜单称号|
|灵兽皮肤 petSkin|独立物种 renderer|speciesId+进阶形态匹配，原生动作合同另登记；未有实际原画不出售|

现有候选模块名为 rear/hairstyle/handAccessory/nameplate，映射 backEffect/hair/handOrnament/nameplateCosmetic；现有 compose draw order 只支持单层每槽，未实现前后层遮罩及自主左帧。实施一次 compileAdapter V1→上述 layer 多层逻辑时，须原子验证所有前后层，无此适配不能把模板标记“可售”。耳饰、妆造、背饰按位置可只使用标准透明画布；未来扩画布须升级新的 rig/renderer 兼容。冲突用兼容标签 + 排斥规则 + 显式遮罩，不静默替用户卸件。必需衣物层缺失或校验失败就回退完整已批准 legacy look（默认素衣），绝不显示半身/裸层。不因回退扣钱、改库存。

## 4. 一次接入后新增商品流程
1. 美工复制 item-template.json，填稳定 SKU、中文名、槽、适配性别、rig 版本、权利来源及 15 姿态。以对应 base landmark 表和固定 phase 作图。每个视角同场景主体比例；先 1 套男女素衣基模验收，然后按头胸腿鞋手分件，再发型和配饰。
2. 保存商品独立原画（商店单击选中、双击原画预览；不触发购买）、图集及原稿；文件名带内容摘要，不能覆盖原商品。manifest 记录 path/sha256/bytes/尺寸/每格 alpha bbox/anchor；禁止绝对路径、外域、URL 查询、私人原画。素材必须真实文件，不可用预览占位、旧静态图充当动画。
3. 离线 validator（本目录 validate_item.py）验证 JSON、路径、文件哈希/尺寸/alpha 标志、15姿态元数据及价目；本 validator 不做真实像素透明/挂点测量或视觉质量判断，浏览器/美术复核不可省。清单未填完默认 blocked。
4. 维护数据 registry（SKU→兼容 rig/model、asset manifest sha、slot、goods kind、状态、权利）；同批物品版本不可复用；商品可读从 registry 生成，详情展示真实美术状态。只加载当前装备的方向和 phase，不预载整个商城。合成缓存 key=(rig,model,sku versions,direction,phase,revision)，LRU，单 RAF。避免重复资源，低配降特效帧而不降动作。建议每套每方向压缩≤180KB，背饰每方向≤160KB；预算超限须并发实测。
5. 先上传 immutable 文件并逐字节 GET SHA，提供旧 registry 存档。候选 registry 安装时先校验 ყველა SKU 完整资源和模块能力，失败不得激活。先客户端理解新清单，再切只读展示，再真 Edge 购买/装备实测通过后原子切 sale policy。旧客户端见新 SKU 时用已批准完整 fallback，并拒绝它购买；刷新可识别新版本。回滚只切旧 registry/sale policy，保留已售资源、拥有与收据，禁止删除/全量重写余额。

## 5. 商城数据与账本
Fei批准2026-12-27 23:15：六/七年级头、鞋、手5/3；胸、腿10/6；五件合35/21，整套28/17。已拥有的部件不收费；整套余价= min(未拥有原价之和, ceil(未拥有原价之和×套价/全原价))；五件都拥有不收费不重复发放。比如G6已拥有头5，未有30，购买余价ceil(30×28/35)=24。附加耳饰、发饰和高档套等未批准价格，须单独确认，不自动当作普通头价。旧整套如批准上架，购买只绑定相容性别的完整外观，对应 5 组件全部完成后一次原子发权益，记录 legacyMap 与版本不可变，不重扣。不得提前生成“已获得未完成商品”以误导。
权威使用现有 student session、年级、qa_subject stones 和课程游戏门禁；服务器校验 model/拥有/物种/兼容、当前报价签名与 expiry/revision。扣费、授予、收据同事务，idempotencyKey 同请求重放返同收据；跨商品重用 key 拒绝；并发余额检查；equip 仅允许本人拥有且相容的 SKU、expectedRevision 防重写，不扣费，刷新恢复。无战斗加成、无真实货币、无学币、无课堂奖励变更；教师原角色/私有资源保持，不公开。购买只在实际可穿戴而非展示状态开关为 true。

## 6. 上架前硬门槛（自动 + 人工）
- [ ] 真实透明原图持久文件、来源许可、模型/层方向和位序匹配；每格 alpha128 bbox 与脚点/挂点；视觉检查不出现白底、剪裁、穿模、复制帧、镜像文字、奇怪裸层。
- [ ] 无损静态/图集 decode、尺寸、hash exact；坏哈希、跨域、路径穿越、漏任一姿态、禁鏡像左帧拒绝；实际正版回退不显示半衣。
- [ ] 同一件单独穿、混搭五部件；头发帽、耳饰、袖口手饰、裤鞋、长袍前后、背饰互斥、称号独立；左右/上下/站走相位；移动转向脚点/ hitbox/速度/战斗数值均不动。
- [ ] Windows 真 Edge 自己与两客户端广场远端真实4方向、个人主页、PVP两侧/战斗姿态；手机视口和真实手机分开记录；弱网/资源丢失回退；25客户端并发冷启动/缓存；0异常/CSP/缺资源。当前现有34项是候选模拟，不是以上真验收。
- [ ] 两年级报价/不够钱/重复点击双击不扣/收据幂等/交叉身份拒绝/关店/教师与校园门禁/旧套迁移/刷新后已穿，正式仅合成用户验收；真实用户不做试购扣款。
- [ ] 公网静态字节校验、正式访问权限/数据库身份/业务版本钉住；记录版本、manifest SHA、候选路径及回滚，灰度只读预览。不通过任何项，置“待开放”。

## 7. 美术任务发包格式
给画师：SKU与槽位、适配底模（附已批准15姿态透明底模和逐帧挂点表）、同风格参考原画、遮挡/镜像要求、独立商品原画、完整图层 atlas/idle、分层原稿和来源说明。交付目录 `sku/model/layer/{idle-right,idle-up,idle-down,walk-right,walk-up,walk-down}.png|webp` 和 item.json、sha 文件。不得上传未获批准教师私有原画。验收以实际走路和远端头像渲染为准，只有画面预览无持久文件不算交付。

参照：角色模块化候选-20261227/MODULAR-AVATAR-CONTRACT.json；modular-wardrobe-native-20261227 下三个候选模块和34项回执；当前 SKU 真实验证由美工审计交付。此指南与机器模板为拟统一标准，尚未宣称正式注册表自动接入完成。


## 10. Agent 快速开工（可复制）

先读统一索引与本规范，再取正式 rig 对应的基础图、动作切片及真实锚点。不得凭空画新的基础动作，不得改旧 SKU。

~~~powershell
# 在规范目录中执行，创建新商品草稿
Copy-Item item-template.json -Destination new-item.json
# 编辑 new-item.json，提供经验收的新资源及真实 SHA，属性价格/权限按政策填入
python validate_item.py new-item.json
# BLOCKED = 禁止上架；STRUCTURAL_PASS_VISUAL_AND_EDGE_REQUIRED = 仅结构验收
~~~

新商品逐项工单：SKU/类型/适配角色→美术稿和源文件→15姿态/模型→透明叠层与锚点→哈希和清单→结构校验→真实 Edge 角色与远端同步/PVP/刷新和移动触控→报价/购买/扣费幂等→无缓存串版→版本与回滚记录。验证失败回到相应工序，不替换基础模型救急。


## P0 neutral art and pose-axis candidate (2026-12-28)

Read [P0 original-art persistence and pose-axis workflow](work-queue-v1/P0-NEUTRAL-ART-AXIS-WORKFLOW.md) and [evidence hashes](work-queue-v1/P0-NEUTRAL-ART-AXIS-PROOF.json) before commissioning apparel layers. Base-only renderer compatibility passed, but landmark approval and sale eligibility remain false.
