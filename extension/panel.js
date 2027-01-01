"use strict";

function t(key, ...args) {
  try {
    const chromeRef = globalThis.chrome;
    if (chromeRef?.i18n?.getMessage) {
      return chromeRef.i18n.getMessage(key, args) || key;
    }
  } catch {
    // Extension context invalidated (e.g. after reload); fall back to key.
  }
  return key;
}

function applyI18n(root) {
  const scope = root || document;
  for (const el of scope.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of scope.querySelectorAll("[data-i18n-title]")) {
    el.title = t(el.dataset.i18nTitle);
  }
  for (const el of scope.querySelectorAll("[data-i18n-placeholder]")) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  }
  for (const el of scope.querySelectorAll("[data-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  }
}

const requestNormalizer = NetworkExporterShared.createRequestNormalizer();
const getTypeGroup = NetworkExporterShared.getTypeGroup;

const CANONICAL_FIELD_ORDER = NetworkExporterShared.EXPORT_FIELDS;

const narrowPanel = globalThis.matchMedia?.("(max-width: 760px)");
let drawerOpen = false;
let detailsClosed = false;
const state = {
  requests: [],
  selectedIds: new Set(),
  isRecording: true,
  preserveLog: false,
  isExportCollapsed: false,
  activeType: "all",
  activeRequestId: "",
  activeDetailTab: "headers",
  filterText: "",
  invertFilter: false,
  excludeExtensionRequests: true,
  statusFilter: "",
  // UI row order of export fields; the export follows the checked fields'
  // relative order within this list.
  fieldOrder: CANONICAL_FIELD_ORDER.slice()
};

let captureStore = null;
let unsubscribeCaptureStore = null;

const els = {
  content: document.getElementById("content"),
  recordToggle: document.getElementById("recordToggle"),
  clearRequests: document.getElementById("clearRequests"),
  filterToggle: document.getElementById("filterToggle"),
  filterPanel: document.getElementById("filterPanel"),
  filterInput: document.getElementById("filterInput"),
  preserveLog: document.getElementById("preserveLog"),
  invertFilter: document.getElementById("invertFilter"),
  excludeExtensionRequests: document.getElementById("excludeExtensionRequests"),
  statusFilter: document.getElementById("statusFilter"),
  typeChips: document.getElementById("typeChips"),
  requestRows: document.getElementById("requestRows"),
  requestCount: document.getElementById("requestCount"),
  statusSummary: document.getElementById("statusSummary"),
  selectedCount: document.getElementById("selectedCount"),
  selectAll: document.getElementById("selectAll"),
  detailTabs: document.getElementById("detailTabs"),
  detailName: document.getElementById("detailName"),
  detailUrl: document.getElementById("detailUrl"),
  detailContent: document.getElementById("detailContent"),
  exportPane: document.getElementById("exportPane"),
  toggleExportPane: document.getElementById("toggleExportPane"),
  selectDefaults: document.getElementById("selectDefaults"),
  selectFullFields: document.getElementById("selectFullFields"),
  includeSensitiveHeaders: document.getElementById("includeSensitiveHeaders"),
  copyCompact: document.getElementById("copyCompact"),
  copyJson: document.getElementById("copyJson"),
  copyMarkdown: document.getElementById("copyMarkdown"),
  packTables: document.getElementById("packTables"),
  truncateLargeBodies: document.getElementById("truncateLargeBodies"),
  fieldList: document.getElementById("fieldList"),
  statusMessage: document.getElementById("statusMessage")
};

function init() {
  bindEvents();
  narrowPanel?.addEventListener("change", renderExportPane);
  if (document.documentElement) document.documentElement.lang = globalThis.chrome?.i18n?.getUILanguage?.() || "en";

  try {
    applyI18n();
  } catch {
    // Extension context invalidated — fall back to raw data-i18n values.
  }

  createFieldControls();

  applyPersistedSettingsToUi();

  if (globalThis.NetworkExporterPendingStore) {
    attachNetworkExporterStore(globalThis.NetworkExporterPendingStore);
    return;
  }

  render();
  updateCaptureControls();
  if (!hasDevToolsApi()) {
    setStatus(t("msg_open_in_devtools"));
  } else {
    try {
      if (!globalThis.chrome?.devtools?.network) {
        setStatus(t("msg_api_unavailable"));
        return;
      }
    } catch {
      // chrome access itself can throw when context is invalidated
    }
    setStatus(t("msg_waiting"));
  }
}

function hasDevToolsApi() {
  return Boolean(globalThis.chrome?.devtools);
}

function attachNetworkExporterStore(store) {
  if (!store || captureStore === store) {
    return;
  }

  if (unsubscribeCaptureStore) {
    unsubscribeCaptureStore();
  }

  captureStore = store;
  // The first snapshot is synchronous. Batch subsequent updates in the
  // panel (the background DevTools page can be hidden).
  let first = true;
  let pending;
  unsubscribeCaptureStore = captureStore.subscribe((snapshot) => {
    if (first || typeof globalThis.requestAnimationFrame !== "function") {
      first = false;
      applyCaptureSnapshot(snapshot);
      return;
    }
    if (!pending) {
      globalThis.requestAnimationFrame(() => {
        if (captureStore === store) applyCaptureSnapshot(pending);
        pending = null;
      });
    }
    pending = snapshot;
  });
  setStatus("");
}

function applyCaptureSnapshot(snapshot) {
  const nextRequests = Array.isArray(snapshot.requests) ? snapshot.requests : [];
  const nextIds = new Set(nextRequests.map((request) => request.id));

  state.requests = nextRequests;
  state.isRecording = Boolean(snapshot.isRecording);
  state.preserveLog = Boolean(snapshot.preserveLog);

  for (const selectedId of Array.from(state.selectedIds)) {
    if (!nextIds.has(selectedId)) {
      state.selectedIds.delete(selectedId);
    }
  }

  if (state.activeRequestId && !nextIds.has(state.activeRequestId)) {
    state.activeRequestId = "";
  }

  updateCaptureControls();
  render();
}

function updateCaptureControls() {
  els.recordToggle.classList.toggle("active", state.isRecording);
  els.recordToggle.title = state.isRecording ? t("pause_title") : t("record_title");
  els.recordToggle.setAttribute("aria-label", els.recordToggle.title);
  els.preserveLog.checked = state.preserveLog;
}

function getSettingsStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

// Restores persisted preferences into state + UI. Mirrors Chrome DevTools,
// which persists long-lived Network panel preferences (preserve log, invert,
// hide extensions, filter text, type filters) across browser restarts.
//
// Deliberately NOT restored:
// - includeSensitiveHeaders: always starts unchecked so a stale toggle can
//   not silently leak Cookie/Authorization headers into later exports.
// - isRecording: always starts recording (same reasoning as devtools.js).
// - selection / active request / detail tab: they reference capture data that
//   never survives a DevTools session anyway.
function applyPersistedSettingsToUi() {
  const settings = NetworkExporterShared.loadPersistedSettings(getSettingsStorage());

  state.preserveLog = settings.preserveLog;
  state.invertFilter = settings.invertFilter;
  state.excludeExtensionRequests = settings.excludeExtensionRequests;
  state.filterText = settings.filterText.trim().toLowerCase();
  state.activeType = settings.activeType;
  state.statusFilter = settings.statusFilter;
  state.isExportCollapsed = settings.isExportCollapsed;

  els.preserveLog.checked = settings.preserveLog;
  els.invertFilter.checked = settings.invertFilter;
  els.excludeExtensionRequests.checked = settings.excludeExtensionRequests;
  els.filterInput.value = settings.filterText;
  els.statusFilter.value = settings.statusFilter;
  els.truncateLargeBodies.checked = settings.truncateLargeBodies;
  if (els.packTables) els.packTables.checked = settings.packTables;

  for (const chip of els.typeChips.querySelectorAll("[data-type]")) {
    chip.classList.toggle("active", chip.dataset.type === state.activeType);
    chip.setAttribute("aria-pressed", String(chip.dataset.type === state.activeType));
  }

  const exportFields = new Set(settings.exportFields);
  for (const input of getFieldInputs()) {
    input.checked = exportFields.has(input.dataset.field);
  }

  // Keep the saved order of selected fields within each group. Unselected
  // fields follow them in canonical order.
  const persistedOrder = new Set(settings.exportFields);
  state.fieldOrder = groupFields([
    ...settings.exportFields,
    ...CANONICAL_FIELD_ORDER.filter((field) => !persistedOrder.has(field))
  ]);
  syncFieldChipOrder();

  renderExportPane();
}

function collectPanelSettings() {
  return {
    preserveLog: state.preserveLog,
    invertFilter: state.invertFilter,
    excludeExtensionRequests: state.excludeExtensionRequests,
    filterText: els.filterInput.value,
    activeType: state.activeType,
    statusFilter: state.statusFilter,
    isExportCollapsed: state.isExportCollapsed,
    exportFields: getSelectedFields(),
    packTables: Boolean(els.packTables?.checked),
    truncateLargeBodies: els.truncateLargeBodies.checked
  };
}

function savePanelSettings() {
  NetworkExporterShared.persistSettings(getSettingsStorage(), collectPanelSettings());
}

function clearSelection() {
  state.selectedIds.clear();
}

function bindEvents() {
  els.recordToggle.addEventListener("click", () => {
    const nextRecording = !state.isRecording;
    state.isRecording = nextRecording;
    updateCaptureControls();
    if (captureStore) {
      captureStore.setRecording(nextRecording);
    }
    setStatus(state.isRecording ? t("msg_recording_enabled") : t("msg_recording_paused"));
  });

  els.clearRequests.addEventListener("click", () => {
    if (captureStore) {
      captureStore.clear();
    } else {
      state.requests = [];
      state.selectedIds.clear();
      state.activeRequestId = "";
      render();
    }
    setStatus(t("msg_cleared"));
  });

  els.preserveLog.addEventListener("change", () => {
    state.preserveLog = els.preserveLog.checked;
    if (captureStore) {
      // The capture store owns this setting (it must apply from DevTools open,
      // before this panel is selected) and persists it in setPreserveLog().
      captureStore.setPreserveLog(state.preserveLog);
    } else {
      savePanelSettings();
    }
    setStatus(state.preserveLog ? t("msg_preserve_on") : t("msg_preserve_off"));
  });

  els.exportPane.addEventListener("click", (event) => {
    if (els.exportPane.classList.contains("collapsed") && !event.target.closest("button")) {
      els.toggleExportPane.click();
    }
  });
  document.addEventListener?.("keydown", (event) => {
    if (event.key === "Escape" && narrowPanel?.matches && drawerOpen) {
      els.toggleExportPane.click();
      els.toggleExportPane.focus();
    }
  });
  els.toggleExportPane.addEventListener("click", () => {
    if (narrowPanel?.matches) {
      drawerOpen = !drawerOpen;
      renderExportPane();
      return;
    }
    state.isExportCollapsed = !state.isExportCollapsed;
    renderExportPane();
    savePanelSettings();
  });

  els.filterToggle.addEventListener("click", () => {
    els.filterPanel.classList.toggle("hidden");
    els.filterToggle.classList.toggle("active", !els.filterPanel.classList.contains("hidden"));
  });

  els.filterInput.addEventListener("input", () => {
    state.filterText = els.filterInput.value.trim().toLowerCase();
    clearSelection();
    render();
    savePanelSettings();
  });

  els.invertFilter.addEventListener("change", () => {
    state.invertFilter = els.invertFilter.checked;
    clearSelection();
    render();
    savePanelSettings();
  });

  els.excludeExtensionRequests.addEventListener("change", () => {
    state.excludeExtensionRequests = els.excludeExtensionRequests.checked;
    clearSelection();
    render();
    savePanelSettings();
  });

  els.statusFilter.addEventListener("change", () => {
    state.statusFilter = els.statusFilter.value;
    clearSelection();
    render();
    savePanelSettings();
  });

  els.typeChips.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-type]");
    if (!chip) {
      return;
    }

    state.activeType = chip.dataset.type;
    for (const item of els.typeChips.querySelectorAll("[data-type]")) {
      item.classList.toggle("active", item === chip);
      item.setAttribute("aria-pressed", String(item === chip));
    }
    clearSelection();
    render();
    savePanelSettings();
  });

  els.selectAll.addEventListener("change", () => {
    const visible = getVisibleRequests();
    if (els.selectAll.checked) {
      for (const request of visible) {
        state.selectedIds.add(request.id);
      }
    } else {
      for (const request of visible) {
        state.selectedIds.delete(request.id);
      }
    }
    render();
  });

  els.requestRows.addEventListener("change", (event) => {
    const input = event.target.closest("input[type='checkbox'][data-id]");
    if (!input) {
      return;
    }

    if (input.checked) {
      state.selectedIds.add(input.dataset.id);
    } else {
      state.selectedIds.delete(input.dataset.id);
    }
    render();
  });

  els.requestRows.addEventListener("click", (event) => {
    if (event.target.closest("input")) {
      return;
    }

    const row = event.target.closest("tr[data-id]");
    if (!row) {
      return;
    }

    detailsClosed = false;
    state.activeRequestId = row.dataset.id;
    render();
  });

  document.getElementById("closeDetail")?.addEventListener("click", () => {
    detailsClosed = true;
    render();
  });
  els.requestRows.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches("tr")) event.target.click();
  });
  els.detailTabs.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    const tabs = Array.from(els.detailTabs.querySelectorAll("button"));
    const index = tabs.indexOf(event.target);
    const next = tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    next.focus();
    next.click();
  });
  els.detailTabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-detail-tab]");
    if (!tab) {
      return;
    }

    state.activeDetailTab = tab.dataset.detailTab;
    renderDetail();
  });

  els.selectDefaults.addEventListener("click", () => {
    const defaultFields = new Set(NetworkExporterShared.DEFAULT_EXPORT_FIELDS);
    for (const input of getFieldInputs()) {
      input.checked = defaultFields.has(input.dataset.field);
    }
    // Defaults resets the full field configuration: the default set *and* the
    // canonical order.
    state.fieldOrder = CANONICAL_FIELD_ORDER.slice();
    syncFieldChipOrder();
    savePanelSettings();
    setStatus(t("msg_defaults_selected"));
  });

  els.selectFullFields.addEventListener("click", () => {
    for (const input of getFieldInputs()) {
      input.checked = true;
    }
    // Programmatic checked changes fire no `change` event — refresh the
    // badges and dimming explicitly, or every pill stays visually stale.
    renderOrderBadges();
    savePanelSettings();
    setStatus(t("msg_full_selected"));
  });

  // A group checkbox selects fields without granting access to sensitive headers.
  els.fieldList?.addEventListener("change", (event) => {
    const group = event.target?.dataset?.selectGroup;
    if (group) {
      for (const input of getFieldInputs()) {
        if (FIELD_GROUP[input.dataset.field] === group) input.checked = event.target.checked;
      }
    }
    if (group || event.target?.dataset?.field != null) {
      savePanelSettings();
      renderOrderBadges();
    }
  });

  // Reordering stops at group boundaries.
  els.fieldList?.addEventListener("click", (event) => {
    const button = event.target?.closest?.("[data-move]");
    if (!button || button.disabled) {
      return;
    }
    moveFieldBy(button.dataset.fieldName, button.dataset.move === "up" ? -1 : 1);
    button.focus?.();
    button.scrollIntoView?.({block: "nearest"});
  });

  els.includeSensitiveHeaders.addEventListener("change", () => setStatus(""));
  els.packTables?.addEventListener("change", savePanelSettings);
  els.truncateLargeBodies?.addEventListener("change", () => {
    savePanelSettings();
  });

  els.copyCompact?.addEventListener("click", () => copyExport("compact"));

  els.copyJson.addEventListener("click", () => {
    copyExport("json");
  });

  els.copyMarkdown.addEventListener("click", () => {
    copyExport("markdown");
  });
}

