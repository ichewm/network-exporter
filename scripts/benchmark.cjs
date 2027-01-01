// Optional developer tool. The extension does not ship or call a tokenizer.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const encoder = require("js-tiktoken").getEncoding("o200k_base");
const ctx = vm.createContext({ URL, TextEncoder, TextDecoder, atob });
for (const file of ["shared.js", "export.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension", file), "utf8"), ctx);
}
const { DEFAULT_EXPORT_FIELDS, createRequestNormalizer } = ctx.NetworkExporterShared;
const normalizer = createRequestNormalizer();

function example(method, endpoint, status, payload, body) {
  return normalizer.normalizeRequest({
    request: {
      method, url: "https://api.example.com/v1/" + endpoint,
      postData: payload ? {text: JSON.stringify(payload)} : null
    },
    response: {status, content: {mimeType: "application/json", text: JSON.stringify(body)}}
  });
}

const calls = [
  example("GET", "projects?limit=20", 200, null, [{id: 3, name: "Design system"}, {id: 5, name: "Research"}]),
  example("POST", "projects", 201, {name: "Roadmap", team: "Product"}, {id: 9, name: "Roadmap", team: "Product"}),
  example("PATCH", "settings", 403, {name: "Profile"}, {error: "Access denied", code: "insufficient_role"})
];
const projects = Array.from({length: 50}, (_, i) => ({
  projectId: i + 1, projectName: "Project " + i, memberCount: i * 2, archived: i % 3 === 0
}));
const list = [example("GET", "projects", 200, null, {items: projects, total: projects.length})];
const plain = [example("GET", "log", 200, null, null)];
plain[0].responseBody = "job complete\n".repeat(100);
for (const [label, requests] of [["3 calls", calls], ["50 records", list], ["plain text", plain]]) {
  for (const [format, packTables] of [["json", false], ["compact", false], ["compact", true]]) {
    const text = ctx.serializeExport(requests, DEFAULT_EXPORT_FIELDS, format, {packTables, truncateBodies: false});
    console.log(label, packTables ? "compact+tables" : format, Buffer.byteLength(text), "bytes", encoder.encode(text).length, "tokens");
  }
}
