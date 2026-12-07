# 后端发布器 v2 安全验证（2026-12-07，服务器实跑）

## 正向：正常发布
```
== 校验归档 ==
== 非特权解包 ==
== SHA256 清单校验 ==
清单校验通过：80 个文件
== 备份 == /opt/backup-20261207-153832
== 重启 == 检测到 PM2 应用 pet-garden-api，使用 pm2 restart
health: 200
listen: *:3002 users:(("node /opt/pet-g...",pid=125378))
version-sha: 41e74e1b39cd29ed29373b1bfdab1548482f4e0b547ad011920d897a4dfb0091
```

## 反向：恶意/异常包全部被拒（exit code 非零）

| 用例 | 内容 | 结果 |
|---|---|---|
| bad-traversal | 含 `../evil.txt` | exit 2「归档包含绝对路径或 ..」 |
| bad-absolute | 含 `/etc/passwd` | exit 2（同上） |
| bad-symlink | 含符号链接 → `/etc/passwd` | exit 2「包含非普通文件」 |
| bad-db | 含 `server/pet-garden.db` | exit 2「包含禁用文件（db/env/key/node_modules）」 |
| bad-node | 含 `server/node_modules/x.js` | exit 2（同上） |
| 清单篡改 | 清单 hash 与文件不符 | exit 4「SHA256 清单校验」失败 |

## 失败回滚实测

首次发布时健康检查返回 000（node 未能启动），脚本自动回滚代码并以非零退出：
```
健康检查失败（000），回滚代码（不回滚数据库）
```
（原因：安装时误删 node_modules，已改为覆盖式安装并保留 node_modules/db。）

## 并发锁

`flock -n` 独占；发现并修复了子进程继承锁 fd 的问题（启动 node 前 `exec 9>&-`），
否则旧 node 会永久占锁导致后续发布全部 exit 3。

## 进程管理方式核实

服务器 3002 由 **PM2 应用 `pet-garden-api`** 管理（`pm2 list` 可查，restarts>0），
不再是 nohup；v2 脚本优先 `pm2 restart pet-garden-api --update-env` 并校验新 pid 与 health。