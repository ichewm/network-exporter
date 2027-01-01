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
  const compact = format !== "regular";
  const table = format === "tables";
  const projects = Array.from({length: 6}, (_, index) => ({
    projectId: index + 1, memberCount: index + 8, archived: index === 2
  }));
  const body = table ? { columns: Object.keys(projects[0]), rows: projects.map(Object.values) } : projects;
  const row = {
    request: {
      method: "GET", url: "https://api.example.com/projects",
      ...(!compact && {body: ""})
    },
    response: {
      statusCode: 200, body: compact ? body : JSON.stringify(body),
      ...(table && {bodyTables: [""]})
    }
  };
  const output = JSON.stringify([row], null, compact ? 0 : 2);
  const sample = document.querySelector("#sampleText");
  sample.textContent = output;
  sample.scrollTop = 0;
  document.querySelector("#bytes").textContent = new TextEncoder().encode(output).length + " B";
});
