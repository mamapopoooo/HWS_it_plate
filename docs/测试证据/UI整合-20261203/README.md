# Codex UI整合实测（2026-12-03）

代码为b8ab227合入GPT-UI固定85ee2c8后的整合工作区；截图和结果由Codex本轮重新执行产生，不复用交付方截图冒充本次实测。

- Node22：32文件413测试、vue-tsc、Vite构建、verify-build通过；16/16页面分包，CSS239.7KB告警。
- Edge视觉：交付docs/art/ink-ui-20261203/verify-ui.cjs仅调整服务到127.0.0.1:4277、输出目录与两张测量图片的绝对路径，18项通过。所有XHR/fetch在浏览器拦截，SIM账号与名单。visual-checks.json是本次原始结果；保留三张代表截图并已查看。
- 像素测量：1440时宠物后脚比角色前1.732421875px，390时2.966796875px。此为当前素衣女+白虎form4的测量，不宣称所有角色套装均一致。
- 模拟业务：scripts/qa/verify-mock-trial.cjs在新临时SQLite及独立3197/4197端口真实运行四组流程，mock-trial-result.json为本次结果。真实本地认证/API与模拟宠物缺图夹具边界沿用该脚本说明；不连接生产，不读取真实名单。
- 白虎prepare-lobby-pet.cjs --verify-only实际复现通过，SHA与lobby-pet.json相符；原视频及海报无diff。

本轮独立服务/浏览器按自身句柄关闭。未部署生产、未导入真实名单，未等待或冒认尚未上传的UI独立复审报告。GA07原报告及22/2选择清单另见docs/art/growth-20261203，不等于正式资源已接入。
