# GACHA-05 六灵卡面与去特效版本 · 2026-12-04

用户最新要求覆盖上一轮出金演出：保留已认可的白虎卡面，移除出金特效与音效，补齐另外三象及阴阳二鱼，恢复主页动态视频的可见度。

## 实际交付

- 新增青龙、朱雀、玄武、阴鱼、阳鱼五张印刷式全景卡面，沿用白虎银金云纹边框和山水构图。玄武为黑曜石黑金、青色高光；阴鱼黑金、阳鱼白金。每张768×1280 WebP、250000字节以内，尺寸/源图标识/质量/SHA见assets.json。
- 原始生成PNG保留于本机 C:/Users/15902/.codex/generated_images/01a1d265-5701-7561-aa70-f6f5bcbc7e88；仓库交付运行用WebP。prepare-cards.cjs为本机加工记录，依赖本机sharp及源目录；不会在构建时执行。
- 卡图不烘焙名称和品阶，SpiritCard继续读取中央配置与实际回执。只增加卡面，不更改public/pets成长形态或将候选图冒充正式素材。
- 已删除金裂、爪痕、冲击、粒子、箔光、倾斜跟随及WebAudio。开包直接排好卡背，不再滑入缩放旋转；点击后保留500ms基础翻面，高阶静态大卡可立即关闭。十连使用同一权威回执，未开启卡背保持原位。
- GameLobby原视频正常播放，但过厚白色遮罩将动态盖淡。已降低中央遮罩、明确背景0/装饰1/内容2层级；保留原视频、海报与人物宠物构图；提供自动播放被拒绝时的播放按钮。

## 验证

34文件418测试通过，vue-tsc零错；Vite构建及verify-build通过。CSS244.8KB告警保留。

verify-browser.cjs在Edge1440/390实测六张卡解码、标签不重叠、无横向溢出、无特效节点及AudioContext。真实请求127.0.0.1内存SIM，未拦截API。关闭CSS动画后，两张相隔1.2秒截图的中央区域变化率约55%/47%，原生视频时间同步推进，证明视频在最终合成画面中可见。截图与browser-checks.json在本目录。

verify-pack-regression.cjs使用明确模拟API拦截，桌面/手机两档验证十张卡背、无提前揭晓、普通翻面/高阶静态查看、返回后剩余卡不变、十张全部打开、只提交一次、焦点与滚动恢复。pack-checks.json保存结果。该回归不等于真实后端交易验收。

本机codex.exe已独立只读审查，首轮指出残留发牌动画P2；已删除动画及等待，最终独立复验确认P2关闭、无新增P1/P2（静态检查，未独立运行浏览器或测试）。审查原文codex-review*.txt，JSONL是工具记录；交付方浏览器实测与独立静态审核分别记录。

原媒体SHA256不变：
- 视频23cfe48d82c6ec25f9825c2a2688aafc80093d85218894a871d31761cda87ea3
- 海报f7d2da759f0b97591d200dcb87ac58f45c68f6237d8e921ed92893c45d0057aa

## GitHub动效指南

通过skill-installer安装GSAP官方仓库 https://github.com/greensock/gsap-skills 的gsap-core、gsap-timeline、gsap-frameworks、gsap-performance至本机 C:/Users/15902/.codex/skills。下一轮会话可使用；本轮没有安装GSAP运行依赖或恢复任何出金特效。后续若重做，先做少量可评审演示，再接入。

## 交接与限制

工作区D:/工作/pet-garden-gpt-gacha，分支ui/gpt-ink-gacha-20261203，本批差异基线490007a。跨页面仅用户要求的GameLobby与水墨样式；不修改API、认证、概率、seeds、后端、包依赖、真实名单或生产配置。

本机预览：六卡面 /pet-garden/docs/art/ink-gacha-20261203/card-suite-20261204/gallery.html；模拟抽卡 /pet-garden/docs/art/ink-gacha-20261203/preview.html；主页 /pet-garden/lobby?preview=1，端口3173。

生产未更新。整合分支含未上线QD18协议，不能把本机整份dist直接覆盖生产。以本目录为现行版本，cinematic/pack-revision旧图和检查仅保留历史。
