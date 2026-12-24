#!/bin/sh
# 把 site/ 的门户资源同步进主站仓库的 relay/ 目录
# （主站 ai-proxy-panel.html 引用 relay/style.css 与 relay/app.js）
# 用法：BOX_REPO=~/workspace/xiaokai-useful-box sh scripts/sync_relay_to_box.sh
set -e
BOX="${BOX_REPO:-$HOME/workspace/xiaokai-useful-box}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -d "$BOX" ]; then echo "主站仓库不存在：$BOX（用 BOX_REPO=路径 指定）"; exit 1; fi
mkdir -p "$BOX/relay"
cp "$SRC/site/css/style.css" "$BOX/relay/style.css"
cp "$SRC/site/js/app.js" "$BOX/relay/app.js"
echo "已同步 site/css/style.css + site/js/app.js → $BOX/relay/"
