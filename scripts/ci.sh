#!/usr/bin/env bash
# 本地/CI 同一条流水线：装依赖 → 构建 → 测试 → 校验打包产物
# 用法：bash scripts/ci.sh
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm verify:bundle
echo 'CI 全绿'