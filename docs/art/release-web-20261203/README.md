# 改版前端发布 / 2026-12-03

用户本轮明确授权「上线改版网页」，本次允许前端发布；不扩大为后端、数据库、真实名单导入或积分协议升级。

## 版本与范围

独立工作区 `D:\工作\pet-garden-gpt-web-release`，分支 `release/gpt-ink-ui-only-20261203`。线上公开发布回执声明源f4a5e06、DSH部署a4081eb；实际线上TeacherDesk块不含stableIdentity、expectedTeacherId或capabilities。最新整合2cb2dc1则包含尚未获准上线的QD18联动，不能为更新外观顺带替换积分协议。

因此本次以线上部署源 `a4081ebdb2dd6c74faeafec0a1153b830a3aee2b` 为业务基线，叠加已审核的555d1ba界面。Login/Hud/Dock/Main只有已审UI差异；GameLobby为已审角色主体/脚边小宠及正确formImage取图；所有v3页面只替换style块。API、store、router、utils、server、seeds、TeacherDesk及依赖清单与线上基线逐文件无差异，打包前脚本强制校验。此发布分支只作为前端发布来源，不整分支倒灌最新整合分支。

线上与本地base_f.png、lobby.mp4、lobby.jpg SHA均一致。发布包只含新hash assets、index.html、白虎form4及非敏感发布回执，不覆盖其他正式素材、背景视频或海报，不发送art-review原稿/候选、文档、密钥。

## 校验

本机独立Node22依赖，类型0错、29文件392测试通过；构建/产物16/16分包通过，CSS242.5KB既有体积告警保留。此392为线上业务基线的实际测试数，不能冒称最新整合413项。本工作区3171端口Edge重跑18项SIM隔离视觉检查通过，包含原视频播放、1440/390布局和人物鞋部换装点击；后脚前移1.73/2.97px。证据为本目录截图和checks.json。

## 发布与回滚

使用既有受限账号site-deploy，无sudo。私钥在仓库外的用户.ssh目录，由用户云控制台追加本机公钥后实际连接成功；无私钥内容或口令进入文件与日志。

发布前入口SHA：`e4cada3ad762b10df024bc7a5e7b72c0f66412d72f3f85ecdd3d347f714570eb`。发布脚本先检查webroot真实路径、获取发布锁、核入口未变、核上传包SHA，再备份并检查tar目录；复制新资源时不覆盖已有hash文件，逐项SHA匹配才继续，第二次核入口未被并发修改，最后原子替换index。固定图片仅本批白虎form4。备份必须成功才继续，失败不跳过。

回滚应解包备份到独立暂存目录，仅恢复旧入口所需内容，先恢复资源、最后替换index；不直接tar覆盖生产目录，不删旧hash资源。实际备份路径及上线验证结果在发布完成后追加。未访问真实名单/生产数据库，未重启后端或改nginx。

## 实际上线结果

2026-12-03 已上线 http://sherryworkspace.cn/pet-garden/ ，发布代码0d0b8a9；公开回执 releases/ink-ui-20261203-0d0b8a9.json。最终入口SHA256为 e44105c6ef641328de0e49d05cdfdc544ef6cea924c821c6d63cde6c347a9485。

备份 /home/site-deploy/backups/web-20261203-222911.tgz 已检查非空且tar目录可读，未实际演练回滚。线上91个清单文件逐项HTTP下载SHA一致，3个旧入口依赖资源保留200，API健康ok，原视频/海报SHA不变。详情见live-http-checks.json与package-manifest.json。

真实公开站点的JS/CSS/图片/视频通过Edge桌面1440和手机390运行18项检查，errors为空；保留原视频并确认播放时间前进，角色主体、右前小宠、脚底空间及鞋部点击通过。浏览器业务XHR/fetch全部用SIM夹具隔离，未验证真实账号登录或生产积分写入；live/截图为模拟数据画面，不代表生产名单。