function normalizeRequest(entry) {
  return requestNormalizer.normalizeRequest(entry);
}

function getVisibleRequests() {
  return state.requests.filter((request) => {
    if (state.excludeExtensionRequests && isExtensionRequest(request)) {
      return state.invertFilter;
    }

    const matchesType = state.activeType === "all" || request.typeGroup === state.activeType;
    const matchesStatus = matchesStatusFilter(request);
    const matchesText = matchesFilterText(request);
    const matched = matchesType && matchesStatus && matchesText;
    return state.invertFilter ? !matched : matched;
  });
}

function isExtensionRequest(request) {
  return String(request.url || "").startsWith("chrome-extension://")
    || String(request.url || "").startsWith("moz-extension://")
    || String(request.url || "").startsWith("safari-web-extension://");
}

const { isFailedRequest, isClientErrorRequest, isServerErrorRequest, isErrorRequest } = NetworkExporterShared;

function matchesStatusFilter(request) {
  if (!state.statusFilter) {
    return true;
  }
  if (state.statusFilter === "failed") {
    return isFailedRequest(request);
  }
  if (state.statusFilter === "errors") {
    return isErrorRequest(request);
  }
  return String(request.statusCode || "").startsWith(state.statusFilter);
}

function matchesFilterText(request) {
  if (!state.filterText) {
    return true;
  }

  const text = state.filterText;
  const exact = parseExactFilter(text);
  if (exact) {
    return matchesExactFilter(request, exact);
  }

  return getSearchText(request).includes(text);
}

