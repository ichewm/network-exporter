# Contributing to Network Exporter

Use Node.js 22 or later, Python 3.9 or later and Bash. No dependency installation is needed. Load `extension/` unpacked in Chrome. Reload the extension and reopen DevTools after changes.

- Keep capture in `devtools.js`, normalization and preferences in `shared.js`, serialization in `export.js` and presentation in the panel, fields, details and theme files.
- Add regression tests under `tests/`. Update all six message catalogs for user-facing text. Use synthetic requests in fixtures, screenshots and bug reports.
- Run `python3 scripts/package.py` after runtime changes and commit the updated `dist/network-exporter.zip`. Run `bash scripts/check.sh` to check syntax, unit tests and package contents.
- Check light and dark themes, narrow and bottom-docked DevTools, selection after filtering, clipboard output and sensitive-header defaults. Preview the guide with `python3 -m http.server --bind 127.0.0.1 --directory docs`.

## Maintainer release

1. Bump the manifest version, add `releases/<version>.md` with an H1 title and refresh screenshots when needed.
2. Build, run checks and load the extracted ZIP for a smoke test. Push the reviewed commit to main and wait for Checks to pass.
3. From a clean checkout at that commit, authenticate GitHub CLI as a maintainer and run `bash scripts/release.sh`. This publishes a GitHub Release with a versioned attachment and a matching tag. The script leaves previous releases alone.
4. Check the release attachment and the Pages guide. Pages serves `docs/` from main. Chrome Web Store submission is separate.

## Measure token usage

The optional benchmark uses synthetic fixtures and the o200k_base tokenizer. It disables export truncation and selects the same fields in every format. Run from the repository root.

```sh
npm install --prefix work/benchmark --no-audit --no-fund js-tiktoken@1.0.21
NODE_PATH="$PWD/work/benchmark/node_modules" node scripts/benchmark.cjs
```

| Fixture | JSON | Compact JSON | Compact with tables |
| --- | ---: | ---: | ---: |
| Three API calls | 240 | 150 | 150 |
| Fifty records | 1217 | 1138 | 512 |
| Plain text log | 360 | 331 | 331 |

These counts apply to the fixtures and this tokenizer. The panel uses a local byte-based estimate, without bundling the tokenizer.
