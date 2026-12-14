# Windows 发布证据交接

本页记录证据，不授予试点或正式上线权限。只在 Windows 隔离环境使用合成数据。正式入口默认关闭；没有目标、权限及最终批准时，结论始终是 **NO-GO**。

## 1. 机器验证：关闭态候选

| 核验项 | 已有命令或说明 |
| --- | --- |
| 源提交与产物固定 | [生产输入比较](../scripts/qa/verify-windows-production-inputs.mjs)：传入已验与待验的完整 Git SHA。若生产输入不同，重新构建并校验清单，不能沿用旧包结果。 |
| Windows 完整回归 | [候选验收脚本](../scripts/qa/verify-mojing-windows-candidate.mjs)：先用 `--list` 查看项目；隔离时用 `--full`。工作区不干净时，不把结果归给固定提交。 |
| 正式包没有测试入口 | [物理包隔离检查](../scripts/qa/verify-six-human-release-isolation.mjs)和 [PvE 试点页检查](../scripts/qa/verify-pve-trial-profile.edge.mjs)：正式入口不误删，已知试玩路由、可见入口和资源不随默认包启用。 |
| 最小授权与即时撤销 | [班级授权 SQLite 验收](../scripts/qa/verify-class-status-grants.mjs)、[班级页 Edge 验收](../scripts/qa/verify-class-status-ux.edge.mjs)及[教师短期凭证验收](../scripts/qa/study-coins/study-teacher-read.edge.mjs)：只看明确托管的班，不透出名单细节；撤权、调班和失效都要复验。 |
| 切换、撤回和签名 | [物理包切换检查](../scripts/qa/verify-windows-unified-gate.mjs)及[回退记录](mojing-windows-trial-rollback.md)只证明已测试的包与范围。另记录该候选隔离环境的合成签名证据：缺配置拒启动、同配置重启、新旧会话切换、回退代码后旧会话仍拒绝。不能从健康检查推断签名已经验收。 |

机器摘要示例（仅示意格式，不代表本次执行或授权；用实测的完整摘要替换示例值）：

```json
{
  "sourceSha": "0000000000000000000000000000000000000000",
  "manifestSha256": "0000000000000000000000000000000000000000000000000000000000000000",
  "isolatedSigningOverlay": false,
  "windowsChecksPassed": false,
  "defaultEntryClosed": false,
  "scopedIdentityChecked": false,
  "syntheticSigningAndRollbackChecked": false,
  "launchAuthorized": false
}
```

记录只含完整提交号、清单摘要和布尔结果，不收录账号、密钥、配置、地址或本机路径。即使所有测试通过，本页和测试脚本也不写入授权或部署状态。隔离签名叠加的结果不归到原样公开包；旧候选的证据不归到新包。

## 2. 人工批准：限定身份试点

依据[独立阵容页试点说明](mojing-pve-platform-trial-profile.md)，由负责人签字确认：指定 Windows 设备与参与者、验证范围、合成或批准的数据边界、撤权和立即停止的负责人。先发独立最小权限身份并核对回收，再决定是否给允许名单开放试点。试点期间默认正式入口仍关闭，不发正式奖励。默认仍只做本人 Windows 同机双窗口验收；另行获得真实设备试点授权后，才记录相应设备验收和异常处理。不把同机双窗口或合成账当成真实设备与正式账验证。

## 3. 人工批准：正式放行

在[Windows 发布清单](mojing-windows-release-checklist.md)单独签认发布目标、正式身份范围、签名切换及旧会话废止、回退仍保留新签名配置、人工验收结果、真实数据和结算政策、最终启用批准。任何一项未确认，保持 **NO-GO**；不能用试点批准替代正式批准。