function parseExactFilter(text) {
  const match = text.match(/^([a-z-]+):(.*)$/);
  if (!match) {
    return null;
  }
  return {
    key: match[1],
    value: match[2].trim()
  };
}

function matchesExactFilter(request, filter) {
  if (!filter.value) {
    return true;
  }

  const value = filter.value.toLowerCase();
  switch (filter.key) {
    case "url":
      return request.url.toLowerCase().includes(value);
    case "name":
      return request.name.toLowerCase().includes(value);
    case "method":
      return request.method.toLowerCase() === value;
    case "status":
    case "status-code":
      return String(request.statusCode || "").startsWith(value);
    case "domain":
      return getDomain(request.url).toLowerCase().includes(value);
    case "type":
      return request.type.toLowerCase().includes(value) || request.typeGroup.toLowerCase().includes(value);
    case "mime":
    case "mime-type":
      return request.mimeType.toLowerCase().includes(value);
    default:
      return getSearchText(request).includes(`${filter.key}:${filter.value}`.toLowerCase());
  }
}

function getSearchText(request) {
  return [
    request.url,
    request.name,
    request.method,
    request.statusCode,
    request.type,
    request.mimeType,
    getDomain(request.url),
    request.initiator
  ].join(" ").toLowerCase();
}

function render() {
  const visible = getVisibleRequests();
  const selectedVisible = visible.filter((request) => state.selectedIds.has(request.id));
  const activeVisible = visible.some((request) => request.id === state.activeRequestId);
  if (!activeVisible) state.activeRequestId = visible[0]?.id || "";
  const showDetails = !detailsClosed && Boolean(state.activeRequestId);
  els.content.classList.toggle("no-detail", !showDetails);
  const empty = document.getElementById("empty");
  if (empty) {
    empty.hidden = visible.length > 0;
    document.getElementById("emptyTitle").textContent = state.requests.length ? t("empty_filter")
      : state.isRecording ? t("empty_title") : t("msg_recording_paused");
    document.getElementById("emptyHint").textContent = !state.requests.length && state.isRecording ? t("empty_hint") : "";
  }

  // Reuse unchanged rows to preserve focus and avoid rebuilding the table
  // every time DevTools delivers a response body.
  const rows = els.requestRows;
  for (const [index, request] of visible.entries()) {
    const existing = rows.children[index];
    const columns = [request.id, request.name, request.url, request.method, request.statusCode,
      request.statusText, request.type, request.sizeBytes, request.timeMs, request.initiator];
    if (!existing?.columns || columns.some((value, i) => value !== existing.columns[i])) {
      const row = renderRow(request);
      row.columns = columns;
      if (existing) existing.replaceWith(row);
      else rows.appendChild(row);
    } else {
      existing.classList.toggle("active", showDetails && state.activeRequestId === request.id);
      existing.classList.toggle("selected", state.selectedIds.has(request.id));
      existing.children[0].children[0].checked = state.selectedIds.has(request.id);
    }
  }
  while (rows.children.length > visible.length) rows.lastElementChild.remove();

  els.requestCount.textContent = t("request_count", visible.length, state.requests.length);
  els.selectedCount.textContent = t("selected_count", state.selectedIds.size);
  const count = document.getElementById("exportCount");
  if (count) count.textContent = String(state.selectedIds.size);
  els.selectAll.disabled = !visible.length;
  els.selectAll.checked = visible.length > 0 && selectedVisible.length === visible.length;
  els.selectAll.indeterminate = selectedVisible.length > 0 && selectedVisible.length < visible.length;
  renderStatusSummary(visible);
  renderExportPane();
  if (showDetails) {
    renderDetail();
  } else {
    els.detailContent.lastKey = null;
    els.detailContent.textContent = els.detailName.textContent = els.detailUrl.textContent = els.detailUrl.title = "";
  }
}

