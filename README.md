<div align="center">
  <img width="88" alt="" src="docs/assets/logo.svg">
  <h1>Network Exporter</h1>
  <p>Pick requests in Chrome DevTools. Paste the relevant details into an AI chat or a bug report.</p>
  <p>
    <a href="https://github.com/ichewm/network-exporter/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ichewm/network-exporter?color=007767"></a>
    <a href="https://github.com/ichewm/network-exporter/actions/workflows/check.yml"><img alt="Checks" src="https://github.com/ichewm/network-exporter/actions/workflows/check.yml/badge.svg"></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-17786b"></a>
  </p>
  <p><a href="https://ichewm.github.io/network-exporter/">Website</a> · <a href="https://github.com/ichewm/network-exporter/releases/latest">Download</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="privacy-policy.md">Privacy</a></p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dark.png">
  <img src="docs/assets/light.png" alt="Network Exporter showing a JSON response, three selected requests and the export field list">
</picture>

## Install

1. Download the **network-exporter-*.zip** attachment from the [latest release](https://github.com/ichewm/network-exporter/releases/latest) and extract it.
2. Open `chrome://extensions`, enable **Developer mode** and select **Load unpacked**.
3. Pick the extracted directory containing `manifest.json`. For a source checkout, pick [extension/](extension/).
4. Reopen DevTools and look for **Network Exporter** under **»** if the tab is hidden. Reload the page or reproduce the issue.

## Capture and inspect

Capture starts when DevTools opens. **Preserve log** keeps requests across navigation. Click a row to inspect headers, query parameters, payload, response and metadata. Tick checkboxes to choose what to copy.

- Try `method:post`, `status-code:4`, `url:/api/`, `domain:example.com`, `type:fetch`, `name:users` or `mime:json`. Changing filters clears your selection.
- Select or collapse a whole group and use the arrows to order its fields. **Defaults** selects method, URL, request body, status code and response body. Upgrading keeps your saved fields. Choose **Defaults** once to adopt the new set.
- The panel follows the DevTools theme, puts export controls in a drawer in narrow windows and supports English, Chinese, French, German, Japanese and Korean.

## Choose an output

| Copy as | Useful for | Body limit when enabled |
| --- | --- | --- |
| Compact JSON | AI context, with nested JSON objects and arrays, empty fields omitted and numeric sizes and durations | 8 KiB per body |
| JSON | Tools expecting body strings and the chosen field order | 256 KiB per body |
| Markdown | Issue reports with separate fenced sections | 256 KiB per body |

**Schema change in 0.8** — each item now groups selected fields by exchange. Update consumers of the previous flat format. Unselected groups are omitted.

| Group | Available keys |
| --- | --- |
| Request | `method`, `url`, `body`, `headers` |
| Response | `statusCode`, `body`, `headers`, `statusText`, `mimeType` |
| Metadata | `type`, `sizeBytes`, `timeMs`, `initiator`, `name`, `startedDateTime`, `httpVersion`, `timings` |

A compact export with duration selected can look like this.

```json
[{"request":{"method":"GET","url":"https://api.example.com/settings"},"response":{"statusCode":403,"body":{"error":"Access denied"}},"metadata":{"timeMs":42}}]
```

**Compact JSON** on the main branch automatically packs matching arrays into tables when this reduces UTF-8 bytes. In the v0.8.0 download, enable **Pack arrays as tables** to use this feature. Arrays with at least four records sharing the same ordered keys can become `{"columns":[...],"rows":[...]}`. Each row has one value per column. The adjacent `bodyTables` key lists JSON Pointers relative to the body, e.g. `["/items"]` for a nested list or `[""]` for the entire body. The conversion is skipped if it would change numeric literals, lose duplicate keys, exceed the limit or increase the byte count.

Copy feedback compares UTF-8 bytes to regular JSON using the same fields. [Reproduce the token benchmarks](CONTRIBUTING.md#measure-token-usage). Truncation is reported separately.

Truncated bodies become strings with a marker. Turning off limits cannot recover data beyond the 5 MiB capture cap per body. Binary responses get a summary. Chrome may omit response bodies for requests completed before capture. Token counts are local estimates.

**Privacy.** The only permission is `clipboardWrite`. Requests stay in memory. The extension saves preferences, including filter text, locally. Common credential headers are excluded from exports unless enabled for this session. Review URLs, query strings, bodies and custom headers before sharing. [Read the policy](privacy-policy.md).

## Development

The extension runs directly from [extension/](extension/) without a bundler or runtime dependencies. [tests/](tests/) holds regression checks, [docs/](docs/) powers GitHub Pages and [GitHub Releases](https://github.com/ichewm/network-exporter/releases) hosts all published ZIPs.

```sh
bash scripts/check.sh
```

For an optional local ZIP in `work/build/`, run `python3 scripts/package.py`. See [contributing and release instructions](CONTRIBUTING.md). Licensed under [MIT](LICENSE).
