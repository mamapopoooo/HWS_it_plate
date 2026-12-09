# 服务器部署与权限（墨境 / hw-platform）

> 目标：让任何一位 Agent（尤其 Codex）**不改本机环境也能直接把站点更新上线**。
> 本文只写流程与命令；密钥以加密形式存放，见 §3。

---

## 1. 线上环境

| 项 | 值 |
|---|---|
| 域名 | `http://sherryworkspace.cn`（= `110.40.142.247`） |
| 前端站点 | `http://sherryworkspace.cn/pet-garden/` |
| 后端 API | `http://sherryworkspace.cn/api/` → 反代 `127.0.0.1:3002` |
| 前端目录 | `/var/www/hw-platform/pet-garden`（nginx root `/var/www/hw-platform`） |
| 后端目录 | `/opt/pet-garden-server`（`node index.js`，SQLite `pet-garden.db`） |
| 入口页 | `/var/www/hw-platform/pet.html`、`assets/js/config.js` |
| 管理员账号 | `admin`（口令由用户保管，不在仓库记录） |
| nginx 配置 | `/etc/nginx/sites-available/hw-platform` |

### 权限模型（2026-11-26 起）

| 账号 | 权限 | 用途 |
|---|---|---|
| `ubuntu` + `hw_server_key` | **全权 sudo** | 运维：后端、数据库、nginx、系统服务（DSH 持有） |
| `site-deploy` + `site-deploy-20261126` | **仅前端目录可写**（`www-data` 组成员 + 目录 setgid），**无 sudo** | 日常前端发布（Codex 可用） |

`site-deploy` 只能改 `/var/www/hw-platform/pet-garden/` 里的静态文件，
**不能**碰后端、数据库、nginx、其他站点目录。密钥泄露的最坏后果是"网站被改版"，不是"服务器被接管"。

---

## 2. 发布前端（标准流程）

### 2.1 Linux / macOS / WSL / Codex 环境

```bash
# 1) 解密私钥（口令单独保管，见 §3）
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in deploy/keys/site-deploy-20261126.key.enc \
  -out ~/.ssh/site_deploy_20261126 -pass pass:<口令>
chmod 600 ~/.ssh/site_deploy_20261126

# 2) 构建 + 发布（自动备份 + 校验）
bash deploy/deploy-web.sh

# 只发布已构建好的 dist：
bash deploy/deploy-web.sh --no-build
```

### 2.2 Windows PowerShell

```powershell
powershell -ExecutionPolicy Bypass -File deploy\deploy-web.ps1
```

### 2.3 脚本做了什么

1. `node node_modules/vite/bin/vite.js build`（可跳过）
2. 删除 `dist/art-review`（候选图不进正式包）
3. 打包 → `scp` 到服务器 `/tmp`
4. 服务器侧：`tar -czf ~/backups/web-<时间戳>.tgz` 备份当前站点
5. 清理 `assets/` 后解包新构建（`index.html` 为 no-cache，不会白屏）
6. 线上校验：`index.html` 200、引用的 assets 全部 200

### 2.4 回滚

```bash
ssh -i ~/.ssh/site_deploy_20261126 site-deploy@110.40.142.247 \
  "ls ~/backups"                        # 找到要回滚的包
ssh -i ~/.ssh/site_deploy_20261126 site-deploy@110.40.142.247 \
  "tar -xzf ~/backups/web-<时间戳>.tgz -C /var/www/hw-platform && echo 已回滚"
```

> 前端目录内有 `pet-garden.old`（上一次切换前的整站副本），由 DSH 的运维账号维护。

---

## 3. 密钥（加密存放，禁止明文入库）

仓库是 **public**，所以私钥只以 AES-256 加密形式提交：

| 文件 | 说明 |
|---|---|
| `deploy/keys/site-deploy-20261126.pub` | 公钥，可公开 |
| `deploy/keys/site-deploy-20261126.key.enc` | 私钥密文（openssl AES-256-CBC + PBKDF2 20 万轮） |

- **口令不写在仓库里**，由用户单独保管并转交需要部署的 Agent
- 解密命令见 §2.1
- 若密文或口令外泄：在服务器上删掉 `site-deploy` 的 `authorized_keys` 行即可立即失效，
  然后重新生成密钥对（`ssh-keygen -t ed25519 -f new_key`），把公钥追加到
  `/home/site-deploy/.ssh/authorized_keys`

---

## 4. 后端发布（仅 DSH 运维账号）

后端需要 sudo，`site-deploy` 无权执行。流程：

```bash
# 备份代码与数据库
sudo tar -czf /opt/backup-$(date +%Y%m%d-%H%M%S)/server-code.tgz -C /opt pet-garden-server --exclude=node_modules
sudo cp /opt/pet-garden-server/pet-garden.db /opt/backup-.../pet-garden.db

# 覆盖代码（保留 node_modules 与 db）
sudo cp -r /tmp/server/. /opt/pet-garden-server/

# 重启（当前为 nohup 方式）
sudo pkill -f '/opt/pet-garden-server/index.js'
cd /opt/pet-garden-server && sudo -u ubuntu nohup node index.js > server.log 2>&1 &
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3002/api/health
```

> 后端启动会自动跑增量迁移（`CREATE`/`ADD COLUMN` 为主）。库结构备份必须与代码备份同批保存。

---

## 5. 2026-11-16 首次上线记录（补 Codex 追问）

