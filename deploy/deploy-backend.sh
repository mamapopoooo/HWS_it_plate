#!/usr/bin/env bash
#
# 墨境后端发布脚本（用受限账号 site-deploy + 受限 sudo，无需 root 密钥）
#
# 前提（服务器一次性配置，已由 DSH 完成）：
#   - /usr/local/bin/pg-deploy-backend（root:root 755）
#   - /etc/sudoers.d/pg-deploy-backend：
#       site-deploy ALL=(root) NOPASSWD: /usr/local/bin/pg-deploy-backend
#
# 用法（仓库根目录）：
#   bash deploy/deploy-backend.sh            # 打包 server + seeds 并发布
#
# 行为：上传到 site-deploy 家目录 → sudo 调用受限脚本 →
#       备份 /opt/backup-<时间戳>（代码 + db）→ 覆盖代码/种子 → 重启 3002 → health 校验
set -euo pipefail

HOST="site-deploy@110.40.142.247"
KEY="${DEPLOY_KEY:-$HOME/.ssh/site_deploy_20261126}"
SSH="ssh -i $KEY -o BatchMode=yes -o ConnectTimeout=15 $HOST"
API="http://sherryworkspace.cn/api/health"

[ -f "$KEY" ] || { echo "缺少私钥：$KEY（见 deploy/README.md §3）"; exit 1; }

echo "== 1/4 打包 server 与 seeds =="
rm -f /tmp/pg-deploy-server.tgz /tmp/pg-deploy-seeds.tgz
tar -czf /tmp/pg-deploy-server.tgz --exclude=node_modules --exclude='*.db' --exclude='*.db-*' server
tar -czf /tmp/pg-deploy-seeds.tgz -C docs seeds

echo "== 2/4 生成 SHA 清单并上传 =="
rm -rf /tmp/pg-deploy-stage && mkdir -p /tmp/pg-deploy-stage
tar -xzf /tmp/pg-deploy-server.tgz -C /tmp/pg-deploy-stage
tar -xzf /tmp/pg-deploy-seeds.tgz -C /tmp/pg-deploy-stage
( cd /tmp/pg-deploy-stage && find server seeds -type f | sort | while read -r f; do sha256sum "$f" | awk '{f=$2; sub(/^\*/,"",f); print $1"  "f}'; done ) > /tmp/pg-deploy-manifest.txt
echo "  清单文件数: $(wc -l < /tmp/pg-deploy-manifest.txt)"

scp -i "$KEY" -o BatchMode=yes /tmp/pg-deploy-server.tgz "$HOST:pg-deploy-server.tgz"
scp -i "$KEY" -o BatchMode=yes /tmp/pg-deploy-seeds.tgz "$HOST:pg-deploy-seeds.tgz"
scp -i "$KEY" -o BatchMode=yes /tmp/pg-deploy-manifest.txt "$HOST:pg-deploy-manifest.txt"

echo "== 3/4 服务器侧发布（受限 sudo） =="
$SSH "sudo /usr/local/bin/pg-deploy-backend"

echo "== 4/4 线上校验 =="
code=$(curl -s -o /dev/null -w '%{http_code}' "$API")
echo "  $code  /api/health"
[ "$code" = "200" ] || { echo "✗ 健康检查失败"; exit 1; }
echo "✓ 后端发布完成（备份在服务器 /opt/backup-<时间戳>）"
