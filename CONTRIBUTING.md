# Contributing to Network Exporter

Use Node.js 22 or later, Python 3.9 or later and Bash. No dependency installation is needed. Load `extension/` unpacked in Chrome. Reload the extension and reopen DevTools after changes.

- Keep capture in `devtools.js`, normalization and preferences in `shared.js`, serialization in `export.js` and presentation in the panel, fields, details and theme files.
- Add regression tests under `tests/`. Update all six message catalogs for user-facing text. Use synthetic requests in fixtures, screenshots and bug reports.
- Write commit subjects and bodies in English. Keep the manifest version unchanged during development.
- Run `bash scripts/check.sh` to check syntax, run regression tests and verify a temporary ZIP. For a local build, run `python3 scripts/package.py` and extract the file under `work/build/`. Keep binaries, store submission material and release notes out of Git.
- Check light and dark themes, narrow and bottom-docked DevTools, selection after filtering, clipboard output and sensitive-header defaults. Preview the guide with `python3 -m http.server --bind 127.0.0.1 --directory docs`.

## Maintainer release

Only publish when the maintainer explicitly requests a release. A code change, commit, push or passing CI run does not authorize a version bump, tag, GitHub Release or Chrome Web Store submission.

1. For a requested release, increment the major number of the latest GitHub release and reset both remaining numbers to zero. For example, `v7.1.1` becomes `v8.0.0`. Use the bare numeric version in `extension/manifest.json`.
2. Write the description in English in an untracked file such as `work/notes.md`. Keep the tag and release title identical, e.g. `v8.0.0`. Use `network-exporter-8.0.0.zip` for the attachment. Put all feature descriptions in the release body.
3. Run the checks and load the extracted ZIP for a smoke test. Push the reviewed commit to main and wait for Checks to pass.
4. When authorized, run `bash scripts/release.sh --publish vMAJOR.0.0 work/notes.md` with the actual version. The script checks the tag, manifest and GitHub main commit, then builds a temporary ZIP and publishes it with GitHub CLI. Verify the download.
5. Chrome Web Store submission requires its own explicit instruction. GitHub Pages serves `docs/` from main.

## Measure token usage

The optional benchmark uses synthetic fixtures and the o200k_base tokenizer. It disables export truncation and selects the same fields in every format. Run from the repository root.

```sh
npm install --prefix work/benchmark --no-audit --no-fund js-tiktoken@1.0.21
NODE_PATH="$PWD/work/benchmark/node_modules" node scripts/benchmark.cjs
```

| Fixture | JSON | Compact JSON |
| --- | ---: | ---: |
| Three API calls | 240 | 150 |
| Fifty records | 1217 | 512 |
| Plain text log | 360 | 331 |

These counts apply to the fixtures and this tokenizer. The panel uses a local byte-based estimate, without bundling the tokenizer.
