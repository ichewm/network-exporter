#!/usr/bin/env bash
# For an explicitly requested GitHub release only. No arguments means no action.
set -euo pipefail
if [[ $# -ne 3 || "$1" != "--publish" || ! "$2" =~ ^v[1-9][0-9]*\.0\.0$ ]]; then
  echo "Usage: bash scripts/release.sh --publish vMAJOR.0.0 NOTES_FILE" >&2
  exit 2
fi
tag=$2
notes=$3
[[ -s "$notes" && -f "$notes" ]] || { echo "Missing release description" >&2; exit 1; }
[[ "$notes" = /* ]] || notes="$PWD/$notes"
cd "$(dirname "$0")/.."
repo=ichewm/network-exporter
version=$(node -p "require('./extension/manifest.json').version")
[[ "v$version" = "$tag" ]] || { echo "Tag and manifest version must match" >&2; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo "Commit your changes first" >&2; exit 1; }
commit=$(git rev-parse HEAD)
[[ "$commit" = "$(gh api "repos/$repo/commits/main" --jq .sha)" ]] || { echo "HEAD must match GitHub main" >&2; exit 1; }
latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name)
[[ "$latest" =~ ^v([0-9]+)\.[0-9]+\.[0-9]+$ ]] || { echo "Unexpected release tag" >&2; exit 1; }
next="v$((BASH_REMATCH[1] + 1)).0.0"
[[ "$tag" = "$next" ]] || { echo "Expected $next after $latest" >&2; exit 1; }
bash scripts/check.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 scripts/package.py --output-dir "$tmp"
gh release create "$tag" "$tmp/network-exporter-$version.zip" --repo "$repo" --target "$commit" \
  --title "$tag" --notes-file "$notes" --latest
