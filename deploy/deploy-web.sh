#!/usr/bin/env bash
# 墨境前端发布（受限账号 site-deploy；备份失败即中止；原子切换入口）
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

echo "== 4/6 backup + stage + atomic switch =="
$SSH "set -e
  mkdir -p ~/backups
  tar -czf ~/backups/web-$STAMP.tgz -C /var/www/hw-platform pet-garden
  [ -s ~/backups/web-$STAMP.tgz ] || { echo 'backup missing'; exit 11; }
  rm -rf ~/pg-web && mkdir -p ~/pg-web && tar -xzf ~/deploy-web.tgz -C ~/pg-web
  [ -f ~/pg-web/index.html ] || { echo 'package missing index.html'; exit 12; }
  ls ~/pg-web/assets/index-*.js >/dev/null 2>&1 || { echo 'package missing entry js'; exit 12; }

  rm -rf $WEBROOT/assets.new && cp -a ~/pg-web/assets $WEBROOT/assets.new
  cp -a ~/pg-web/index.html $WEBROOT/.index.new

  mv $WEBROOT/assets $WEBROOT/assets.old-$STAMP
  mv $WEBROOT/assets.new $WEBROOT/assets
  cp -a $WEBROOT/index.html $WEBROOT/.index.old-$STAMP
  mv $WEBROOT/.index.new $WEBROOT/index.html

  for entry in ~/pg-web/*; do
    base=\$(basename \"\$entry\")
    [ \"\$base\" = index.html ] && continue
    [ \"\$base\" = assets ] && continue
    rm -rf \"$WEBROOT/\$base\"
    cp -a \"\$entry\" \"$WEBROOT/\"
  done

  if [ -d \"$WEBROOT/gacha\" ]; then
    cp -f \"$WEBROOT/index.html\" \"$WEBROOT/gacha/.index.new\"
    mv -f \"$WEBROOT/gacha/.index.new\" \"$WEBROOT/gacha/index.html\"
    echo '  synced gacha/index.html'
  fi
  ls -dt $WEBROOT/assets.old-* 2>/dev/null | tail -n +3 | xargs -r rm -rf
  echo '  backup: ~/backups/web-$STAMP.tgz'"

echo "== 5/6 verify main entry =="
ASSETS=$(curl -s "$SITE" | grep -oE '/pet-garden/assets/[^"]+' | sort -u)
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