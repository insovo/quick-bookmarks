# Quick Bookmarks 设计文档

> 日期：2026-03-24（更新：2026-03-25）
> 状态：已实现

## 一、项目概述

Quick Bookmarks 是一个基于 uTools 的书签面板插件，通过关键字触发打开面板，提供：
- 手动置顶的网页链接管理（自动获取网页标题和 favicon，可自定义名称和图标）
- **分组管理**：将链接归入文件夹式分组，支持拖拽排序
- **批量导入**：从浏览器导出的书签 HTML 文件批量导入（支持 WeTab、Chrome、Edge 等）
- 统一搜索浏览器书签和历史记录（通过 uTools 内置 SubInput 输入框搜索）
- 高级 SaaS 风格 UI（Glassmorphism + Minimal），丝滑流畅

配套 Chrome 浏览器扩展，提供书签/历史数据读取和一键收藏功能。

## 二、技术选型

| 维度 | 选择 | 理由 |
|------|------|------|
| uTools 插件 UI | Vanilla JS + CSS | 零框架开销，启动快，包体 <500KB |
| uTools 数据层 | preload.js + Node.js http 模块 | 启动本地 HTTP Server + 操作 uTools DB |
| 浏览器扩展 | MV3 Manifest + Vanilla JS | Chrome 标准，用 Bookmarks/History API |
| 通信方式 | 本地 HTTP Server (127.0.0.1:9527) | 实现简单，实时性好，CORS 已处理 |
| 面板交互 | uTools 主窗口内嵌 | 最轻量，体验统一 |
| 搜索输入 | uTools SubInput API | 搜索框在 uTools 顶栏，光标自动聚焦 |

## 三、整体架构

```
┌─────────────────────────────────────────────────┐
│                  用户桌面环境                      │
│                                                   │
│  ┌──────────────┐       ┌─────────────────────┐  │
│  │ Chrome 扩展   │       │    uTools 插件       │  │
│  │ (MV3)        │ HTTP  │                     │  │
│  │              │◄─────►│  preload.js          │  │
│  │ - Bookmarks  │ :9527 │  ├─ HTTP Server     │  │
│  │ - History    │       │  ├─ 数据缓存/DB      │  │
│  │ - 一键收藏   │       │  └─ API 路由         │  │
│  └──────────────┘       │                     │  │
│                         │  index.html          │  │
│                         │  ├─ 置顶链接面板     │  │
│                         │  ├─ 统一搜索(SubInput)│  │
│                         │  └─ 链接管理         │  │
│                         └─────────────────────┘  │
└─────────────────────────────────────────────────┘
```

## 四、uTools 插件设计

### 4.1 目录结构

```
utools-plugin/
├── plugin.json          # uTools 配置（两个功能入口）
├── preload.js           # 预加载脚本（HTTP Server + DB + Search + Services）
├── index.html           # 主页面（引用 style.css / api.js / app.js）
├── assets/
│   ├── style.css        # 全局样式（Glassmorphism 暗/亮主题）
│   ├── app.js           # 主逻辑（面板渲染、搜索、交互、右键菜单、弹窗）
│   ├── api.js           # 与 preload 通信的封装（window.services 薄包装）
│   └── icons/           # 默认图标资源（预留）
└── logo.png             # 插件图标（128x128 紫色 Q）
```

### 4.2 plugin.json 配置

```json
{
  "logo": "logo.png",
  "main": "index.html",
  "preload": "preload.js",
  "pluginSetting": {
    "single": true,
    "height": 500
  },
  "features": [
    {
      "code": "quick-bookmarks",
      "explain": "打开 Quick Bookmarks",
      "cmds": ["Quick Bookmarks", "quick bookmarks", "quick-bookmarks", "书签", "bookmark", "bm", "快捷面板"]
    },
    {
      "code": "search-all",
      "explain": "搜索书签和历史",
      "cmds": [
        {
          "type": "over",
          "label": "搜索书签/历史",
          "minLength": 1,
          "maxLength": 200
        }
      ]
    }
  ]
}
```

**两个功能入口：**
- `quick-bookmarks`：关键字触发（输入 "bm"、"书签" 等），打开完整面板
- `search-all`：输入任意文字直接搜索书签/历史，更快捷

### 4.3 preload.js 架构

