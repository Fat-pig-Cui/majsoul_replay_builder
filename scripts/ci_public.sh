#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/check_public_tree.py
npm ci --prefix tools --ignore-scripts
npm audit --prefix tools
npm test --prefix tools
node tools/export_fans.mjs >/dev/null
