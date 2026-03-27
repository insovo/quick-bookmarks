# Quick Bookmarks

[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a.svg)](./LICENSE)
[![uTools Plugin](https://img.shields.io/badge/uTools-Plugin-4f46e5.svg)](./utools-plugin/plugin.json)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4.svg?logo=googlechrome&logoColor=white)](./chrome-extension/manifest.json)
[![Vanilla JS](https://img.shields.io/badge/Vanilla-JS-f7df1e.svg?logo=javascript&logoColor=111827)](./utools-plugin/assets/app.js)

`quick-bookmarks` 是一个把 uTools 面板和 Chrome 扩展连接起来的书签管理工具，用来置顶常用链接、整理分组、导入书签 HTML，并统一搜索置顶、书签和历史记录。

![Quick Bookmarks Preview](./.github/assets/quick-bookmarks-preview.png)

## 功能概览

- 管理手动置顶的网页链接，支持自定义标题与图标
- 通过分组整理常用链接，并支持拖拽排序
- 导入浏览器导出的书签 HTML 文件
- 在 uTools 中统一搜索置顶、书签和历史记录
- 通过本地 HTTP API 与 Chrome 扩展同步书签、历史和一键收藏

## 项目结构

```text
.
├── .github/
│   ├── assets/
│   └── repository-metadata.md
├── chrome-extension/
├── docs/
│   └── plans/
└── utools-plugin/
```

## 本地使用

### 1. 加载 Chrome 扩展

1. 打开 Chrome 扩展管理页。
2. 开启开发者模式。
3. 选择“加载已解压的扩展程序”。
4. 选择 `chrome-extension/` 目录。

### 2. 安装 uTools 插件

1. 在 uTools 开发者模式中导入 `utools-plugin/`。
2. 打开插件后，`preload.js` 会启动本地服务。
3. 通过 `Quick Bookmarks`、`quick bookmarks`、`quick-bookmarks`、`书签`、`bookmark` 或 `bm` 调起面板。
4. 为了兼容旧习惯，`快捷面板` 仍然保留为别名。

## 文档

- 设计文档：[docs/plans/2026-03-24-quick-bookmarks-design.md](./docs/plans/2026-03-24-quick-bookmarks-design.md)
- 实施计划：[docs/plans/2026-03-24-quick-bookmarks-impl.md](./docs/plans/2026-03-24-quick-bookmarks-impl.md)
- 仓库元信息建议：[.github/repository-metadata.md](./.github/repository-metadata.md)

## License

MIT. See [LICENSE](./LICENSE).