```
preload.js
├─ openInChrome(url)  ← Node.js execFile 直接调系统命令打开 Chrome 内部 URL
│
├─ Section 1: DB Layer — Pins (utools.dbStorage)
│   ├─ getPins() / savePins() / addPin() / removePin() / updatePin() / reorderPins()
│   └─ addPin() 支持 groupId 参数，ID 带随机后缀防冲突
│
├─ Section 1b: DB Layer — Groups
│   ├─ getGroups() / saveGroups() / addGroup() / removeGroup() / updateGroup()
│   ├─ getGroupPins(groupId)     → 获取组内 pins（按 order 排序）
│   ├─ addPinToGroup(pinId, gid) → 将 pin 移入分组
│   ├─ removePinFromGroup(pinId) → 将 pin 移出分组（变为独立）
│   ├─ mergeGroups(srcId, tgtId) → 合并两个分组（源分组 pin 全部移入目标，删除源分组）
│   ├─ getGridItems()            → 获取主面板网格项（独立 pin + group，统一排序）
│   ├─ reorderGrid(orderedIds)   → 拖拽重排主面板（pin 和 group 混合排序）
│   └─ reorderGroupPins(gid, ids)→ 拖拽重排组内 pin
│
├─ Section 1c: Bookmark / History Cache
│   ├─ getBookmarks() / saveBookmarks()
│   ├─ getHistory() / saveHistory()
│   └─ getSettings()
│
├─ Section 1d: Bookmark HTML Import
│   ├─ parseBookmarkHtml(html)   → 解析 Netscape Bookmark HTML 格式
│   ├─ importBookmarkFile(path)  → 读取文件并导入
│   └─ importBookmarkHtml(html)  → 解析 + 创建分组 + 批量创建 pin（去重）
│
├─ Section 1e: Bookmark HTML Export
│   ├─ exportBookmarkHtml()      → 生成标准 Netscape Bookmark HTML 字符串
│   └─ exportBookmarkFile(path)  → 写入指定文件路径
│
├─ Section 2: HTTP Server (Node.js http 模块, 127.0.0.1:9527)
│   ├─ GET  /api/health          → 心跳检测
│   ├─ GET  /api/pins            → 返回置顶链接列表
│   ├─ POST /api/pin             → 接收浏览器一键收藏 {url, title, favicon}
│   ├─ GET  /api/bookmarks       → 返回缓存的书签
│   ├─ POST /api/sync/bookmarks  → 扩展推送全量/增量书签
│   ├─ GET  /api/history         → 返回缓存的历史
│   ├─ POST /api/sync/history    → 扩展推送历史记录
│   └─ OPTIONS *                 → CORS preflight
│
└─ Section 3: Search + Services
    ├─ search(keyword)           → 统一搜索（评分排序）
    └─ window.services           → 暴露所有方法给前端页面
```

**开发要点：**
- HTTP Server 在 preload 加载时自动 `startServer()`，**插件退出时不停止 Server**（常驻运行）
- `single: true` 模式下 preload 进程常驻内存，Server 持续可用
- 端口冲突自动重试 (`EADDRINUSE` → port + 1)
- CORS 头已配置，允许 Chrome 扩展跨域请求
- 所有数据通过 `utools.dbStorage` 持久化，支持 uTools 云同步

### 4.4 搜索算法

搜索通过 uTools 内置 SubInput 触发（`utools.setSubInput()`），光标默认聚焦在 uTools 顶栏输入框。

**评分机制：**

| 匹配方式 | 分数 |
|----------|------|
| title 完全匹配 | 100 |
| title 前缀匹配 | 80 |
| title 包含匹配 | 60 |
| url 包含匹配 | 40 |

- 同时搜索三个数据源（pins、bookmarks、history）
- 结果按分类分组：置顶 → 书签 → 历史
- 每组内按分数降序
- 输入防抖 150ms

### 4.5 app.js 核心模块

| 模块 | 说明 |
|------|------|
| 工具函数 | debounce、timeAgo、getColorForUrl、escapeHtml、getDomain |
| 渲染函数 | renderFavicon、renderMiniIcon（分组预览）、renderPinCard、renderGroupCard、renderListItem、renderSection |
| renderPanel() | 默认视图：混合网格（独立 pin + 分组卡片）+ 最近访问列表 |
| renderSearchResults() | 搜索视图：按分类分组展示匹配结果 |
| bindEvents() | 点击打开链接 / 点击分组展开 / 右键菜单 / 添加按钮 |
| setupMainGridDrag() | iPhone 风格拖拽：Pointer Events + 位移动画 + 重合分组 |
| setupExpandBtn() | Quick Bookmarks 的 2 行折叠 + 展开/收起按钮 |
| bindGroupDragEvents() | 分组展开视图内的拖拽排序（HTML5 DnD），支持拖出分组（拖到遮罩区域松手 = 移出分组） |
| showGroupExpand() | 分组展开弹窗：显示组内所有 pin，支持拖拽排序和右键操作，点击分组名可 inline 重命名 |
| positionContextMenu() | 右键菜单智能定位：先插入 DOM 获取实际尺寸，自动避免被窗口边缘遮挡 |
| Pin Context Menu | 编辑 / 新建分组并移入 / 移入已有分组 / 删除（超长时支持滚动） |
| Group Context Menu | 重命名 / 解散分组 / 删除分组 |
| Pin-in-Group Context Menu | 编辑 / 移出分组 / 移入其他分组（列出所有可选分组） / 删除 |
| Modal | 编辑弹窗、添加弹窗（含导入/导出按钮）、新建分组、重命名分组、导入/导出结果 |
| doImport() | 调用 `utools.showOpenDialog()` 选择 HTML 文件 → 批量导入 |
| doExport() | 调用 `utools.showSaveDialog()` 选择保存路径 → 导出为 Netscape Bookmark HTML |
| adjustHeight() | `utools.setExpendHeight()` 动态调整面板高度 |
| applyTheme() | `utools.isDarkColors()` 自动切换暗/亮主题 |
| onPluginEnter | 初始化 SubInput + 根据 code 分发渲染逻辑 |