function renderStatusSummary(requests) {
  if (!els.statusSummary) {
    return;
  }

  const summary = computeStatusSummary(requests);
  els.statusSummary.innerHTML = "";
  els.statusSummary.appendChild(createStatusChip(t("chip_errors"), summary.errors, "strong", t("chip_errors")));
  els.statusSummary.appendChild(createStatusChip("4xx", summary.clientErrors, "client", "4xx"));
  els.statusSummary.appendChild(createStatusChip("5xx", summary.serverErrors, "server", "5xx"));
  els.statusSummary.appendChild(createStatusChip(t("chip_failed"), summary.failed, "failed", t("chip_failed")));
}

function createStatusChip(label, count, variant, title) {
  const chip = document.createElement("span");
  chip.className = `status-chip ${variant}`.trim();
  chip.title = title;

  const dot = document.createElement("span");
  dot.className = "status-dot";
  chip.appendChild(dot);

  const text = document.createElement("span");
  text.textContent = `${label}: ${count}`;
  chip.appendChild(text);

  return chip;
}

function computeStatusSummary(requests) {
  const summary = {
    clientErrors: 0,
    serverErrors: 0,
    failed: 0,
    errors: 0
  };

  for (const request of requests) {
    if (isFailedRequest(request)) {
      summary.failed += 1;
    } else if (isServerErrorRequest(request)) {
      summary.serverErrors += 1;
    } else if (isClientErrorRequest(request)) {
      summary.clientErrors += 1;
    }
  }

  summary.errors = summary.clientErrors + summary.serverErrors + summary.failed;
  return summary;
}

