<div align="center">
  <img width="88" alt="" src="docs/assets/logo.svg">
  <h1>Network Exporter · 网络请求导出器</h1>
  <p>在 Chrome DevTools 中勾选请求，把调试所需的信息复制给 AI，或贴进问题报告。</p>
  <p><a href="https://ichewm.github.io/network-exporter/?lang=zh">使用指南</a> · <a href="https://github.com/ichewm/network-exporter/releases/latest">下载最新版</a> · <a href="README.md">English</a> · <a href="privacy-policy.md">隐私说明</a></p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/zh-dark.png">
  <img src="docs/assets/zh-light.png" alt="勾选三条示例请求，在面板中查看响应和导出字段">
</picture>

## 安装

1. 在 [Releases](https://github.com/ichewm/network-exporter/releases/latest) 下载附件 `network-exporter-版本号.zip` 并解压。
2. 打开 `chrome://extensions`，启用「开发者模式」，选择「加载已解压的扩展程序」。
3. 选中包含 `manifest.json` 的解压目录。使用源码时选 [extension/](extension/)。
4. 重新打开开发者工具，找到 **Network Exporter** 标签页。如果没看到，点 **»** 展开。刷新页面或重现问题。

## 选择和查看请求

- 打开 DevTools 后即开始捕获。「保留日志」可跨页面导航保留记录。点请求行查看标头、查询参数、载荷、响应和元数据，勾选复选框决定导出哪些请求。
- 可按 `method:post`、`status-code:4`、`url:/api/`、`domain:example.com`、`name:users`、`type:fetch` 或 `mime:json` 筛选。改变筛选条件会清空勾选。
- 用上下箭头调整字段顺序。默认导出方法、URL、请求体、状态码和响应体。升级会保留已有配置，点一次「默认」即可使用新组合。
- 需要复现请求时可勾选 `curlRequest`。它会重复 URL、标头和载荷，给 AI 分析时一般可以省略。执行命令前请检查内容。
- 面板配色跟随 DevTools。窗口较窄时从底部展开导出栏。支持中文、英语、法语、德语、日语和韩语。

## 复制格式

| 格式 | 用途 | 开启截断时每段正文的上限 |
| --- | --- | --- |
| 精简 JSON | AI 分析。直接嵌入 JSON 对象和数组，省略空字段，大小和耗时仅保留数值 | 8 KiB |
| 普通 JSON | 交给脚本处理，正文保留为字符串 | 256 KiB |
| Markdown | 按字段分段，便于写问题报告 | 256 KiB |

截断时会在正文末尾标记。关闭截断后仍受单段正文 5 MiB 捕获上限约束。二进制响应只显示摘要。Chrome 可能没有保留早期请求的正文。面板上的 token 数是估算值。

**隐私**　扩展只申请 `clipboardWrite` 权限。请求记录保存在会话内存中，筛选文字和偏好设置保存在本机。敏感标头默认不导出，开启后只在本次会话内有效。分享前仍需检查网址、查询参数、正文和自定义标头。

## 开发

[extension/](extension/) 可直接加载，无需构建工具。[tests/](tests/) 存放测试，[docs/](docs/) 是说明网站，[dist/](dist/) 仅跟踪当前版本。历史包可从 [Releases](https://github.com/ichewm/network-exporter/releases) 下载。

```sh
python3 scripts/package.py
bash scripts/check.sh
```

参阅[贡献及发布说明](CONTRIBUTING.md)和 [MIT 许可证](LICENSE)。
