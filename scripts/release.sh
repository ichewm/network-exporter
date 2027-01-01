#!/usr/bin/env bash
# Publish the already reviewed build at the current main commit.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=ichewm/network-exporter
version=$(node -p "require('./extension/manifest.json').version")
commit=$(git rev-parse HEAD)
notes="releases/$version.md"
test -s "$notes" || { echo "Missing $notes" >&2; exit 1; }
test -z "$(git status --porcelain)" || { echo "Commit your changes first" >&2; exit 1; }
test "$commit" = "$(gh api "repos/$repo/commits/main" --jq .sha)" || { echo "HEAD must match GitHub main" >&2; exit 1; }
bash scripts/check.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
asset="network-exporter-$version.zip"
cp dist/network-exporter.zip "$tmp/$asset"
gh release create "v$version" "$tmp/$asset" --repo "$repo" --target "$commit" \
  --title "v$version · $(head -1 "$notes" | sed 's/^# //')" --notes-file "$notes" --latest