**开发要点：**
- 搜索框不在面板内，而是用 `utools.setSubInput()` 在 uTools 顶栏显示
- `utools.subInputFocus()` 确保打开插件后光标自动聚焦
- `search-all` 模式进入时用 `utools.setSubInputValue()` 填入 payload
- 点击链接统一调用 `api.openUrl(url)`，内部自动判断 URL 类型：
  - `http://` / `https://` → `utools.shellOpenExternal()` 打开
  - `chrome://` / `chrome-extension://` → Node.js `execFile` 直接调用系统命令打开 Chrome（`open -a "Google Chrome" <url>`），因为 `shellOpenExternal` 不支持 Chrome 内部协议
  - Chrome 不可用时自动 fallback 到 Edge
- Favicon 加载失败时自动降级为首字母 + 彩色背景占位图
- 所有 HTML 拼接均使用 `escapeHtml()` 防 XSS

### 4.6 Quick Bookmarks折叠/展开

Quick Bookmarks 默认只显示 2 行，超出内容隐藏，右下角提供展开按钮。

**折叠状态（默认）：**
- 面板高度限制 `max-height: 166px`（约 2 行卡片 + 间距）
- 底部显示渐变淡出遮罩（`linear-gradient(transparent, bg-primary)`），暗示下方有更多内容
- 右下角显示「展开全部 ▼」按钮

**展开状态：**
- 移除 `max-height` 限制，显示所有卡片
- 按钮变为「收起 ▲」
- 拖拽开始时自动展开面板，方便拖到下方位置

**智能判断：** 仅当内容超出 2 行时才显示展开按钮（通过 `scrollHeight > 170` 检测）

### 4.7 iPhone 风格拖拽排序

模仿 iOS 桌面图标拖拽交互，使用 Pointer Events 自定义实现（非 HTML5 DnD API）。

**拖拽流程：**

1. **按下**（`pointerdown`）→ 记录起始位置，进入待命状态
2. **移动超过 6px 阈值** → 激活拖拽：
   - 创建浮动 Ghost 克隆（`scale(1.08)` + 大阴影 + `opacity: 0.92`）
   - 原卡片变为透明占位（`opacity: 0`）
   - 自动展开面板
3. **持续移动** → 两种模式：
   - **位移模式**（光标在卡片间隙）：其他卡片通过 CSS `transform` 平滑让位
   - **合并模式**（光标在卡片内部 84% 区域）：目标卡片放大提示
4. **松手** → 根据当前模式执行操作

**被挤走效果（位移模式）：**

```
拖动前:  [A] [B] [C] [D] [E]
拖起 B:  [A] [ ] [C] [D] [E]     ← B 变为 ghost
移到 D:  [A] [C] [D] [ ] [E]     ← C、D 向左平滑位移，空位在 D 后
松手:    [A] [C] [D] [B] [E]     ← B 落入空位
```

- 卡片位移使用 CSS `transition: transform 200ms cubic-bezier(0.2, 0, 0, 1)` 模拟 iOS 弹性动画
- 通过记录卡片原始 `getBoundingClientRect()` 计算精确位移偏移量
- 支持跨行位移（自动处理行列换算）

**重合分组（合并模式）：**

| 拖拽组合 | 悬停时间 | 效果 |
|----------|---------|------|
| Pin → Pin（中心区域） | 300ms | 目标卡片放大 + 紫色光晕 → 松手创建新分组（弹出重命名） |
| Pin → Group（中心区域） | 200ms | 目标卡片放大 → 松手加入已有分组 |
| Group → Group（中心区域） | 200ms | 目标卡片放大 → 松手合并两个分组（源分组 pin 全部移入目标） |
| Group → Pin | — | 仅支持位移排序，不支持合并 |

**合并视觉反馈：**
- 进入中心区域：目标卡片 `scale(1.08)` + `border-color: accent`（悬停中）
- 计时器到达：目标卡片 `scale(1.15)` + 紫色背景 + 4px 光晕（合并就绪）
- 移出区域：150ms 宽限期后取消合并（防抖保护，避免微小抖动重置计时器）
- 合并就绪后移出区域：保持就绪状态，松手仍可执行合并
- Pin + Pin 合并后：新分组继承目标卡片位置，自动弹出重命名弹窗

**分组展开视图内的拖拽：** 使用 HTML5 Drag & Drop API（简单实现），支持组内 pin 重排

**排序机制：**
- 主面板：`getGridItems()` 将独立 pin 和 group 统一排序，`reorderGrid()` 更新 order 值
- 组内：`reorderGroupPins()` 更新组内 pin 的 order 值

### 4.8 分组（文件夹）功能

