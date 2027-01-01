"use strict";

// Checkbox inputs in the user's current field order. `data-field` lives only
// on the checkboxes (chips and move buttons use data-field-name), so this
// selector never picks up the reorder affordances.
function getFieldInputs() {
  const inputs = Array.from(document.querySelectorAll("[data-field]"));
  const order = state.fieldOrder;
  if (!order.length) {
    return inputs;
  }
  const byField = new Map(inputs.map((input) => [input.dataset.field, input]));
  const seen = new Set();
  const ordered = [];
  for (const field of order) {
    const input = byField.get(field);
    if (input) {
      seen.add(field);
      ordered.push(input);
    }
  }
  for (const input of inputs) {
    if (!seen.has(input.dataset.field)) {
      ordered.push(input);
    }
  }
  return ordered;
}

function getChips() {
  return Array.from(els.fieldList?.querySelectorAll?.(".field-chip") || []);
}

// Reorders the real DOM chips to match state.fieldOrder. appendChild on an
// existing node moves it, so one pass re-sequences the whole list.
function syncFieldChipOrder() {
  const list = els.fieldList;
  if (!list || typeof list.querySelectorAll !== "function") {
    return;
  }
  const byField = new Map(getChips().map((chip) => [chip.dataset.fieldName, chip]));
  if (!byField.size) {
    updateMoveButtonStates();
    renderOrderBadges();
    return;
  }
  for (const field of state.fieldOrder) {
    const chip = byField.get(field);
    if (chip) {
      list.appendChild(chip);
    }
  }
  updateMoveButtonStates();
  renderOrderBadges();
}

function updateMoveButtonStates() {
  const first = state.fieldOrder[0];
  const last = state.fieldOrder[state.fieldOrder.length - 1];
  for (const button of Array.from(els.fieldList?.querySelectorAll?.("[data-move]") || [])) {
    if (button.dataset.move === "up") {
      button.disabled = button.dataset.fieldName === first;
    } else if (button.dataset.move === "down") {
      button.disabled = button.dataset.fieldName === last;
    }
  }
}

// The single reorder primitive for move buttons (±1). Returns false and
// writes nothing when nothing moves.
function moveFieldTo(field, targetIndex) {
  const from = state.fieldOrder.indexOf(field);
  if (from === -1) {
    return false;
  }
  const to = Math.max(0, Math.min(state.fieldOrder.length - 1, targetIndex));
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

// Ordinal badges: checked fields get 1..n in export order, unchecked get none.
// The numbers — not grid geometry — carry the sequence meaning, so a wrapping
// multi-column layout never obscures which position a field occupies.
function getOrderBadges() {
  const badges = [];
  let ordinal = 0;
  for (const input of getFieldInputs()) {
    if (input.checked) {
      ordinal += 1;
      badges.push({ field: input.dataset.field, ordinal });
    } else {
      badges.push({ field: input.dataset.field, ordinal: 0 });
    }
  }
  return badges;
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
}

function getSelectedFields() {
  return getFieldInputs()
    .filter((input) => input.checked)
    .map((input) => input.dataset.field);
}

function createFieldControls() {
  const template = document.getElementById("fieldTemplate");
  if (!template?.content) return;
  for (const field of CANONICAL_FIELD_ORDER) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.dataset.fieldName = field;
    row.querySelector("input").dataset.field = field;
    row.querySelector(".field-name").textContent = field;
    for (const button of row.querySelectorAll("button")) {
      button.dataset.fieldName = field;
      button.title = t("field_move_" + button.dataset.move);
      button.setAttribute("aria-label", button.title + " · " + field);
    }
    els.fieldList.appendChild(row);
  }
}
