"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../extension");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const required = new Set(Array.from(read("panel.html").matchAll(/data-i18n(?:-\w+)?="([^"]+)"/g), (m) => m[1]));
for (const key of ["group_request", "group_response", "group_metadata", "select_group", "field_move_up", "field_move_down"]) required.add(key);
for (const script of ["panel.js", "details.js"]) {
  for (const [,key] of read(script).matchAll(/\bt\("([a-z_]+)"/g)) required.add(key);
}
for (const locale of fs.readdirSync(path.join(root, "_locales"), {withFileTypes: true}).filter(d => d.isDirectory())) {
  const labels = JSON.parse(read("_locales/" + locale.name + "/messages.json"));
  for (const key of required) assert.ok(labels[key]?.message, locale.name + " missing " + key);
}
function theme(panels) {
  const dataset = {};
  const system = {matches: true, addEventListener(type, callback) {this.change = callback;}};
  vm.runInNewContext(read("theme.js"), {
    chrome: {devtools: {panels}}, matchMedia: () => system,
    document: { documentElement: {dataset}, addEventListener() {} }
  });
  return {dataset, system};
}
const fallback = theme();
assert.equal(fallback.dataset.theme, "dark");
fallback.system.matches = false;
fallback.system.change();
assert.equal(fallback.dataset.theme, "light");
let handler;
const devtools = theme({themeName: "default", setThemeChangeHandler(fn) { handler = fn; }});
assert.equal(devtools.dataset.theme, "light");
handler("dark");
assert.equal(devtools.dataset.theme, "dark");
handler("default");
assert.equal(devtools.dataset.theme, "light");
console.log("theme-locales-ok");