分组允许将多个 pin 归类到一个文件夹中，类似 iOS 桌面分组。

**分组卡片外观：**
- 显示 2x2 小图标网格（组内前 4 个 pin 的 favicon 预览）
- 下方显示分组名称
- 空位显示灰色占位

**分组展开视图：**
- 点击分组卡片弹出模态视图
- 标题栏显示分组名（可点击 inline 编辑重命名）+ 链接数量
- 内部为标准 pin-grid，支持拖拽排序
- 拖拽 pin 到弹窗外部（遮罩区域）松手可移出分组
- 右键 pin 可编辑/移出分组/移入其他分组/删除
- 点击遮罩关闭

**分组管理操作：**

| 操作 | 入口 |
|------|------|
| 新建分组 | 右键 pin → "新建分组并移入" |
| 移入分组 | 右键 pin → 选择已有分组 / 拖拽 pin 到分组卡片上悬停 |
| 拖拽创建分组 | 拖拽 pin 到另一个 pin 上悬停 300ms → 自动创建新分组 → 弹出重命名 |
| 拖拽合并分组 | 拖拽 group 到另一个 group 上悬停 200ms → 源分组 pin 全部移入目标分组 |
| 移出分组 | 分组内右键 pin → "移出分组" / 拖拽 pin 到弹窗外遮罩区域松手 |
| 转移分组 | 分组内右键 pin → "移入其他分组" → 选择目标分组 |
| 重命名分组 | 右键分组卡片 → "重命名" / 分组展开视图内点击分组名 inline 编辑 |
| 解散分组 | 右键分组卡片 → "解散分组"（pin 全部变为独立） |
| 删除分组 | 右键分组卡片 → "删除分组"（pin 全部变为独立） |

### 4.9 批量导入/导出书签

支持从浏览器导出的 **Netscape Bookmark HTML** 格式文件批量导入置顶链接，也支持导出为同一格式。

**支持的导出来源：** WeTab、Chrome、Edge、Firefox、Safari 等所有支持 Netscape Bookmark 格式的工具。

**入口：** 面板中点击 "+" → 左下角「导入」/「导出」按钮

**导入逻辑：**

1. `utools.showOpenDialog()` 选择 `.html` / `.htm` 文件
2. `fs.readFileSync()` 读取文件内容
3. `parseBookmarkHtml()` 解析 HTML：
   - 逐行扫描 `<H3>` 标签识别文件夹结构
   - 用 `folderStack` 跟踪当前嵌套层级
   - 提取 `<A>` 标签的 `HREF`、`ICON`、标题
   - 每个链接关联其所在的直接父文件夹名
4. `importBookmarkHtml()` 执行导入：
   - 按文件夹名自动创建分组（跳过已存在的同名分组）
   - 按 URL 去重（已存在的链接不重复导入）
   - 保留 WeTab 等工具的自定义图标 URL（`ICON` 属性）
5. 显示导入结果统计：总数 / 成功 / 新建分组数 / 跳过重复数

**Netscape Bookmark HTML 格式示例：**

```html
<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
    <DT><H3>工具</H3>
    <DL><p>
        <DT><A HREF="https://draw.io" ICON="https://...">Draw.io</A>
        <DT><A HREF="https://excalidraw.com" ICON="https://...">Excalidraw</A>
    </DL><p>
    <DT><A HREF="https://github.com">GitHub</A>
</DL>
```

导入结果：创建分组「工具」→ 包含 Draw.io 和 Excalidraw；GitHub 为独立 pin。

**导出功能：**

1. 点击「导出」按钮 → `utools.showSaveDialog()` 选择保存路径（默认文件名 `quick-bookmarks.html`）
2. `exportBookmarkHtml()` 生成标准 Netscape Bookmark HTML：
   - 独立 pin 平铺在根目录
   - 分组导出为 `<H3>` + `<DL>` 文件夹结构
   - 保留自定义标题和图标 URL（`ICON` 属性）
3. `fs.writeFileSync()` 写入文件
4. 显示导出完成弹窗（含文件路径）

导出的文件可直接导入到 Chrome、Edge、Firefox 等浏览器。

## 五、Chrome 浏览器扩展设计

### 5.1 目录结构