function renderExportPane() {
  const collapsed = narrowPanel?.matches ? !drawerOpen : state.isExportCollapsed;
  els.content.classList.toggle("export-collapsed", collapsed);
  els.exportPane.classList.toggle("collapsed", collapsed);
  const requests = document.querySelector?.(".request-pane");
  if (requests) requests.inert = Boolean(narrowPanel?.matches && !collapsed);
  els.toggleExportPane.title = collapsed ? t("export_expand") : t("export_collapse");
  els.toggleExportPane.setAttribute("aria-label", els.toggleExportPane.title);
  els.toggleExportPane.setAttribute("aria-expanded", String(!collapsed));
}

function renderRow(request) {
  const tr = document.createElement("tr");
  const statusClass = getStatusClass(request);
  tr.dataset.id = request.id;
  tr.tabIndex = 0;
  if (statusClass) {
    tr.classList.toggle(statusClass, true);
  }
  tr.classList.toggle("selected", state.selectedIds.has(request.id));
  tr.classList.toggle("active", !detailsClosed && state.activeRequestId === request.id);

  const checkboxCell = document.createElement("td");
  checkboxCell.className = "select-col";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.dataset.id = request.id;
  checkbox.checked = state.selectedIds.has(request.id);
  checkbox.setAttribute("aria-label", `${t("th_name")}: ${request.name}`);
  checkboxCell.appendChild(checkbox);
  tr.appendChild(checkboxCell);

  appendCell(tr, request.name, request.url);
  appendCell(tr, request.method, null, "method-" + request.method);
  appendCell(tr, request.statusCode || request.statusText || t("chip_failed"), null, `status-cell ${statusClass}`.trim());
  appendCell(tr, request.type || "-");
  appendCell(tr, formatBytes(request.sizeBytes));
  appendCell(tr, formatMs(request.timeMs));
  appendCell(tr, request.initiator || "-");
  appendCell(tr, request.url);

  return tr;
}

