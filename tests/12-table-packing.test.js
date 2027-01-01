"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const context = vm.createContext({ URL, TextDecoder, TextEncoder, atob });
for (const file of ["shared.js", "export.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension", file), "utf8"), context);
}
const { serializeExport } = context;
const records = Array.from({length: 12}, (_, id) => ({
  recordId: id, displayName: "团队 " + id, enabled: false, extraData: {note: null}, values: [1, 2]
}));
function encode(body, options = {}, format = "compact") {
  return serializeExport([{responseBody: body}], ["responseBody"], format, options);
}
function packed(body, options = {}) {
  return JSON.parse(encode(body, {packTables: true, ...options}))[0].response;
}
function unpack(table) {
  return table.rows.map(row => Object.fromEntries(table.columns.map((key, i) => [key, row[i]])));
}
const raw = JSON.stringify(records);
const root = packed(raw);
assert.deepEqual(root.bodyTables, [""]);
assert.deepEqual(unpack(root.body), records);
assert.ok(encode(raw, {packTables: true}).length < encode(raw).length);
assert.deepEqual(JSON.parse(encode(raw))[0].response.body, records);
assert.equal(JSON.parse(encode(raw, {packTables: true}, "json"))[0].response.body, raw);
assert.ok(encode(raw, {packTables: true}, "markdown").includes(raw));
const nested = packed(JSON.stringify({data: {"a~/": records}, total: 12, original: {columns: [], rows: []}}));
assert.deepEqual(nested.bodyTables, ["/data/a~0~1"]);
assert.deepEqual(unpack(nested.body.data["a~/"]), records);
assert.equal(nested.body.total, 12);
assert.deepEqual(nested.body.original, {columns: [], rows: []});

// Mixed shapes, keys in a different order and non-canonical numbers stay intact.
for (const body of [
  JSON.stringify([null, ...records]), JSON.stringify([...records, {other: true}]),
  JSON.stringify([...records, Object.fromEntries(Object.entries(records[0]).reverse())]),
  raw.replace('"recordId":0', '"recordId":9223372036854775807'),
  raw.replace('"recordId":0', '"recordId":0,"recordId":1'),
  raw.replace('"recordId":0', '"recordId":-0'),
  '{"bad":'
]) {
  assert.equal(encode(body, {packTables: true}), encode(body));
}
const stats = {};
const huge = JSON.stringify(Array(800).fill(records[0]));
const cut = packed(huge, {stats});
assert.equal(stats.truncated, true);
assert.equal(stats.regularBytes, undefined);
assert.match(cut.body, /truncated/);
assert.ok(!cut.bodyTables);
assert.equal(unpack(packed(huge, {truncateBodies: false}).body).length, 800);
const measurements = {};
packed(raw, {stats: measurements});
assert.equal(measurements.regularBytes, Buffer.byteLength(encode(raw, {}, "json")));
const withSecret = {requestHeaders: [{name: "Authorization", value: "secret"}], responseBody: raw};
const safe = serializeExport([withSecret], ["requestHeaders", "responseBody"], "compact", {packTables: true});
assert.ok(!safe.includes("secret"));
assert.deepEqual(Object.keys(JSON.parse(safe)[0]), ["response"]);
for (const rows of [[], [withSecret, withSecret], [withSecret, {}, withSecret]]) {
  const fields = ["requestHeaders", "responseBody"];
  const metrics = {};
  serializeExport(rows, fields, "compact", {stats: metrics});
  assert.equal(metrics.regularBytes, Buffer.byteLength(serializeExport(rows, fields, "json")));
}
console.log("table-packing-ok");