| 项 | 内容 |
|---|---|
| 授权来源 | 用户在会话中要求「把通过 pet.html 进入的后续页面更新掉」 |
| 部署提交 | 前端 `27838b3`（本仓库 dev-dsh），后端同一提交的 `server/` |
| 备份 | `/opt/backup-20261116-183621/{server-code.tgz, pet-garden.db, web.tgz}` |
| schema | 启动时自动增量迁移；`user_version=0`，表数 49（迁移以表结构判断，不依赖版本号） |
| 回滚验证 | 前端：`pet-garden.old` 与 `backups/web-*.tgz` 可直接覆盖；后端：还原 `server-code.tgz` + `pet-garden.db` 后重启 |
| 遗留风险 | 线上管理员口令仍为默认值，需尽快修改 |


---

## 6. 受限后端发布通道（2026-12-07 起）

前端用 `site-deploy` 账号；后端不再需要 root 密钥，改为**受限 sudo 脚本**：

| 项 | 值 |
|---|---|
| 服务器脚本 | `/usr/local/bin/pg-deploy-backend`（root:root 755） |
| sudoers | `/etc/sudoers.d/pg-deploy-backend`：`site-deploy ALL=(root) NOPASSWD: /usr/local/bin/pg-deploy-backend` |
| 上传位置 | `site-deploy@服务器:~/pg-deploy-server.tgz` + 可选 `~/pg-deploy-seeds.tgz` |
| 客户端命令 | `bash deploy/deploy-backend.sh` |

脚本行为：备份 `/opt/backup-<时间戳>`（代码 + db）→ 覆盖 `/opt/pet-garden-server` →
同步 `/opt/docs/seeds`（若给了 seeds 包）→ 重启 3002 → `/api/health` 校验。

### 为什么这样设计

- 仓库是 public，**不能放 root 私钥**
- `site-deploy` 只被授权执行这一个脚本，无法任意改后端文件、改 sudoers 或碰其他目录
- 需要回滚时：`/opt/backup-<时间戳>/server.bak` + `pet-garden.db` 直接覆盖回去再重启

### 轮换/撤销

`sudo rm /etc/sudoers.d/pg-deploy-backend` 即可立刻收回后端发布权限，前端权限不受影响。


---

## 7. 后端发布器 v3（2026-12-08 加固）

服务器脚本 `/usr/local/bin/pg-deploy-backend`（当前 SHA `cdba240f…`），客户端 `deploy/deploy-backend.sh`。

| 机制 | 说明 |
|---|---|
| 不可变快照 | 上传包与清单立即复制到 root 独占 `mktemp -d`（755/644，root 所有），验证与解包都用同一份字节 |
| 归档校验 | 拒绝绝对路径 / `..` / 符号链接·设备 / `*.db`·`.env`·`*.key`·`node_modules` / 顶层非 `server/`、`seeds/` |
| 非特权解包 | `su -s /bin/sh site-deploy` 解到独占目录 |
| SHA 清单门禁 | 安装后、重启后各比对一次逐文件 SHA；不一致 → 回滚并退出非零 |
| 逐文件回滚 | 只备份/恢复清单内文件；**不删 APP 整树，不动 db/WAL/SHM/node_modules** |
| 持锁到结束 | `flock` 由父进程持有；仅启动子服务的子 shell 关闭继承 FD；并发发布第二个 exit 3 |
| 重启方式 | 检测 PM2 应用 `pet-garden-api`（校验 cwd/脚本归属）→ `pm2 restart`；否则按 pid+cmdline 精确 kill 后 nohup |
| 失败处理 | health/pid/SHA 任一失败 → restore_files + 重启 + exit 6/7/8 |

### 前端发布（v3）

- 备份失败（tar 非零或空包）→ **中止**，不删线上 assets
- 新资产先落 `assets.new` 校验，旧 assets 改名 `assets.old-<stamp>` 保留最近 2 份
- `index.html` 与 `gacha/index.html` 用 tmp+mv 原子切换
- 校验：主入口资源 200、深链接 JS 与主入口一致、JS content-type 含 javascript、API 200

### 撤销

`sudo rm /etc/sudoers.d/pg-deploy-backend` 立即收回后端发布权限（前端权限不受影响）。


---

## 8. 服务端发布器源码（已入仓）

| 项 | 位置 |
|---|---|
| 服务端 runner | `deploy/server/pg-deploy-backend`（安装到 `/usr/local/bin/pg-deploy-backend`） |
| sudoers | `site-deploy ALL=(root) NOPASSWD: /usr/local/bin/pg-deploy-backend` |
| 客户端封装 | `deploy/deploy-backend.sh`（生成 SHA 清单 + 上传 + 调用） |
| 对照说明 | `docs/构建反馈区/DSH/发布器v3对照-20261209.md` |

安装（需要 root 一次性）：

```bash
sudo install -o root -g root -m 755 deploy/server/pg-deploy-backend /usr/local/bin/pg-deploy-backend
echo 'site-deploy ALL=(root) NOPASSWD: /usr/local/bin/pg-deploy-backend' | sudo tee /etc/sudoers.d/pg-deploy-backend
sudo chmod 440 /etc/sudoers.d/pg-deploy-backend
```

> 注意：入仓副本用于审计/复现，**线上以此文件为准时请核对 SHA**（当前 `52c20547…`）。
