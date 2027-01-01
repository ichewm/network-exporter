"use strict";

const COMPACT_BODY_BYTES = 8 * 1024;
const SENSITIVE_HEADER_NAMES = NetworkExporterShared.SENSITIVE_HEADER_NAMES;
const MAX_EXPORT_BODY_BYTES = NetworkExporterShared.MAX_EXPORT_BODY_BYTES;
const isLikelyBinaryMimeType = NetworkExporterShared.isLikelyBinaryMimeType;
const truncateBody = NetworkExporterShared.truncateBody;
const clampStoredBody = NetworkExporterShared.clampStoredBody;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "-";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} kB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatMs(ms) {
  if (!Number.isFinite(ms)) {
    return "-";
  }
  return `${Math.round(ms)} ms`;
}

const { EXPORT_GROUPS, FIELD_GROUP, groupFields } = NetworkExporterShared;

function buildExportObject(request, fields, options = {}) {
  const output = {};
  for (const id of groupFields(fields)) {
    const group = FIELD_GROUP[id];
    const key = EXPORT_GROUPS[group][id];
    let value;
    if (key === "headers") {
      value = headersToObject(filterHeaders(request[id] || [], options.includeSensitive));
    } else if (key === "body") {
      value = id === "requestBody" ? request.requestBody || "" : maybeDecodeResponseBody(request);
      // Compact mode applies its own limit after JSON whitespace removal.
      if (!options.compact && options.truncateBodies !== false) {
        value = limitBody(value, MAX_EXPORT_BODY_BYTES, options.stats);
      }
    } else {
      value = request[key] ?? (["statusCode", "sizeBytes", "timeMs"].includes(key) ? null : "");
    }
    (output[group] ??= {})[key] = value;
  }
  return output;
}

function limitBody(text, limit, stats) {
  if (!limit) return text;
  const result = truncateBody(text, limit);
  if (stats && result !== text) stats.truncated = true;
  return result;
}

function filterHeaders(headers, includeSensitive) {
  if (includeSensitive) {
    return headers;
  }
  return headers.filter((header) => !SENSITIVE_HEADER_NAMES.has(header.name.trim().toLowerCase()));
}

function headersToObject(headers) {
  return headers.reduce((output, header) => {
    if (!header.name) {
      return output;
    }
    if (output[header.name] == null) {
      output[header.name] = header.value;
    } else if (Array.isArray(output[header.name])) {
      output[header.name].push(header.value);
    } else {
      output[header.name] = [output[header.name], header.value];
    }
    return output;
  }, Object.create(null));
}

function maybeDecodeResponseBody(request) {
  if (!request.responseBody) {
    return "";
  }

  if (isLikelyBinaryMimeType(request.mimeType)) {
    const bytes = NetworkExporterShared.getByteLength(request.responseBody);
    return `[binary response: ${request.mimeType || "unknown"}, ${bytes.toLocaleString()} bytes]`;
  }

  if (request.responseEncoding !== "base64") {
    return request.responseBody;
  }

  try {
    const binary = atob(request.responseBody);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "[response body could not be decoded]";
  }
}

function toMarkdown(rows) {
  return rows.map((row, index) => {
    const lines = ["## Exchange " + (index + 1)];
    for (const [group, fields] of Object.entries(row)) {
      lines.push("### " + group[0].toUpperCase() + group.slice(1));
      for (const [key, value] of Object.entries(fields)) {
        lines.push("#### " + key);
        const object = value !== null && typeof value === "object";
        const text = object ? JSON.stringify(value, null, 2) : String(value ?? "");
        const fence = getCodeFence(text);
        lines.push(fence + (object ? "json" : ""), text, fence);
      }
    }
    return lines.join("\n");
  }).join("\n\n");
}

function getCodeFence(value) {
  const runs = String(value).match(/`{3,}/g) || [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 2);
  return "`".repeat(longest + 1);
}

// Only call after JSON.parse succeeds. Keep strings and number literals intact.
function minifyJson(value) {
  return value.replace(/"(?:[^"\\]|\\.)*"|\s+/g, part => part[0] === '"' ? part : "");
}