```
chrome-extension/
├── manifest.json          # MV3 配置
├── background.js          # Service Worker（167 行）
├── popup/
│   ├── popup.html         # 一键收藏弹窗
│   ├── popup.css          # 暗色主题样式
│   └── popup.js           # 连接状态 + 收藏逻辑
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

### 5.2 manifest.json

```json
{
  "manifest_version": 3,
  "name": "Quick Bookmarks Connector",
  "version": "1.0.0",
  "description": "为 uTools Quick Bookmarks 提供书签和历史数据",
  "permissions": ["bookmarks", "history", "activeTab", "contextMenus"],
  "background": { "service_worker": "background.js" },
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
  }
}
```

### 5.3 background.js 核心逻辑

| 功能 | 实现 |
|------|------|
| 心跳检测 | 每 10s `GET /api/health`（5s 超时），断线后 3s 快速重试，连上后恢复 10s 间隔 |
| 书签同步 | 启动时全量推送 `POST /api/sync/bookmarks`，监听 `onCreated/onRemoved/onChanged` 增量触发 |
| 历史同步 | 每 5 分钟拉取最近 7 天 200 条历史 `POST /api/sync/history` |
| 一键收藏 | 右键菜单 "添加到 Quick Bookmarks" → `POST /api/pin` |
| Popup 通信 | `chrome.runtime.onMessage` 处理 `getStatus` 和 `pinCurrentTab` |
| 自动重连 | 断线后自动以 3s 间隔重试，连上后立即触发全量同步 |

**开发要点：**
- `flattenBookmarks()` 递归展平书签树，保留文件夹路径
- Favicon 使用 Google S2 Favicon API (`https://www.google.com/s2/favicons?domain=xxx&sz=32`)
- 右键菜单通过 `chrome.contextMenus.create()` 在 `onInstalled` 时注册
- `pinCurrentTab` 使用 `return true` 保持异步 `sendResponse` 通道
- 所有 fetch 请求带 `AbortSignal.timeout(5000)` 防止挂起

### 5.4 Popup 交互

```
┌─────────────────────────┐
│  📌 Quick Bookmarks             │
│                         │
│  标题: [自动填充，可编辑] │
│  网址: example.com       │ ← 只读显示
│                         │
│  [添加到 Quick Bookmarks]        │ ← 点击后 1s 自动关闭
│                         │
│  ● 已连接 / ● 未连接    │ ← 实时状态指示
└─────────────────────────┘
```

- 已连接 → 显示当前页面信息和收藏按钮
- 未连接 → 提示 "请确保 uTools Quick Bookmarks 插件已启动"

## 六、UI 设计

### 6.1 视觉风格

- **设计语言**：Glassmorphism + Minimal SaaS
- **配色**：暗色为主，跟随 uTools 主题（`utools.isDarkColors()`）
- **圆角**：12px 卡片，8px 按钮，6px 小元素
- **阴影**：多层柔和阴影（`0 2px 8px` 普通，`0 4px 16px` hover）
- **动效**：纯 CSS transition（150-200ms ease），不用 JS 动画库
- **字体**：系统字体栈 `-apple-system, BlinkMacSystemFont, "Segoe UI"`

### 6.2 面板布局

**默认折叠状态（仅显示 2 行，约 166px）：**
```
┌─ uTools 顶栏 ─────────────────────────────────────┐
│ [BM] [书签 ×]  搜索书签、历史、链接...              │ ← SubInput
├─────────────────────────────────────────────────────┤
│                                                     │
│  📌 Quick Bookmarks (12) ────────────────────────────────  │
│  ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐       │  ← 第 1 行
│  │ 🌐 │ │🔲🔲│ │ 🐙 │ │🔲🔲│ │ 📊 │ │ 📝 │       │
│  │公司 │ │🔲🔲│ │Git │ │🔲🔲│ │飞书 │ │Docs│       │
│  └────┘ └────┘ └────┘ └────┘ └────┘ └────┘       │
│  ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐       │  ← 第 2 行
│  │ 🎨 │ │ 📦 │ │ 💬 │ │ 🔧 │ │ 📈 │ │ ＋ │       │
│  │Draw│ │NPM │ │Chat│ │Set │ │Mon │ │添加 │       │
│  └────┘ └────┘ └────┘ └────┘ └────┘ └────┘       │
│  ░░░░░░░░░░░░░ 渐变遮罩 ░░░░░░░░░░░░  [展开 ▼]   │  ← 底部渐变 + 展开按钮
│                                                     │
│  🕐 最近访问 (10) ────────────────────────────────  │
│  │ 🌐  uTools 开发者工具       www.u-tools.cn  12m│
│  │ ⭕  Claude WebFetch...      grok.com        33m│
└─────────────────────────────────────────────────────┘
```

**展开状态（点击展开按钮后显示全部）：**
```
│  📌 Quick Bookmarks (12) ────────────────────────────────  │
│  ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐       │
│  │ 🌐 │ │🔲🔲│ │ 🐙 │ │🔲🔲│ │ 📊 │ │ 📝 │       │
│  └────┘ └────┘ └────┘ └────┘ └────┘ └────┘       │
│  ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐       │
│  │ 🎨 │ │ 📦 │ │ 💬 │ │ 🔧 │ │ 📈 │ │ 🗂 │       │
│  └────┘ └────┘ └────┘ └────┘ └────┘ └────┘       │
│  ┌────┐ ┌────┐                                     │
│  │ 🏠 │ │ ＋ │                        [收起 ▲]     │  ← 收起按钮
│  └────┘ └────┘                                     │
```

**CSS 结构：**
- `.pin-grid-container` > `.pin-grid-wrapper.collapsed` > `.pin-grid` + `.pin-grid-fade`
- 折叠态 `max-height: 166px; overflow: hidden`
- 渐变遮罩 `linear-gradient(transparent, var(--bg-primary))`，36px 高，仅折叠时显示
- 展开按钮 `.expand-btn` 位于 `.expand-bar` 右对齐

