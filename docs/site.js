"use strict";

const language = document.querySelector("#language");
const query = new URLSearchParams(location.search);
const zh = query.has("lang") ? query.get("lang") === "zh" : navigator.language.startsWith("zh");
if (zh) {
  document.documentElement.lang = "zh-CN";
  for (const el of document.querySelectorAll("[data-zh]")) el.textContent = el.dataset.zh;
  language.textContent = "EN";
  document.querySelector("#preview").alt = "扩展面板展示勾选的三个示例请求和 JSON 响应";
}
language.onclick = () => {
  query.set("lang", zh ? "en" : "zh");
  location.search = query;
};

function switcher(key, render) {
  const buttons = document.querySelectorAll("[data-" + key + "]");
  for (const button of buttons) {
    button.onclick = () => {
      for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
      render(button.dataset[key]);
    };
  }
  buttons[0].click();
}
switcher("mode", mode => {
  const path = "assets/" + (zh ? "zh-" : "") + mode + ".png";
  document.querySelector("#preview").src = path;
  document.querySelector("#full").href = path;
});
switcher("format", format => {
  const compact = format === "compact";
  const body = {error: "Access denied", code: "insufficient_role"};
  const row = {
    method: "GET",
    url: "https://api.example.com/v1/settings",
    ...(!compact && {requestBody: ""}),
    statusCode: 403,
    responseBody: compact ? body : JSON.stringify(body)
  };
  const output = JSON.stringify([row], null, compact ? 0 : 2);
  document.querySelector("#sampleText").textContent = output;
  document.querySelector("#bytes").textContent = new TextEncoder().encode(output).length + " B";
});
