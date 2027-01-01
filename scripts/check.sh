#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash -n scripts/release.sh
for file in extension/*.js docs/*.js scripts/*.cjs; do
  node --check "$file"
done
for suite in tests/*.test.js; do
  node "$suite"
done
python3 scripts/package.py --check
