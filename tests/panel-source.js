// Execute the same classic scripts in the same order as Chrome's panel page.
const fs = require("node:fs");
const path = require("node:path");
const read = (name) => fs.readFileSync(path.resolve(__dirname, "../extension", name), "utf8");
module.exports = Array.from(read("panel.html").matchAll(/<script src="([^"]+)"/g), (match) => match[1])
  .filter((script) => script !== "shared.js").map(read).join("\n");
