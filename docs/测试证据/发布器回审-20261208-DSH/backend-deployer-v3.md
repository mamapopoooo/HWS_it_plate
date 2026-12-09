# 后端发布器 v3 回审证据（2026-12-08）

服务端脚本：`/usr/local/bin/pg-deploy-backend`
SHA256：`cdba240f0b9844b148f9f32c1615b3c060004372340f2b30c8005a509dcda81d`

## 一、对 Codex 四条 P1 的落实

| # | 问题 | 落实 |
|---|---|---|
| 1 | 回滚覆盖数据库 | 改为**按清单逐文件备份/恢复**；安装与回滚都不删除 APP 整树，不触碰 db/WAL/SHM/node_modules；seeds 同样按清单备份/恢复 |
| 2 | 锁提前释放 | 父进程**持锁到验证/回滚结束**；仅在启动子服务的子 shell 内 `exec 9>&-`；安装/重启失败统一走 restore + restart |
| 3 | 版本门禁 | 安装后、重启后各做一次**逐文件 SHA 比对**（与不可变快照的清单一致）；重启只对 3002，且校验 PM2 应用含 `pet-garden-server/index.js`；输入包与清单先复制进 root 独占快照目录（755/644，root 拥有），验证与解包都用同一快照 |
| 4 | 前端备份/切换 | 备份失败即中止（无 `|| true`）；新资产先落 `assets.new` 并校验；旧 assets 改名保留；`index.html` 与 `gacha/index.html` 用 tmp+mv 原子切换 |

## 二、正向：最小非酋包发布（仅两文件）

包内容与 Codex `title-package.json` 完全一致：

| 文件 | 目标 SHA（安装后实测一致） |
|---|---|
| `server/utils/titles.js` | `04a613ae40455d5b4e91e579dc400ef1ca5c48d1089af8293dc8891bf3f9732e` |
| `seeds/titles.json` | `78a8705f79f98c4342c877c1f5e3fc524fbdf15012a022a639fd051ff66ff7bd` |

执行输出（节选）：

```
snapshot: /tmp/pg-snap.XXXX
== validate archive ==
manifest entries: 2
== extract (as site-deploy) ==
manifest verify OK
== install (per-file) ==
== install SHA gate ==
install SHA gate OK
== restart ==
restart via pm2 pet-garden-api
health=200 old_pid=125378 new_pid=503503
== post-restart SHA gate ==
backup: /opt/backup-20261208-171839
OK
```

线上行为（未真实抽卡、未造达成记录）：

```
非酋: {"enabled":true,"unlocked":false,"require":"ach_gacha_pity60"}
未达成时佩戴 → 403
```

## 三、反向：恶意/异常包拒绝（exit code 非零）

| 用例 | 结果 |
|---|---|
| `../` 路径穿越 | exit 2 |
| 绝对路径 | exit 2 |
| 符号链接 | exit 2 |
| 含 `*.db` | exit 2 |
| 含 `node_modules` | exit 2 |
| 清单 SHA 与文件不符 | exit 4 |

## 四、失败回滚（保留数据库新数据）

1. 部署前向生产库插入标记行 `game_points_records.reason='deploy-rollback-marker'`（1 行）
2. 发布一个 `titles.js` 语法错误的包（其余 SHA 正确）
3. 结果：

```
== restart ==
restart via pm2 pet-garden-api
health=000 old_pid=503503 new_pid=none
FAIL health/pid gate -> rollback code
== restoring code files only (db untouched) ==
restart via pm2 pet-garden-api
EXIT=6
```

4. 回滚后核对：

```
health: 200
titles.js: 04a613...
pid: 508869
marker rows still present: 1     ← 数据库未被回滚
```

## 五、并发发布

同时发起两次发布：

```
EXIT0   （先拿到锁的一方正常完成）
EXIT3   （另一方 "busy: another publish is running"）
```

## 六、前端发布

新脚本 6 步，实测输出：

```
backup: ~/backups/web-20261208-173223.tgz
200  /pet-garden/assets/index-CmIzU5wi.js
200  /pet-garden/assets/index-CYD_bLy3.css
deep link ok: index-CmIzU5wi.js
js content-type: application/javascript
200  /api/health
```

- 备份失败（tar 非零/空包）→ 直接中止，不进入切换
- 旧 assets 保留为 `assets.old-<stamp>`（保留最近 2 份），旧会话仍可用
- 权限边界未变：`site-deploy` 仅能调用该脚本；`db`、名单、余额、权限均未改动
## 七、v3.1 补充（2026-12-09 自查追加）

自查发现两处 v3 仍不够稳，已修并重装：

| 项 | 问题 | 修复 |
|---|---|---|
| 安装中途失败 | 逐文件 `cp` 循环若中途失败（磁盘满/权限），`set -e` 直接退出，可能留下半安装 | 安装封装成 `install_files()`，失败即 `restore_files` + `exit 9` |
| 临时目录残留 | 无 `trap` 清理，历次发布在 `/tmp` 留下 18 个 `pg-snap.*`/`pg-ext.*` | 增加 `trap 'rm -rf "$SNAP" "$EXT"' EXIT`，实测发布后残留 0 |

- 部署器 SHA256：`52c2054700a46f39fe6e1404903e40336cb935ad7621bf54c29b49f6a58e7906`
- 重装后重发最小非酋包：`EXIT=0`，`health=200`，新 pid `728247`，备份 `/opt/backup-20261209-084400`
- 临时目录残留：`0`
