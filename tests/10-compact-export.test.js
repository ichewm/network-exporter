"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const context = vm.createContext({ URL, URLSearchParams, TextEncoder, TextDecoder, atob });
for (const file of ["shared.js", "export.js", "details.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension", file), "utf8"), context);
}

const { DEFAULT_EXPORT_FIELDS, EXPORT_FIELDS, createRequestNormalizer } = context.NetworkExporterShared;
const { serializeExport, queryParams } = context;
const request = createRequestNormalizer().normalizeRequest({
  request: {
    method: "POST",
    url: "https://example.org/items?q=a+b&q=two",
    headers: [{ name: " X-Xsrf-Token ", value: "hidden" }, { name: "x", value: "one" }, { name: "x", value: "two" }],
    postData: { text: '{ "a": " x  y ", "b": [1, 2], "quote": "a\\"b" }' }
  },
  response: {
    status: 0, httpVersion: "h2",
    headers: [{ name: "SET-cookie", value: "hidden" }],
    content: { mimeType: "application/json", text: '[ { "id": 9223372036854775807, "v": 1.00 } ]' }
  },
  timings: { wait: 20, dns: -1, connect: 6, ssl: 2, receive: 0 }
});
assert.deepEqual([...DEFAULT_EXPORT_FIELDS], ["method", "url", "requestBody", "statusCode", "responseBody"]);
assert.deepEqual([...queryParams(request)], [["q", "a b"], ["q", "two"]]);
const compact = (req, fields = DEFAULT_EXPORT_FIELDS, options) => serializeExport([req], fields, "compact", options);
const result = compact(request);
assert.ok(result.includes('[{"id":9223372036854775807,"v":1.00}]'));
assert.deepEqual(JSON.parse(result)[0].requestBody, JSON.parse(request.requestBody));
assert.equal(JSON.parse(result)[0].statusCode, 0);
assert.equal(JSON.parse(serializeExport([request], DEFAULT_EXPORT_FIELDS, "json"))[0].responseBody, request.responseBody);
assert.ok(result.length < serializeExport([request], DEFAULT_EXPORT_FIELDS, "json").length);
const full = compact(request, EXPORT_FIELDS);
assert.ok(!full.includes("hidden"));
assert.ok(compact(request, EXPORT_FIELDS, {includeSensitive: true}).includes("hidden"));
const [row] = JSON.parse(full);
assert.deepEqual(row.requestHeaders.x, ["one", "two"]);
assert.ok(!("responseHeaders" in row));
assert.equal(row.httpVersion, "h2");
assert.deepEqual(row.timings, {connect: 6, ssl: 2, wait: 20, receive: 0});
assert.equal(row.timeMs, 26);
assert.ok(!("time" in row));
const big = {...request, responseBody: JSON.stringify({text: "中".repeat(5000)})};
const limited = JSON.parse(compact(big))[0].responseBody;
assert.match(limited, /truncated/);
assert.ok(!limited.includes("\uFFFD"));
assert.equal(JSON.parse(compact(big, DEFAULT_EXPORT_FIELDS, {truncateBodies: false}))[0].responseBody.text.length, 5000);
assert.deepEqual(JSON.parse(compact({...request, requestBody: "", responseBody: "[" + " ".repeat(9000) + "1]"}))[0],
  {method: "POST", url: request.url, statusCode: 0, responseBody: [1]});
assert.equal(JSON.parse(compact({...request, responseBody: "{bad json"}))[0].responseBody, "{bad json");
assert.deepEqual(JSON.parse(compact(request, ["httpVersion", "statusCode"])), [{httpVersion: "h2", statusCode: 0}]);
assert.equal(JSON.parse(compact({...request, responseBody: btoa('{"ok":true}'), responseEncoding: "base64"}))[0].responseBody.ok, true);

const form = createRequestNormalizer().normalizeRequest({
  request: {postData: {mimeType: "application/x-www-form-urlencoded", params: [
    {name: "item", value: "red pen"}, {name: "item", value: "tea & milk"}
  ]}}
});
assert.equal(form.requestBody, "item=red+pen&item=tea+%26+milk");
const multipart = createRequestNormalizer().normalizeRequest({
  request: {postData: {mimeType: "multipart/form-data", params: [{name: "upload", fileName: "sample.csv"}]}}
});
assert.match(multipart.requestBody, /sample.csv/);
assert.match(context.buildCurl(multipart), /missing raw form body/);
console.log("compact-export-ok");
