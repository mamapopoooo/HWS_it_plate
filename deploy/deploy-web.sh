#!/usr/bin/env bash
# 墨境前端发布（受限账号 site-deploy，无需 root）
# 用法: bash deploy/deploy-web.sh [--no-build]
set -euo pipefail

HOST="site-deploy@110.40.142.247"
KEY="${DEPLOY_KEY:-$HOME/.ssh/site_deploy_20261126}"
WEBROOT="/var/www/hw-platform/pet-garden"
SITE="http://sherryworkspace.cn/pet-garden/"
SSH="ssh -i $KEY -o BatchMode=yes -o ConnectTimeout=15 $HOST"
STAMP="$(date +%Y%m%d-%H%M%S)"
BUILD=1
for arg in "$@"; do
  case "$arg" in
    --no-build) BUILD=0 ;;
    *) echo "unknown arg: $arg"; exit 1 ;;
  esac
done
[ -f "$KEY" ] || { echo "missing key: $KEY (see deploy/README.md section 3)"; exit 1; }

if [ "$BUILD" = "1" ]; then
  echo "== 1/6 build =="
  node node_modules/vite/bin/vite.js build
fi

echo "== 2/6 package =="
rm -rf dist/art-review
tar -czf /tmp/deploy-web.tgz -C dist .
ls -lh /tmp/deploy-web.tgz | awk '{print "  size:", $5}'

echo "== 3/6 upload =="
scp -i "$KEY" -o BatchMode=yes /tmp/deploy-web.tgz "$HOST:deploy-web.tgz"

echo "== 4/6 backup + install + sync deep link =="
$SSH "set -e
  mkdir -p ~/backups
  tar -czf ~/backups/web-$STAMP.tgz -C /var/www/hw-platform pet-garden 2>/dev/null || true
  rm -rf ~/pg-web && mkdir -p ~/pg-web
  tar -xzf ~/deploy-web.tgz -C ~/pg-web
  rm -rf $WEBROOT/assets
  cp -rf ~/pg-web/. $WEBROOT/
  if [ -d \"$WEBROOT/gacha\" ]; then
    cp -f \"$WEBROOT/index.html\" \"$WEBROOT/gacha/index.html\"
    echo '  synced gacha/index.html'
  fi
  echo '  backup: ~/backups/web-$STAMP.tgz'"

echo "== 5/6 verify main entry =="
ASSETS=$(curl -s "$SITE" | grep -oE '/pet-garden/assets/[^\"]+' | sort -u)
[ -n "$ASSETS" ] || { echo "  no assets in index.html"; exit 1; }
for a in $ASSETS; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://sherryworkspace.cn$a")
  echo "  $code  $a"
  [ "$code" = "200" ] || { echo "  asset check failed: $a"; exit 1; }
done

echo "== 6/6 verify deep link + api =="
main_js=$(curl -s "$SITE" | grep -oE 'index-[A-Za-z0-9_-]+\.js' | head -1)
deep_js=$(curl -s "http://sherryworkspace.cn/pet-garden/gacha/" | grep -oE 'index-[A-Za-z0-9_-]+\.js' | head -1)
if [ -n "$main_js" ] && [ "$main_js" = "$deep_js" ]; then
  echo "  deep link ok: $main_js"
else
  echo "  deep link mismatch (main=$main_js deep=$deep_js)"; exit 1
fi
ctype=$(curl -s -o /dev/null -w '%{content_type}' "http://sherryworkspace.cn/pet-garden/assets/$main_js")
echo "  js content-type: $ctype"
case "$ctype" in *javascript*) ;; *) echo "  js is not javascript"; exit 1;; esac
health=$(curl -s -o /dev/null -w '%{http_code}' "http://sherryworkspace.cn/api/health")
echo "  $health  /api/health"
[ "$health" = "200" ] || { echo "  api health failed"; exit 1; }
echo "DONE $SITE (backup web-$STAMP.tgz)"