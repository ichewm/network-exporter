"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..", "extension");
const sharedSource = fs.readFileSync(path.join(root, "shared.js"), "utf8");
const panelSource = require("./panel-source");

// ===== panel context with i18n + full DOM stub =====
function makeMockEl() {
  return {
    checked: false,
    indeterminate: false,
    classList: { toggle() {}, contains() { return false; }, add() {} },
    addEventListener() {},
    setAttribute() {},
    appendChild(c) { this.children = this.children || []; this.children.push(c); return c; },
    querySelectorAll() { return []; },
    children: [],
    textContent: "",
    title: "",
    placeholder: "",
    innerHTML: "",
    dataset: {}
  };
}

const elements = {};
function getEl(id) {
  if (!elements[id]) elements[id] = makeMockEl();
  return elements[id];
}

const context = {
  console,
  TextDecoder,
  TextEncoder,
  Uint8Array,
  URL,
  atob: (v) => Buffer.from(v, "base64").toString("binary"),
  navigator: { clipboard: { writeText: async (text) => { context.__lastCopied = text; } } },
  document: {
    getElementById: getEl,
    createElement: () => makeMockEl(),
    querySelectorAll(sel) {
      if (sel === "[data-field]") {
        return [
          { checked: true, dataset: { field: "statusCode" } },
          { checked: true, dataset: { field: "responseBody" } },
          { checked: true, dataset: { field: "method" } },
          { checked: true, dataset: { field: "url" } },
          { checked: true, dataset: { field: "name" } },
          { checked: true, dataset: { field: "type" } },
          { checked: true, dataset: { field: "size" } },
          { checked: true, dataset: { field: "time" } },
          { checked: true, dataset: { field: "initiator" } },
          { checked: true, dataset: { field: "requestHeaders" } },
          { checked: true, dataset: { field: "requestBody" } },
          { checked: true, dataset: { field: "responseHeaders" } },
          { checked: true, dataset: { field: "mimeType" } }
        ];
      }
      // for applyI18n
      return [];
    },
    // applyI18n uses document.querySelectorAll
    _i18nElements: []
  }
};
context.globalThis = context;

// i18n mock: returns key with arg suffix
context.chrome = {
  i18n: {
    getMessage(key, args) {
      if (Array.isArray(args) && args.length) {
        return key + "(" + args.join(",") + ")";
      }
      return key;
    }
  }
};

vm.createContext(context);
vm.runInContext(sharedSource, context, { filename: "shared.js" });
vm.runInContext(panelSource, context, { filename: "panel.js" });

const logic = context.NetworkExporterInternals;
const shared = context.NetworkExporterShared;

// ===== t() basic =====
assert.strictEqual(logic ? "exposed" : "missing", "exposed");

// ===== buildExportObject — every field type =====
const baseReq = {
  id: "test.1",
  name: "page",
  url: "https://example.com/api/page?id=1",
  method: "POST",
  statusCode: 201,
  statusText: "Created",
  type: "fetch",
  typeGroup: "fetch-xhr",
  mimeType: "application/json",
  sizeBytes: 1024,
  timeMs: 250,
  initiator: "app.js:5",
  startedDateTime: "2026-06-08T10:00:00.000Z",
  requestHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Authorization", value: "Bearer secret" }],
  responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Set-Cookie", value: "sid=secret" }],
  requestBody: '{"query":"test"}',
  responseBody: '{"ok":true}',
  responseEncoding: ""
};

const allFields = shared.EXPORT_FIELDS;

const fullExport = logic.buildExportObject(baseReq, allFields, { includeSensitive: true, truncateBodies: false });

// each field is present
assert.strictEqual(fullExport.response.statusCode, 201);
assert.strictEqual(fullExport.request.method, "POST");
assert.strictEqual(fullExport.request.url, "https://example.com/api/page?id=1");
assert.strictEqual(fullExport.metadata.name, "page");
assert.strictEqual(fullExport.metadata.type, "fetch");
assert.strictEqual(fullExport.metadata.sizeBytes, 1024);
assert.strictEqual(fullExport.metadata.timeMs, 250);
assert.strictEqual(fullExport.metadata.initiator, "app.js:5");
assert.strictEqual(fullExport.response.body, '{"ok":true}');
assert.strictEqual(fullExport.request.body, '{"query":"test"}');
assert.strictEqual(fullExport.response.mimeType, "application/json");
assert.ok("Content-Type" in fullExport.request.headers);
assert.ok("Authorization" in fullExport.request.headers);
assert.ok("Content-Type" in fullExport.response.headers);

// ===== buildExportObject — sensitive headers filtered by default =====
const safeExport = logic.buildExportObject(baseReq, ["requestHeaders", "responseHeaders"], { includeSensitive: false, truncateBodies: false });
assert.ok(!("Authorization" in safeExport.request.headers));
assert.ok(!("Set-Cookie" in safeExport.response.headers));

// ===== Markdown follows the same group and property order =====
const md = logic.toMarkdown([fullExport, safeExport]);
assert.ok(md.includes("## Exchange 1"));
assert.ok(md.includes("## Exchange 2"));
assert.ok(md.includes("### Request"));
assert.ok(md.includes("### Response"));
assert.ok(md.includes("### Metadata"));
assert.ok(md.includes("#### statusCode"));
assert.ok(md.includes("201"));
assert.ok(md.includes("#### body"));
assert.ok(md.includes('{"ok":true}'));
assert.ok(md.includes("#### headers"));
assert.ok(md.includes("```json"));
assert.ok(md.includes("#### sizeBytes"));
assert.ok(md.includes("#### name"));
const fenced = logic.toMarkdown([{response: {body: "```nested```"}}]);
assert.ok(fenced.includes("````\n```nested```\n````"));

// ===== formatMaybeJson =====
assert.strictEqual(logic.formatMaybeJson('{"b":1,"a":2}'), '{\n  "b": 1,\n  "a": 2\n}');
assert.strictEqual(logic.formatMaybeJson("plain text"), "plain text");
assert.strictEqual(logic.formatMaybeJson(""), "");

// ===== formatMetaDetail — JSON output =====
const metaReq = { ...baseReq, sizeBytes: 100, timeMs: 50 };
const meta = logic.formatMetaDetail(metaReq);
const parsed = JSON.parse(meta);
assert.strictEqual(parsed.statusCode, 201);
assert.strictEqual(parsed.sizeBytes, 100);
assert.strictEqual(parsed.timeMs, 50);

// ===== estimateTokens — regression =====
assert.strictEqual(shared.estimateTokens(""), 0);
assert.strictEqual(shared.estimateTokens("hi"), 1);
assert.ok(shared.estimateTokens("hello world this is a test") > 3);

// ===== getByteLength — unicode =====
assert.strictEqual(shared.getByteLength("abc"), 3);
assert.strictEqual(shared.getByteLength("\u4e2d"), 3);
assert.strictEqual(shared.getByteLength(""), 0);

console.log("i18n-and-export-ok");