function getStatusClass(request) {
  if (isFailedRequest(request)) {
    return "status-failed";
  }
  if (isServerErrorRequest(request)) {
    return "status-server-error";
  }
  if (isClientErrorRequest(request)) {
    return "status-client-error";
  }
  return "";
}

function appendCell(row, text, title, className = "") {
  const td = document.createElement("td");
  if (className) {
    td.className = className;
  }
  td.textContent = text == null || text === "" ? "-" : String(text);
  td.title = title || td.textContent;
  row.appendChild(td);
}

function getSelectedRequests() {
  return state.requests.filter((request) => state.selectedIds.has(request.id));
}

// Fallback for environments where the async Clipboard API is disabled by a
// Permissions-Policy on an embedding document — e.g. DevTools running inside
// an IDE webview (VS Code browser preview, remote-debugging containers), where
// our panel is a nested cross-origin iframe that never receives an
// `allow="clipboard-write"` delegation. The legacy synchronous
// document.execCommand("copy") path is not governed by that policy and still
// works inside a user gesture. It is deprecated, but it is a pure fallback:
// if it is ever removed or fails, behavior degrades to exactly today's
// (the copy-failed status), never worse.
function copyViaExecCommand(text) {
  let textarea = null;
  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    // readonly keeps mobile browsers from opening the keyboard; fixed
    // off-screen placement avoids scrolling the panel.
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    return Boolean(ok);
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

async function copyExport(format) {
  const selected = getSelectedRequests();
  if (!selected.length) {
    setStatus(t("msg_select_request"));
    return;
  }

  const fields = getSelectedFields();
  if (!fields.length) {
    setStatus(t("msg_select_field"));
    return;
  }

  const stats = {};
  let text;
  try {
    text = serializeExport(selected, fields, format, {
      stats,
      packTables: Boolean(els.packTables?.checked),
      includeSensitive: els.includeSensitiveHeaders.checked,
      truncateBodies: els.truncateLargeBodies.checked
    });
  } catch (error) {
    setStatus(t("msg_build_failed", error.message));
    return;
  }

  const byteLength = NetworkExporterShared.getByteLength(text);
  const tokenCount = NetworkExporterShared.estimateTokens(text);

  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    // Blocked by a Permissions-Policy (or the document lost focus). Retry via
    // the legacy synchronous path before giving up.
    if (!copyViaExecCommand(text)) {
      setStatus(t("msg_copy_failed", error.message));
      return;
    }
  }
  renderCopyResult(selected.length, format === "compact" ? "Compact JSON" : format === "json" ? "JSON" : "Markdown", byteLength, tokenCount, stats);
}