**分组卡片展开视图（点击分组后弹出）：**
```
┌──────────────────────────────┐
│  Tools ✎          12 个链接   │  ← 点击分组名可 inline 编辑
│  ─────────────────────────── │
│  ┌────┐ ┌────┐ ┌────┐       │
│  │Draw│ │Exc │ │SQL │ ...   │
│  └────┘ └────┘ └────┘       │
│       （支持拖拽排序）         │
└──────────────────────────────┘
```

### 6.3 搜索结果布局

在 SubInput 中输入关键词后，面板内容切换为搜索结果：
- 📌 置顶 (N) → 网格卡片
- 🔖 书签 (N) → 列表项（最多 20 条）
- 🕐 历史 (N) → 列表项（最多 20 条，带时间）

### 6.4 CSS 变量体系

```css
:root {
  /* 暗色主题（默认） */
  --bg-primary: #1a1b1e;
  --bg-secondary: #25262b;
  --bg-card: rgba(255, 255, 255, 0.05);
  --bg-card-hover: rgba(255, 255, 255, 0.08);
  --text-primary: #e4e4e7;
  --text-secondary: #a1a1aa;
  --text-muted: #71717a;
  --accent: #6366f1;        /* Indigo */
  --accent-hover: #818cf8;
  --danger: #ef4444;
  --border: rgba(255, 255, 255, 0.06);
}

.light {
  /* 亮色主题（通过 body.classList.add('light') 切换） */
  --bg-primary: #f8f9fa;
  --bg-secondary: #ffffff;
  --bg-card: rgba(0, 0, 0, 0.03);
  --text-primary: #18181b;
  ...
}
```

### 6.5 交互细节

| 交互 | 效果 |
|------|------|
| **基础交互** | |
| Pin 卡片 hover | 背景微亮 + `scale(1.02)` + 阴影增强 |
| Pin 卡片 active | `scale(0.98)` 按压感 |
| 列表项 hover | 背景微亮 |
| 添加卡片 | 虚线边框 + 半透明，hover 变实 |
| 导入/导出按钮 | 添加弹窗左下角，紫色描边，并排显示 |
| 弹窗 | 居中 + 半透明遮罩，点击遮罩关闭 |
| **折叠/展开** | |
| 默认折叠 | Quick Bookmarks 仅显示 2 行（`max-height: 166px`），底部渐变遮罩 |
| 展开按钮 | 右下角 `展开 ▼` / `收起 ▲`，hover 变 accent 色 |
| 收起滚动 | 点击「收起」后自动 `scrollIntoView` 回到面板顶部 |
| 展开动画 | `max-height` transition 300ms ease |
| **iPhone 风格拖拽** | |
| 拖拽激活 | 按住卡片移动 ≥6px 触发，自动展开折叠面板 |
| Ghost 浮动 | 源卡片克隆为 `position: fixed` ghost，`scale(1.08)` + 大阴影 + `opacity: 0.92` |
| 源卡片隐藏 | `opacity: 0`（`.drag-source`），保留占位 |
| 卡片被挤走 | 其他卡片通过 CSS `transform: translate()` 平滑位移，`200ms cubic-bezier(0.2, 0, 0, 1)` |
| 合并悬停 | 拖到卡片内部 84% 区域时，目标 `scale(1.08)` + accent 边框 + 3px 光晕 |
| 合并防抖 | 离开 overlap 区域后 150ms 宽限期再取消计时器，防止微小抖动 |
| 合并就绪 | 悬停 300ms（pin→pin）/ 200ms（pin→group / group→group）后，目标 `scale(1.15)` + accent 背景 + 4px 发光 |
| 松手合并 | pin+pin → 创建分组（弹出重命名）；pin→group → 加入分组；group→group → 合并分组 |
| 松手排序 | 非合并状态松手 → 按当前位移结果重排 `order` |
| **右键菜单** | |
| 智能定位 | 先插入 DOM 获取实际尺寸，自动避免被窗口边缘遮挡（上下左右均检测） |
| 超长菜单滚动 | `max-height: calc(100vh - 16px)` + `overflow-y: auto`，分组多时可滚动 |
| 层级穿透 | 右键菜单 `z-index: 999`，始终在分组弹窗（`z-index: 200`）之上 |
| Pin 右键菜单 | 编辑 / 新建分组并移入 / 移入分组 / 删除(红色) |
| Group 右键菜单 | 重命名 / 解散分组 / 删除分组(红色) |
| Pin-in-Group 右键菜单 | 编辑 / 移出分组 / 移入其他分组（列出可选分组）/ 删除(红色) |
| **分组** | |
| 分组卡片 | 2x2 迷你图标预览（`.group-icon-grid`）+ 分组名 |
| 分组展开 | 点击后弹出模态视图，显示组内所有 pin，支持 HTML5 拖拽排序 |
| 拖出分组 | 分组展开视图内拖拽 pin 到遮罩区域（弹窗外部）松手 → 移出分组回到主面板 |
| Inline 重命名 | 分组展开视图中点击分组名 → 变为 input → Enter 保存 / Esc 取消 / 失焦保存 |

