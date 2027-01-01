"use strict";

// Reuse the same field IDs as saved settings, even when two groups have
// identically named keys such as headers and body.
function getFieldInputs() {
  const inputs = Array.from(document.querySelectorAll("[data-field]"));
  const byId = new Map(inputs.map(input => [input.dataset.field, input]));
  return state.fieldOrder.map(id => byId.get(id)).filter(Boolean);
}

function getChips() {
  return Array.from(els.fieldList?.querySelectorAll?.(".field-chip") || []);
}

function syncFieldChipOrder() {
  const chips = new Map(getChips().map(chip => [chip.dataset.fieldName, chip]));
  for (const field of state.fieldOrder) {
    const chip = chips.get(field);
    if (chip?.parentElement) chip.parentElement.appendChild(chip);
  }
  for (const button of els.fieldList?.querySelectorAll?.("[data-move]") || []) {
    const field = button.dataset.fieldName;
    const index = state.fieldOrder.indexOf(field);
    const neighbor = state.fieldOrder[index + (button.dataset.move === "up" ? -1 : 1)];
    button.disabled = FIELD_GROUP[field] !== FIELD_GROUP[neighbor];
  }
  renderOrderBadges();
}

function moveFieldTo(field, targetIndex) {
  const from = state.fieldOrder.indexOf(field);
  if (from === -1) {
    return false;
  }
  const group = FIELD_GROUP[field];
  const first = state.fieldOrder.findIndex(id => FIELD_GROUP[id] === group);
  const last = first + Object.keys(EXPORT_GROUPS[group]).length - 1;
  const to = Math.max(first, Math.min(last, targetIndex));
  if (to === from) {
    return false;
  }
  state.fieldOrder.splice(from, 1);
  state.fieldOrder.splice(to, 0, field);
  syncFieldChipOrder();
  savePanelSettings();
  return true;
}

function moveFieldBy(field, delta) {
  const from = state.fieldOrder.indexOf(field);
  return from === -1 ? false : moveFieldTo(field, from + delta);
}

function getOrderBadges() {
  const counts = { request: 0, response: 0, metadata: 0 };
  return getFieldInputs().map(input => {
    const field = input.dataset.field;
    return { field, ordinal: input.checked ? ++counts[FIELD_GROUP[field]] : 0 };
  });
}

function renderOrderBadges() {
  const chips = new Map(getChips().map((chip) => [chip.dataset.fieldName, chip]));
  for (const { field, ordinal } of getOrderBadges()) {
    const chip = chips.get(field);
    if (!chip) {
      continue;
    }
    const badge = typeof chip.querySelector === "function"
      ? chip.querySelector(".field-order-badge")
      : null;
    if (badge) {
      badge.textContent = ordinal ? String(ordinal) : "";
    }
    chip.classList.toggle("unchecked", !ordinal);
  }
  for (const section of els.fieldList?.querySelectorAll?.(".field-group") || []) {
    const all = section.querySelectorAll("[data-field]");
    const selected = section.querySelectorAll("[data-field]:checked").length;
    const toggle = section.querySelector("[data-select-group]");
    toggle.checked = selected === all.length;
    toggle.indeterminate = selected > 0 && !toggle.checked;
    section.querySelector(".group-count").textContent = selected + " / " + all.length;
  }
}

function getSelectedFields() {
  return getFieldInputs()
    .filter((input) => input.checked)
    .map((input) => input.dataset.field);
}

function createFieldControls() {
  const template = document.getElementById("fieldTemplate");
  if (!template?.content) return;
  const groupTemplate = document.getElementById("groupTemplate");
  for (const [group, fields] of Object.entries(EXPORT_GROUPS)) {
    const section = groupTemplate.content.firstElementChild.cloneNode(true);
    const toggle = section.querySelector("input");
    const heading = section.querySelector("button");
    const list = section.querySelector(".group-fields");
    const name = t("group_" + group);
    section.querySelector(".group-title").textContent = name;
    toggle.dataset.selectGroup = group;
    toggle.setAttribute("aria-label", t("select_group") + " · " + name);
    list.id = "fields-" + group;
    heading.setAttribute("aria-controls", list.id);
    heading.setAttribute("aria-expanded", "true");
    heading.addEventListener("click", () => {
      list.hidden = !list.hidden;
      heading.setAttribute("aria-expanded", String(!list.hidden));
    });
    for (const [field, key] of Object.entries(fields)) {
      const row = template.content.firstElementChild.cloneNode(true);
      const path = group + "." + key;
      row.dataset.fieldName = field;
      const input = row.querySelector("input");
      input.dataset.field = field;
      input.setAttribute("aria-label", path);
      row.querySelector(".field-name").textContent = key;
      for (const button of row.querySelectorAll("button")) {
        button.dataset.fieldName = field;
        button.title = t("field_move_" + button.dataset.move);
        button.setAttribute("aria-label", button.title + " · " + path);
      }
      list.appendChild(row);
    }
    els.fieldList.appendChild(section);
  }
}