function renderCopyResult(selectedCount, format, byteLength, tokenCount, stats) {
  const host = els.statusMessage;
  host.textContent = "";

  const requestWord = selectedCount === 1 ? t("msg_request_one") : t("msg_request_many");

  host.appendChild(document.createTextNode(`${t("msg_copied")} `));
  host.appendChild(createMetricChip(`${selectedCount} ${requestWord}`));
  host.appendChild(document.createTextNode(` ${t("msg_as")} ${format} · `));
  host.appendChild(createMetricChip(formatBytes(byteLength)));
  host.appendChild(document.createTextNode(" · "));
  host.appendChild(createMetricChip(`~${tokenCount.toLocaleString()} tokens`, getTokenTier(tokenCount)));
  if (stats.truncated) {
    host.appendChild(createMetricChip(" · " + t("body_cut"), "tier-warn"));
  } else if (stats.regularBytes > byteLength) {
    const savings = Math.round(100 * (1 - byteLength / stats.regularBytes));
    host.appendChild(createMetricChip(" · " + t("byte_savings", String(savings)), "tier-good"));
  }
}

function createMetricChip(label, variant) {
  const chip = document.createElement("span");
  chip.className = variant ? `metric-chip ${variant}` : "metric-chip";
  chip.textContent = label;
  return chip;
}

