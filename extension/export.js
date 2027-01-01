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

function buildExportObject(request, fields, options = {}) {
  const output = {};
  const includeSensitive = options.includeSensitive ?? false;
  const truncateBodies = options.truncateBodies ?? true;

  const limit = options.compact ? COMPACT_BODY_BYTES : MAX_EXPORT_BODY_BYTES;

  function maybeTruncate(value) {
    return truncateBodies && !options.compact ? truncateBody(value, limit) : value;
  }

  for (const field of fields) {
    switch (field) {
      case "curlRequest":
        output.curlRequest = buildCurl(request, includeSensitive, truncateBodies, limit);
        break;
      case "statusCode":
        output.statusCode = request.statusCode;
        break;
      case "responseBody":
        output.responseBody = maybeTruncate(maybeDecodeResponseBody(request));
        break;
      case "requestHeaders":
        output.requestHeaders = headersToObject(filterHeaders(request.requestHeaders, includeSensitive));
        break;
      case "responseHeaders":
        output.responseHeaders = headersToObject(filterHeaders(request.responseHeaders, includeSensitive));
        break;
      case "requestBody":
        output.requestBody = maybeTruncate(request.requestBody || "");
        break;
      case "size":
        if (!options.compact) output.size = formatBytes(request.sizeBytes);
        output.sizeBytes = request.sizeBytes;
        break;
      case "time":
        if (!options.compact) output.time = formatMs(request.timeMs);
        output.timeMs = request.timeMs;
        break;
      default:
        output[field] = request[field] ?? "";
    }
  }

  return output;
}

function buildCurl(request, includeSensitive, truncateBodies, limit = MAX_EXPORT_BODY_BYTES) {
  // Multipart parameters from HAR lack file bytes and the original boundary.
  if (request.hasFormSummary) return "[cURL unavailable: missing raw form body]";
  const parts = ["curl"];
  parts.push(shellQuote(request.url));

  if (request.method && request.method.toUpperCase() !== "GET") {
    parts.push("-X", shellQuote(request.method.toUpperCase()));
  }

  for (const header of filterHeaders(request.requestHeaders, includeSensitive)) {
    if (!header.name) {
      continue;
    }
    parts.push("-H", shellQuote(`${header.name}: ${header.value}`));
  }

  if (request.requestBody) {
    const body = truncateBodies ? truncateBody(request.requestBody, limit) : request.requestBody;
    parts.push("--data-raw", shellQuote(body));
  }

  return parts.join(" ");
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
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

function toMarkdown(rows, fields) {
  return rows.map((row, index) => {
    const lines = [`## Request ${index + 1}`];
    for (const field of fields) {
      const value = row[field];
      lines.push(`### ${field}`);
      if (typeof value === "object" && value !== null) {
        const jsonValue = JSON.stringify(value, null, 2);
        const fence = getCodeFence(jsonValue);
        lines.push(`${fence}json`);
        lines.push(jsonValue);
        lines.push(fence);
      } else if (field.toLowerCase().includes("body") || field === "curlRequest") {
        const textValue = value == null ? "" : String(value);
        const fence = getCodeFence(textValue);
        lines.push(fence);
        lines.push(textValue);
        lines.push(fence);
      } else {
        lines.push(value == null || value === "" ? "-" : String(value));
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

// Embed validated JSON containers directly, keeping number literals (including
// 64-bit identifiers), key order and whitespace inside strings intact.
function compactValue(key, value, limit) {
  if ((key === "requestBody" || key === "responseBody") && /^\s*[{\[]/.test(value)) {
    try {
      JSON.parse(value);
      const minified = value.replace(/"(?:[^"\\]|\\.)*"|\s+/g, (part) => part[0] === '"' ? part : "");
      const body = limit ? truncateBody(minified, limit) : minified;
      return body === minified ? body : JSON.stringify(body);
    } catch {
      // Non-JSON and truncated bodies remain quoted text.
    }
  }
  if (limit && (key === "requestBody" || key === "responseBody")) value = truncateBody(value, limit);
  return JSON.stringify(value);
}

function compactRow(row, limit) {
  const parts = [];
  for (const [key, value] of Object.entries(row)) {
    if (value === "" || (value && typeof value === "object" && !Object.keys(value).length)) continue;
    parts.push(JSON.stringify(key) + ":" + compactValue(key, value, limit));
  }
  return "{" + parts.join(",") + "}";
}

function serializeExport(requests, fields, format, options = {}) {
  const compact = format === "compact";
  const rows = requests.map((request) => buildExportObject(request, fields, { ...options, compact }));
  if (compact) {
    const limit = options.truncateBodies === false ? 0 : COMPACT_BODY_BYTES;
    return "[" + rows.map((row) => compactRow(row, limit)).join(",") + "]";
  }
  return format === "markdown" ? toMarkdown(rows, fields) : JSON.stringify(rows, null, 2);
}
