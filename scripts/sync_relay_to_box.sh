#!/bin/sh
# 把中转站门户资源同步进主站仓库
#
# 主站：https://github.com/schvinkk/xiaokai-useful-box
#   - relay/style.css   样式
#   - relay/app.js      逻辑
#   - relay/config.js   后端地址配置
#   - relay/llmproxy.js 网站内嵌的中转面板
#
# 用法：
#   BOX_REPO=~/workspace/xiaokai-useful-box sh scripts/sync_relay_to_box.sh
set -e
BOX="${BOX_REPO:-$HOME/workspace/xiaokai-useful-box}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -d "$BOX" ]; then
  echo "主站仓库不存在：$BOX（用 BOX_REPO=路径 指定）"
  exit 1
fi

mkdir -p "$BOX/relay"

copy_if_exists() {
  if [ -f "$1" ]; then
    cp "$1" "$2"
    echo "  ✓ $(basename "$1")"
  else
    echo "  - 跳过（不存在）：$1"
  fi
}

echo "同步中转站资源 → $BOX/relay/"
copy_if_exists "$SRC/server/site/css/style.css" "$BOX/relay/style.css"
copy_if_exists "$SRC/server/site/js/app.js"    "$BOX/relay/app.js"
copy_if_exists "$SRC/server/site/js/config.js" "$BOX/relay/config.js"
copy_if_exists "$SRC/site/llmproxy.js"          "$BOX/relay/llmproxy.js"

echo "完成。提交并推送主站仓库后，还需更新 Worker 的 SITE_HTML_COMMIT 指向该提交再部署。"
