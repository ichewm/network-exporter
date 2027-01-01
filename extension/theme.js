"use strict";

// Prefer an explicit DevTools theme. Outside DevTools, track the OS directly.
(() => {
  const root = document.documentElement;
  if (!root) return;
  const system = globalThis.matchMedia("(prefers-color-scheme: dark)");
  function apply(theme) {
    const dark = theme === "dark" || (theme !== "default" && system.matches);
    root.dataset.theme = dark ? "dark" : "light";
  }
  function refresh() {
    try {
      apply(globalThis.chrome?.devtools?.panels?.themeName);
    } catch {
      apply();
    }
  }
  refresh();
  const panels = globalThis.chrome?.devtools?.panels;
  if (panels?.setThemeChangeHandler) panels.setThemeChangeHandler(apply);
  else if (panels?.onThemeChanged) panels.onThemeChanged.addListener(apply);
  system.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
})();