function getTokenTier(tokenCount) {
  if (tokenCount < 1000) return "tier-good";
  if (tokenCount < 8000) return "tier-warn";
  if (tokenCount < 16000) return "tier-hot";
  return "tier-bad";
}

function getDomain(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function setStatus(message) {
  els.statusMessage.textContent = message;
}

init();

globalThis.attachNetworkExporterStore = attachNetworkExporterStore;

globalThis.NetworkExporterInternals = {
  state,
  clearSelection,
  attachNetworkExporterStore,
  applyCaptureSnapshot,
  applyPersistedSettingsToUi,
  collectPanelSettings,
  savePanelSettings,
  copyViaExecCommand,
  getFieldInputs,
  moveFieldTo,
  moveFieldBy,
  syncFieldChipOrder,
  getOrderBadges,
  renderOrderBadges,
  createFieldControls,
  normalizeRequest,
  getTypeGroup,
  getVisibleRequests,
  getByteLength: NetworkExporterShared.getByteLength,
  estimateTokens: NetworkExporterShared.estimateTokens,
  getTokenTier,
  createMetricChip,
  isExtensionRequest,
  isFailedRequest,
  isClientErrorRequest,
  isServerErrorRequest,
  isErrorRequest,
  getStatusClass,
  computeStatusSummary,
  renderStatusSummary,
  renderExportPane,
  getDetailText,
  formatHeadersDetail,
  formatPayloadDetail,
  formatResponseDetail,
  formatMetaDetail,
  formatMaybeJson,
  matchesStatusFilter,
  matchesFilterText,
  parseExactFilter,
  matchesExactFilter,
  serializeExport,
  buildExportObject,
  filterHeaders,
  headersToObject,
  maybeDecodeResponseBody,
  truncateBody,
  clampStoredBody,
  isLikelyBinaryMimeType,
  toMarkdown,
  getCodeFence,
  formatBytes,
  formatMs,
  getDomain
};
