# Quick Bookmarks

`quick-bookmarks` 是一个用于管理常用链接和搜索书签/历史记录的桌面效率项目，包含两个部分。
项目内部设计文档和部分实现中仍沿用 `QuickPanel` 这一名称，以避免为发布 GitHub 做额外重命名改动：

- `utools-plugin/`：uTools 快捷面板插件
- `chrome-extension/`：Chrome 配套扩展，用于同步书签、历史记录和一键收藏

## 功能概览

- 管理手动置顶的网页链接
- 通过分组整理常用链接
- 导入浏览器书签 HTML
- 在 uTools 中统一搜索书签和历史记录
- 通过本地 HTTP API 与 Chrome 扩展通信

## 项目结构

```text
.
├── chrome-extension/
├── docs/
└── utools-plugin/
```

## 本地使用

### 1. 加载 Chrome 扩展

1. 打开 Chrome 扩展管理页
2. 开启开发者模式
3. 选择“加载已解压的扩展程序”
4. 选择 `chrome-extension/` 目录

### 2. 安装 uTools 插件

1. 在 uTools 开发者模式中导入 `utools-plugin/`
2. 打开插件后，`preload.js` 会启动本地服务
3. 通过关键词 `快捷面板`、`书签`、`bookmark` 或 `bm` 调起面板

## 文档

- 设计文档：`docs/plans/2026-03-24-quick-panel-design.md`
- 实施计划：`docs/plans/2026-03-24-quick-panel-impl.md`