### 6.6 性能保障

| 策略 | 说明 |
|------|------|
| CSS-only 动效 | 所有 hover/transition 用纯 CSS，不引入动画库 |
| 防抖搜索 | SubInput onChange 防抖 150ms |
| 图标懒加载 | `<img loading="lazy">` + onerror 降级为字母占位符 |
| `will-change: transform` | Pin 卡片 GPU 加速 |
| 首屏零延迟 | 置顶链接从 `utools.dbStorage` 直读，不依赖 HTTP 响应 |
| 动态高度 | `utools.setExpendHeight()` 根据内容自适应（200-500px） |
| 窗口自适应 | `#app` 使用 `min-height: 100vh` 填满窗口，拉大窗口无空白 |

## 七、数据模型

### Pin（置顶链接）

```js
{
  id: "pin_1711234567890_a3f2k",  // 唯一 ID（pin_ + 时间戳 + 随机后缀）
  url: "https://github.com",
  title: "GitHub",                // 自动获取的网页标题
  favicon: "data:image/...",      // 缓存的 base64 或 URL
  customIcon: null,               // 用户自定义图标 URL（优先级高于 favicon）
  customTitle: null,              // 用户自定义名称（优先级高于 title）
  groupId: null,                  // 所属分组 ID（null 为独立，"grp_xxx" 为组内）
  order: 0,                       // 排序权重（独立 pin 和 group 共用排序空间）
  createdAt: 1711234567890
}
```

### Group（分组/文件夹）

```js
{
  id: "grp_1711234567890_b2c4d",  // 唯一 ID（grp_ + 时间戳 + 随机后缀）
  name: "工具",                    // 分组名称
  icon: null,                      // 预留：自定义分组图标
  order: 3,                        // 排序权重（与独立 pin 共用排序空间）
  createdAt: 1711234567890
}
```

### Bookmark（书签缓存）

```js
{
  id: "bm_xxx",                 // bm_ + Chrome bookmark ID
  url: "https://...",
  title: "...",
  favicon: "https://www.google.com/s2/favicons?domain=xxx&sz=32",
  folder: "工具/开发",           // 书签文件夹路径（递归拼接）
  dateAdded: 1711234567890
}
```

### HistoryItem（历史缓存）

```js
{
  id: "hi_xxx",                 // hi_ + Chrome history ID
  url: "https://...",
  title: "...",
  favicon: "https://www.google.com/s2/favicons?domain=xxx&sz=32",
  visitCount: 5,
  lastVisitTime: 1711234567890  // 用于排序和 timeAgo 显示
}
```

### DB 存储键

| 键名 | 类型 | 说明 |
|------|------|------|
| `pins:list` | JSON Array | 置顶链接数组（含 groupId 字段标识分组归属） |
| `groups:list` | JSON Array | 分组数组 |
| `cache:bookmarks` | JSON Array | 书签缓存（由扩展推送） |
| `cache:history` | JSON Array | 历史缓存（由扩展推送） |
| `settings` | JSON Object | 用户设置（`{ port: 9527 }`） |

## 八、开发与使用指南

### 8.1 开发环境准备

