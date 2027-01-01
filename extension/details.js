"use strict";

function renderDetail() {
  const request = state.requests.find((item) => item.id === state.activeRequestId);

  for (const tab of els.detailTabs.querySelectorAll("[data-detail-tab]")) {
    const active = tab.dataset.detailTab === state.activeDetailTab;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  }

  if (!request) {
    els.detailName.textContent = t("detail_none");
    els.detailUrl.textContent = "";
    els.detailContent.textContent = t("detail_hint");
    return;
  }

  els.detailName.textContent = `${request.method || "-"} ${request.name || request.url || "(unknown)"}`;
  els.detailUrl.textContent = request.url || "";
  els.detailUrl.title = request.url;
  const host = els.detailContent;
  const tab = state.activeDetailTab;
  const key = [request.id, tab, request.method, request.url, request.statusCode, request.statusText, request.mimeType];
  if (tab === "headers") key.push(JSON.stringify([request.requestHeaders, request.responseHeaders]));
  if (tab === "payload") key.push(request.requestBody);
  if (tab === "response") key.push(request.responseBody, request.responseEncoding);
  if (tab === "meta") key.push(formatMetaDetail(request));
  if (host.lastKey?.every((value, index) => value === key[index])) return;
  host.lastKey = key;
  host.textContent = "";
  host.scrollTop = 0;
  if (tab === "headers") {
    for (const [name, pairs] of headerGroups(request)) appendGroup(host, name, pairs);
    return;
  }
  if (tab === "payload") {
    const params = queryParams(request);
    if (params.length) appendGroup(host, t("detail_query"), params);
    if (params.length && !request.requestBody) return;
  }
  const text = getDetailText(request, tab);
  const code = document.createElement("pre");
  host.appendChild(code);
  if (text.length > 32000 || !/^[{\[]/.test(text)) {
    code.textContent = text;
    return;
  }
  // Never insert captured data as HTML.
  const tokens = /"(?:[^"\\]|\\.)*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?/g;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    const value = match[0];
    code.append(text.slice(offset, match.index));
    offset = match.index + value.length;
    const span = document.createElement("span");
    span.className = value[0] !== '"' ? "literal" : text[offset] === ":" ? "key" : "string";
    span.textContent = value;
    code.appendChild(span);
  }
  code.append(text.slice(offset));
}

function appendGroup(host, name, pairs) {
  const section = document.createElement("details");
  section.open = true;
  const title = document.createElement("summary");
  title.textContent = name;
  section.appendChild(title);
  for (const [label, value] of pairs) {
    const line = document.createElement("div");
    const key = document.createElement("span");
    key.textContent = label;
    line.appendChild(key);
    const data = document.createElement("span");
    data.textContent = value;
    line.appendChild(data);
    section.appendChild(line);
  }
  host.appendChild(section);
}

function queryParams(request) {
  try {
    return Array.from(new URL(request.url).searchParams);
  } catch {
    return [];
  }
}

function getDetailText(request, tab) {
  switch (tab) {
    case "headers":
      return formatHeadersDetail(request);
    case "payload":
      return formatPayloadDetail(request);
    case "response":
      return formatResponseDetail(request);
    case "meta":
      return formatMetaDetail(request);
    default:
      return "";
  }
}

function headerGroups(request) {
  const pairs = (headers) => headers.map(({name, value}) => [name, value]);
  return [
    [t("detail_general"), [
      [t("detail_url_label"), request.url],
      [t("detail_method_label"), request.method],
      [t("detail_status_label"), [request.statusCode, request.statusText].filter(Boolean).join(" ") || t("chip_failed")],
      [t("detail_type_label"), request.type],
      [t("detail_mime_label"), request.mimeType]
    ]],
    [t("detail_request_headers"), pairs(request.requestHeaders)],
    [t("detail_response_headers"), pairs(request.responseHeaders)]
  ];
}

function formatHeadersDetail(request) {
  return headerGroups(request).map(([title, pairs]) =>
    [title, ...pairs.map(([key, value]) => key + ": " + value)].join("\n")).join("\n\n");
}

function formatPayloadDetail(request) {
  if (!request.requestBody) {
    return t("detail_no_payload");
  }
  return formatMaybeJson(request.requestBody);
}

function formatResponseDetail(request) {
  const responseBody = maybeDecodeResponseBody(request);
  if (!responseBody) {
    return t("detail_no_response");
  }
  return formatMaybeJson(responseBody);
}

function formatMetaDetail(request) {
  return JSON.stringify({
    name: request.name,
    url: request.url,
    method: request.method,
    statusCode: request.statusCode,
    statusText: request.statusText,
    type: request.type,
    typeGroup: request.typeGroup,
    mimeType: request.mimeType,
    size: formatBytes(request.sizeBytes),
    sizeBytes: request.sizeBytes,
    time: formatMs(request.timeMs),
    timeMs: request.timeMs,
    initiator: request.initiator,
    startedDateTime: request.startedDateTime,
    httpVersion: request.httpVersion,
    timings: request.timings
  }, null, 2);
}

function formatMaybeJson(value) {
  try {
    const parsed = JSON.parse(value);
    // Preserve duplicate keys, large identifiers and numeric precision.
    if (JSON.stringify(parsed) !== compactValue("responseBody", value)) return value;
    return JSON.stringify(parsed, null, 2);
  } catch {
    return value;
  }
}