// Replace homogeneous record arrays with their columns and rows. An external
// JSON Pointer list distinguishes transformed arrays from real table objects.
function packBodyTables(parsed, minified, limit) {
  // Reject lossy conversions (large integers, duplicate keys, -0, etc.).
  if (minified.length < 128 || JSON.stringify(parsed) !== minified) return null;
  const paths = [];
  function visit(value, path, depth) {
    if (!value || typeof value !== "object") return value;
    if (!Array.isArray(value)) {
      if (depth < 3) {
        for (const key of Object.keys(value)) {
          const escaped = key.replaceAll("~", "~0").replaceAll("/", "~1");
          value[key] = visit(value[key], path + "/" + escaped, depth + 1);
        }
      }
      return value;
    }
    if (value.length < 4 || !value[0] || typeof value[0] !== "object" || Array.isArray(value[0])) return value;
    const columns = Object.keys(value[0]);
    if (!columns.length || !value.every(item => {
      if (!item || Array.isArray(item) || typeof item !== "object") return false;
      const keys = Object.keys(item);
      return keys.length === columns.length && keys.every((k, i) => k === columns[i]);
    })) return value;
    const table = { columns, rows: value.map(item => columns.map(key => item[key])) };
    if (JSON.stringify(table).length + path.length + 20 >= JSON.stringify(value).length) return value;
    paths.push(path);
    return table;
  }
  const body = visit(parsed, "", 0);
  if (!paths.length) return null;
  const packed = JSON.stringify(body);
  const suffix = ',"bodyTables":' + JSON.stringify(paths);
  const bytes = NetworkExporterShared.getByteLength;
  const packedBytes = bytes(packed + suffix);
  if ((limit && packedBytes > limit) || packedBytes >= bytes(minified)) return null;
  return packed + suffix;
}

function compactBody(text, options) {
  const limit = options.truncateBodies === false ? 0 : COMPACT_BODY_BYTES;
  if (/^\s*[{\[]/.test(text)) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      // A partial or malformed body remains a quoted string.
    }
    if (parsed) {
      const minified = minifyJson(text);
      if (options.packTables) {
        try {
          const packed = packBodyTables(parsed, minified, limit);
          if (packed) return packed;
        } catch {
          // Deeply nested data can exceed JSON.stringify's recursion limit.
        }
      }
      const body = limitBody(minified, limit, options.stats);
      return body === minified ? body : JSON.stringify(body);
    }
  }
  return JSON.stringify(limitBody(text, limit, options.stats));
}

function compactRow(row, options) {
  const groups = [];
  for (const [group, fields] of Object.entries(row)) {
    const parts = [];
    for (const [key, value] of Object.entries(fields)) {
      if (value === "" || (value && typeof value === "object" && !Object.keys(value).length)) continue;
      parts.push(JSON.stringify(key) + ":" + (key === "body" ? compactBody(value, options) : JSON.stringify(value)));
    }
    if (parts.length) groups.push(JSON.stringify(group) + ":{" + parts.join(",") + "}");
  }
  return "{" + groups.join(",") + "}";
}

function serializeExport(requests, fields, format, options = {}) {
  const compact = format === "compact";
  const rows = requests.map(request => buildExportObject(request, fields, { ...options, compact }));
  if (compact) {
    const text = "[" + rows.map(row => compactRow(row, options)).join(",") + "]";
    if (options.stats && !options.stats.truncated) {
      // Measure the same selected fields, with the same header exclusions.
      // Account for outer brackets, indentation and separators one row at
      // a time, without allocating another full export of a large selection.
      const bytes = NetworkExporterShared.getByteLength;
      options.stats.regularBytes = rows.reduce((sum, row) =>
        sum + bytes(JSON.stringify([row], null, 2)) - 2, 2);
    }
    return text;
  }
  return format === "markdown" ? toMarkdown(rows) : JSON.stringify(rows, null, 2);
}