1. 安装 [uTools](https://u.tools) 及 uTools 开发者工具
2. 安装 Chrome/Edge 等 Chromium 浏览器
3. 代码编辑器（推荐 VSCode）

### 8.2 uTools 插件开发调试

```bash
# 1. 打开 uTools 开发者工具
# 2. 点击「新建项目」或「选择工程」
# 3. 选择 utools-plugin/plugin.json 所在目录
# 4. 点击「接入开发」→「打开」
# 5. 在 uTools 搜索框输入 "bm" 触发插件
```

**调试技巧：**
- uTools 开发者工具支持 Chrome DevTools（右键 → 检查元素）
- `preload.js` 修改后需重新加载插件（开发者工具中点击刷新）
- `index.html` / `app.js` / `style.css` 修改后在 DevTools 中 Ctrl+R 刷新即可
- 控制台可直接调用 `window.services.getPins()` 等方法调试

### 8.3 Chrome 扩展开发调试

```bash
# 1. 打开 chrome://extensions
# 2. 开启「开发者模式」
# 3. 点击「加载已解压的扩展程序」
# 4. 选择 chrome-extension/ 目录
# 5. 扩展安装后自动开始心跳检测
```

**调试技巧：**
- background.js（Service Worker）：在 chrome://extensions 中点击 "Service Worker" 链接打开 DevTools
- popup：右键扩展图标弹窗 → 检查
- 查看控制台日志确认 "Synced N bookmarks" / "Synced N history items"

### 8.4 联调流程

1. 先启动 uTools 插件（输入 "bm" 打开一次即可，HTTP Server 会常驻后台）
2. 再加载 Chrome 扩展（自动检测连接，badge 无 "!" 表示已连接）
3. 连接成功后自动同步书签和历史
4. 在 uTools 中输入 "bm" → 看到置顶链接和最近访问

**连接状态判断：**
- 扩展图标无 badge → 已连接
- 扩展图标显示红色 "!" → 未连接（uTools 插件未运行或端口不可达）

### 8.5 使用说明

| 操作 | 方式 |
|------|------|
| 打开面板 | uTools 搜索框输入 `Quick Bookmarks`、`quick bookmarks`、`quick-bookmarks`、`书签`、`bookmark`、`bm`，兼容旧别名 `快捷面板` |
| 搜索 | 打开面板后直接在 uTools 顶栏输入框输入关键词 |
| 添加置顶链接 | 面板中点击 "+" 卡片，或浏览器中右键 → "添加到 Quick Bookmarks"，或点击扩展图标 |
| 批量导入 | 点击 "+" → 左下角「导入书签」→ 选择 HTML 文件 → 自动按文件夹创建分组 |
| 编辑置顶链接 | 右键点击 Pin 卡片 → "编辑"，可修改名称和图标 URL |
| 拖拽排序 | 长按并拖动 Pin/分组卡片到目标位置松开 |
| 拖入分组 | 拖动 Pin 卡片到分组卡片上松开 |
| 新建分组 | 右键 Pin → "新建分组并移入" |
| 移入已有分组 | 右键 Pin → 选择目标分组名称 |
| 打开分组 | 单击分组卡片，弹出组内链接视图 |
| 移出分组 | 分组内右键 Pin → "移出分组" |
| 重命名分组 | 右键分组卡片 → "重命名" |
| 解散分组 | 右键分组卡片 → "解散分组"（所有 pin 变为独立） |
| 删除置顶链接 | 右键点击 Pin 卡片 → "删除" |
| 打开链接 | 单击任意链接项，自动在浏览器打开并隐藏 uTools |
| 打开 Chrome 内部页面 | `chrome-extension://`、`chrome://` 链接通过 Node.js 直接调用 Chrome 打开 |

### 8.6 打包发布

**uTools 插件：**
```bash
# 在 uTools 开发者工具中：
# 「打包为离线安装包」→ 生成 .upx 文件
# 或「发布到应用市场」→ 提交审核
```

**Chrome 扩展：**
```bash
# 1. 在 chrome://extensions 点击「打包扩展程序」
# 2. 选择 chrome-extension/ 目录 → 生成 .crx 文件
# 3. 或上传到 Chrome Web Store 发布
```

### 8.7 热更新方式

修改代码后无需重新安装，只需刷新：

| 组件 | 刷新方式 |
|------|----------|
| uTools 插件 | 开发者工具中点击项目旁的「刷新」按钮 |
| Chrome 扩展 | `chrome://extensions` 页面点击扩展的刷新图标（🔄） |

**注意**：刷新 uTools 插件后 HTTP Server 会重启，Chrome 扩展会在 3 秒内自动重连。

### 8.8 注意事项

- HTTP Server 端口默认 `9527`，如被占用会自动尝试 `9528`
- **HTTP Server 常驻运行**：不会在关闭插件面板时停止，`single: true` 模式下进程常驻内存
- **资源占用极低**：空闲时 Server 几乎零 CPU，心跳请求 <100 bytes/次；Chrome MV3 Service Worker 空闲时自动休眠
- 书签数据由扩展主动推送，非实时拉取；书签变更（增/删/改）会自动触发同步
- 历史记录每 5 分钟同步一次最近 7 天数据
- 扩展断线后以 3 秒间隔快速重试，连上后恢复 10 秒间隔并立即同步数据
- 置顶链接数据存储在 uTools 本地 DB，支持 uTools 账号云同步
- Favicon 获取使用 Google S2 API，国内网络可能较慢，可考虑替换为其他 Favicon 服务

### 8.9 URL 打开策略

`api.openUrl(url)` 根据 URL 协议自动选择打开方式：

| URL 协议 | 打开方式 | 说明 |
|----------|----------|------|
| `http://` / `https://` | `utools.shellOpenExternal()` | 系统默认浏览器打开 |
| `chrome-extension://` | Node.js `execFile('open', ['-a', 'Google Chrome', url])` | 直接调系统命令打开 Chrome |
| `chrome://` | 同上 | 如 `chrome://settings`、`chrome://extensions` |

**跨平台支持：**

| 平台 | 命令 | Fallback |
|------|------|----------|
| macOS | `open -a "Google Chrome" <url>` | `open -a "Microsoft Edge" <url>` |
| Windows | `cmd /c start chrome <url>` | `cmd /c start msedge <url>` |
| Linux | `google-chrome <url>` | `microsoft-edge <url>` |

**为什么不用 Chrome 扩展的 `chrome.tabs.create()` 打开？**
- MV3 Service Worker 空闲 30 秒后会被 Chrome 休眠，`setInterval` 不可靠
- 轮询方案有延迟且不稳定
- Node.js `execFile` 即时生效，零延迟，无需依赖扩展在线状态
