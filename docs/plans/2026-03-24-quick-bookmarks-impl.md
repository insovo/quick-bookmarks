# Quick Bookmarks Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a uTools Quick Bookmarks plugin with a companion Chrome extension for managing pinned links and searching bookmarks/history.

**Architecture:** Two independent projects — a uTools plugin (Vanilla JS + preload HTTP Server + uTools DB) and a Chrome MV3 extension. Communication via localhost:9527 HTTP API.

**Tech Stack:** Vanilla JS, CSS (Glassmorphism), Node.js http module (preload), Chrome Extensions MV3 APIs (bookmarks, history, contextMenus)

---

### Task 1: Scaffold uTools Plugin — plugin.json + index.html

**Files:**
- Create: `utools-plugin/plugin.json`
- Create: `utools-plugin/index.html`
- Create: `utools-plugin/logo.png` (placeholder)

**Step 1: Create project directory**

```bash
mkdir -p utools-plugin/assets/icons
```

**Step 2: Write plugin.json**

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

**Step 3: Write minimal index.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Quick Bookmarks</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <div id="app"></div>
  <script src="assets/api.js"></script>
  <script src="assets/app.js"></script>
</body>
</html>
```

**Step 4: Create placeholder logo**

Generate a simple 128x128 PNG with a bookmark icon or use a placeholder SVG converted to PNG.

**Step 5: Commit**

```bash
git add utools-plugin/
git commit -m "feat: scaffold uTools plugin with plugin.json and index.html"
```

---

### Task 2: Implement preload.js — DB Layer

**Files:**
- Create: `utools-plugin/preload.js`

**Step 1: Write the DB helper functions**

These wrap `utools.dbStorage` for pin/bookmark/history CRUD:

```js
// preload.js — DB Layer

const DB_KEYS = {
  PINS: 'pins:list',
  BOOKMARKS: 'cache:bookmarks',
  HISTORY: 'cache:history',
  SETTINGS: 'settings',
};

function getPins() {
  return JSON.parse(utools.dbStorage.getItem(DB_KEYS.PINS) || '[]');
}

function savePins(pins) {
  utools.dbStorage.setItem(DB_KEYS.PINS, JSON.stringify(pins));
}

function addPin({ url, title, favicon }) {
  const pins = getPins();
  const pin = {
    id: 'pin_' + Date.now(),
    url,
    title,
    favicon: favicon || null,
    customIcon: null,
    customTitle: null,
    order: pins.length,
    createdAt: Date.now(),
  };
  pins.push(pin);
  savePins(pins);
  return pin;
}

function removePin(id) {
  const pins = getPins().filter(p => p.id !== id);
  pins.forEach((p, i) => (p.order = i));
  savePins(pins);
}

function updatePin(id, updates) {
  const pins = getPins();
  const idx = pins.findIndex(p => p.id === id);
  if (idx === -1) return null;
  Object.assign(pins[idx], updates);
  savePins(pins);
  return pins[idx];
}

function reorderPins(orderedIds) {
  const pins = getPins();
  const map = Object.fromEntries(pins.map(p => [p.id, p]));
  const reordered = orderedIds.map((id, i) => {
    map[id].order = i;
    return map[id];
  });
  savePins(reordered);
}

function getBookmarks() {
  return JSON.parse(utools.dbStorage.getItem(DB_KEYS.BOOKMARKS) || '[]');
}

function saveBookmarks(bookmarks) {
  utools.dbStorage.setItem(DB_KEYS.BOOKMARKS, JSON.stringify(bookmarks));
}

function getHistory() {
  return JSON.parse(utools.dbStorage.getItem(DB_KEYS.HISTORY) || '[]');
}

function saveHistory(history) {
  utools.dbStorage.setItem(DB_KEYS.HISTORY, JSON.stringify(history));
}

function getSettings() {
  return JSON.parse(utools.dbStorage.getItem(DB_KEYS.SETTINGS) || '{"port":9527}');
}
```

**Step 2: Verify the file is syntactically correct**

```bash
node -c utools-plugin/preload.js
```

Expected: no errors (note: `utools` is undefined outside uTools runtime, syntax check only)

**Step 3: Commit**

```bash
git add utools-plugin/preload.js
git commit -m "feat: implement preload.js DB layer for pins, bookmarks, history"
```

---

### Task 3: Implement preload.js — HTTP Server

**Files:**
- Modify: `utools-plugin/preload.js` (append after DB layer)

**Step 1: Add HTTP server code to preload.js**

Append the following after the DB layer code:

```js
// preload.js — HTTP Server

const http = require('http');

let server = null;

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function sendJSON(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function startServer() {
  const port = getSettings().port || 9527;

  server = http.createServer(async (req, res) => {
    // CORS preflight
    if (req.method === 'OPTIONS') {
      sendJSON(res, {});
      return;
    }

    const url = req.url.split('?')[0];

    try {
      // Health check
      if (url === '/api/health' && req.method === 'GET') {
        sendJSON(res, { status: 'ok', timestamp: Date.now() });
      }
      // Pins
      else if (url === '/api/pins' && req.method === 'GET') {
        sendJSON(res, getPins());
      }
      else if (url === '/api/pin' && req.method === 'POST') {
        const body = await parseBody(req);
        const pin = addPin(body);
        sendJSON(res, pin, 201);
      }
      // Bookmarks
      else if (url === '/api/bookmarks' && req.method === 'GET') {
        sendJSON(res, getBookmarks());
      }
      else if (url === '/api/sync/bookmarks' && req.method === 'POST') {
        const body = await parseBody(req);
        saveBookmarks(body.bookmarks || []);
        sendJSON(res, { ok: true, count: (body.bookmarks || []).length });
      }
      // History
      else if (url === '/api/history' && req.method === 'GET') {
        sendJSON(res, getHistory());
      }
      else if (url === '/api/sync/history' && req.method === 'POST') {
        const body = await parseBody(req);
        saveHistory(body.history || []);
        sendJSON(res, { ok: true, count: (body.history || []).length });
      }
      // 404
      else {
        sendJSON(res, { error: 'Not Found' }, 404);
      }
    } catch (err) {
      sendJSON(res, { error: err.message }, 500);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`Quick Bookmarks server running on http://127.0.0.1:${port}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`Port ${port} in use, trying ${port + 1}`);
      server.listen(port + 1, '127.0.0.1');
    }
  });
}

function stopServer() {
  if (server) {
    server.close();
    server = null;
  }
}
```

**Step 2: Add window.services export and lifecycle hooks**

Append at the end of preload.js:

```js
// preload.js — Expose to renderer + lifecycle

function search(keyword) {
  if (!keyword) return { pins: getPins(), bookmarks: [], history: [] };

  const kw = keyword.toLowerCase();

  function score(item) {
    const title = (item.customTitle || item.title || '').toLowerCase();
    const url = (item.url || '').toLowerCase();
    if (title === kw) return 100;
    if (title.startsWith(kw)) return 80;
    if (title.includes(kw)) return 60;
    if (url.includes(kw)) return 40;
    return 0;
  }

  function filterAndSort(list) {
    return list
      .map(item => ({ ...item, _score: score(item) }))
      .filter(item => item._score > 0)
      .sort((a, b) => b._score - a._score);
  }

  return {
    pins: filterAndSort(getPins()),
    bookmarks: filterAndSort(getBookmarks()),
    history: filterAndSort(getHistory()),
  };
}

window.services = {
  getPins, addPin, removePin, updatePin, reorderPins,
  getBookmarks, getHistory,
  search,
  getServerStatus: () => ({ running: !!server }),
  getSettings,
};

// Start server when plugin loads
startServer();

// uTools lifecycle (if available)
if (typeof utools !== 'undefined') {
  utools.onPluginOut(() => {
    stopServer();
  });
}
```

**Step 3: Syntax check**

```bash
node -c utools-plugin/preload.js
```

**Step 4: Commit**

```bash
git add utools-plugin/preload.js
git commit -m "feat: add HTTP server and search/services API to preload.js"
```

---

### Task 4: Implement CSS — SaaS Glassmorphism Theme

**Files:**
- Create: `utools-plugin/assets/style.css`

**Step 1: Write the complete stylesheet**

```css
/* === Reset & Base === */
*, *::before, *::after {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

:root {
  --bg-primary: #1a1b1e;
  --bg-secondary: #25262b;
  --bg-card: rgba(255, 255, 255, 0.05);
  --bg-card-hover: rgba(255, 255, 255, 0.08);
  --bg-input: rgba(255, 255, 255, 0.06);
  --text-primary: #e4e4e7;
  --text-secondary: #a1a1aa;
  --text-muted: #71717a;
  --accent: #6366f1;
  --accent-hover: #818cf8;
  --danger: #ef4444;
  --border: rgba(255, 255, 255, 0.06);
  --border-focus: rgba(99, 102, 241, 0.5);
  --radius-card: 12px;
  --radius-sm: 8px;
  --radius-xs: 6px;
  --shadow-card: 0 2px 8px rgba(0, 0, 0, 0.3), 0 0 1px rgba(255, 255, 255, 0.05);
  --shadow-hover: 0 4px 16px rgba(0, 0, 0, 0.4), 0 0 1px rgba(255, 255, 255, 0.08);
  --transition-fast: 150ms ease;
  --transition-normal: 200ms ease;
  --font-stack: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
}

/* Light theme */
.light {
  --bg-primary: #f8f9fa;
  --bg-secondary: #ffffff;
  --bg-card: rgba(0, 0, 0, 0.03);
  --bg-card-hover: rgba(0, 0, 0, 0.06);
  --bg-input: rgba(0, 0, 0, 0.04);
  --text-primary: #18181b;
  --text-secondary: #52525b;
  --text-muted: #a1a1aa;
  --border: rgba(0, 0, 0, 0.08);
  --shadow-card: 0 2px 8px rgba(0, 0, 0, 0.08), 0 0 1px rgba(0, 0, 0, 0.05);
  --shadow-hover: 0 4px 16px rgba(0, 0, 0, 0.12);
}

body {
  font-family: var(--font-stack);
  background: var(--bg-primary);
  color: var(--text-primary);
  font-size: 13px;
  line-height: 1.5;
  overflow-x: hidden;
  -webkit-font-smoothing: antialiased;
}

#app {
  padding: 12px 16px;
  max-height: 500px;
  overflow-y: auto;
}

/* Scrollbar */
#app::-webkit-scrollbar { width: 4px; }
#app::-webkit-scrollbar-track { background: transparent; }
#app::-webkit-scrollbar-thumb { background: var(--border); border-radius: 2px; }
#app::-webkit-scrollbar-thumb:hover { background: var(--text-muted); }

/* === Search Box === */
.search-box {
  position: sticky;
  top: 0;
  z-index: 10;
  padding-bottom: 12px;
  background: var(--bg-primary);
}

.search-input {
  width: 100%;
  padding: 10px 14px 10px 38px;
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: 14px;
  outline: none;
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.search-input:focus {
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}

.search-input::placeholder {
  color: var(--text-muted);
}

.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
  pointer-events: none;
  font-size: 14px;
}

/* === Section Header === */
.section-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 8px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--text-muted);
}

.section-header::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--border);
}

.section-count {
  font-weight: 400;
  opacity: 0.6;
}

/* === Pin Grid === */
.pin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: 8px;
  margin-bottom: 8px;
}

.pin-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 8px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  cursor: pointer;
  transition: background var(--transition-fast), transform var(--transition-fast), box-shadow var(--transition-fast);
  will-change: transform;
  text-decoration: none;
  color: inherit;
}

.pin-card:hover {
  background: var(--bg-card-hover);
  transform: scale(1.02);
  box-shadow: var(--shadow-hover);
}

.pin-card:active {
  transform: scale(0.98);
}

.pin-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  object-fit: contain;
}

.pin-icon-placeholder {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  color: #fff;
}

.pin-title {
  font-size: 11px;
  color: var(--text-secondary);
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

/* Add button */
.pin-card-add {
  border-style: dashed;
  border-color: var(--text-muted);
  opacity: 0.5;
  transition: opacity var(--transition-fast);
}

.pin-card-add:hover {
  opacity: 1;
  background: var(--bg-card-hover);
}

/* === List Items (Bookmarks / History) === */
.list-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.list-item:hover {
  background: var(--bg-card-hover);
}

.list-item-icon {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  flex-shrink: 0;
  object-fit: contain;
}

.list-item-content {
  flex: 1;
  min-width: 0;
}

.list-item-title {
  font-size: 13px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.list-item-url {
  font-size: 11px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.list-item-time {
  font-size: 11px;
  color: var(--text-muted);
  flex-shrink: 0;
}

/* === Context Menu === */
.context-menu {
  position: fixed;
  z-index: 100;
  min-width: 160px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-hover);
  padding: 4px;
  display: none;
}

.context-menu.show {
  display: block;
}

.context-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--radius-xs);
  font-size: 12px;
  color: var(--text-primary);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.context-menu-item:hover {
  background: var(--bg-card-hover);
}

.context-menu-item.danger {
  color: var(--danger);
}

.context-menu-divider {
  height: 1px;
  background: var(--border);
  margin: 4px 0;
}

/* === Modal (Edit Pin) === */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 200;
  display: none;
  align-items: center;
  justify-content: center;
}

.modal-overlay.show {
  display: flex;
}

.modal {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-hover);
  padding: 20px;
  width: 320px;
  max-width: 90%;
}

.modal-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 16px;
}

.modal-field {
  margin-bottom: 12px;
}

.modal-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.3px;
  margin-bottom: 4px;
}

.modal-input {
  width: 100%;
  padding: 8px 10px;
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  color: var(--text-primary);
  font-size: 13px;
  outline: none;
  transition: border-color var(--transition-fast);
}

.modal-input:focus {
  border-color: var(--border-focus);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

.btn {
  padding: 6px 14px;
  border-radius: var(--radius-xs);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--border);
  transition: background var(--transition-fast);
}

.btn-secondary {
  background: transparent;
  color: var(--text-secondary);
}

.btn-secondary:hover {
  background: var(--bg-card-hover);
}

.btn-primary {
  background: var(--accent);
  color: #fff;
  border-color: var(--accent);
}

.btn-primary:hover {
  background: var(--accent-hover);
}

/* === Empty State === */
.empty-state {
  text-align: center;
  padding: 32px 16px;
  color: var(--text-muted);
  font-size: 13px;
}

/* === Loading === */
.loading-dot {
  display: inline-block;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-muted);
  animation: pulse 1s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}

/* === Virtual scroll container === */
.virtual-scroll {
  position: relative;
  overflow-y: auto;
  max-height: 280px;
}
```

**Step 2: Commit**

```bash
git add utools-plugin/assets/style.css
git commit -m "feat: add SaaS glassmorphism theme stylesheet"
```

---

### Task 5: Implement api.js — Frontend-Preload Bridge

**Files:**
- Create: `utools-plugin/assets/api.js`

**Step 1: Write api.js**

```js
// api.js — Thin wrapper around window.services from preload

const api = {
  getPins() {
    return window.services.getPins();
  },

  addPin(data) {
    return window.services.addPin(data);
  },

  removePin(id) {
    return window.services.removePin(id);
  },

  updatePin(id, updates) {
    return window.services.updatePin(id, updates);
  },

  reorderPins(orderedIds) {
    return window.services.reorderPins(orderedIds);
  },

  search(keyword) {
    return window.services.search(keyword);
  },

  getBookmarks() {
    return window.services.getBookmarks();
  },

  getHistory() {
    return window.services.getHistory();
  },

  getServerStatus() {
    return window.services.getServerStatus();
  },
};
```

**Step 2: Commit**

```bash
git add utools-plugin/assets/api.js
git commit -m "feat: add api.js frontend-preload bridge"
```

---

### Task 6: Implement app.js — Main Panel Rendering

**Files:**
- Create: `utools-plugin/assets/app.js`

**Step 1: Write the main app logic**

This is the largest file. It handles:
- Panel rendering (pins grid + recent list)
- Search with debounce
- Context menu for pin management
- Edit modal
- uTools lifecycle events

```js
// app.js — Main application logic

(function () {
  'use strict';

  const DEBOUNCE_MS = 150;
  const COLORS = [
    '#6366f1', '#ec4899', '#f59e0b', '#10b981',
    '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6',
  ];

  // === State ===
  let currentKeyword = '';
  let contextMenuTarget = null;

  // === Helpers ===
  function debounce(fn, ms) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  }

  function timeAgo(ts) {
    const diff = Date.now() - ts;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return mins + 'm';
    const hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h';
    const days = Math.floor(hours / 24);
    if (days < 30) return days + 'd';
    return Math.floor(days / 30) + 'mo';
  }

  function getColorForUrl(url) {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
      hash = ((hash << 5) - hash + url.charCodeAt(i)) | 0;
    }
    return COLORS[Math.abs(hash) % COLORS.length];
  }

  function getInitial(title) {
    return (title || '?').charAt(0).toUpperCase();
  }

  function escapeHtml(str) {
    const el = document.createElement('div');
    el.textContent = str;
    return el.innerHTML;
  }

  function getDomain(url) {
    try { return new URL(url).hostname; }
    catch { return url; }
  }

  // === Render Helpers ===
  function renderFavicon(item, size = 20) {
    const icon = item.customIcon || item.favicon;
    if (icon) {
      return `<img class="${size > 20 ? 'pin-icon' : 'list-item-icon'}" src="${escapeHtml(icon)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
        <div class="pin-icon-placeholder" style="display:none;width:${size}px;height:${size}px;background:${getColorForUrl(item.url)}">${getInitial(item.customTitle || item.title)}</div>`;
    }
    return `<div class="pin-icon-placeholder" style="width:${size}px;height:${size}px;background:${getColorForUrl(item.url)}">${getInitial(item.customTitle || item.title)}</div>`;
  }

  function renderPinCard(pin) {
    const title = escapeHtml(pin.customTitle || pin.title || getDomain(pin.url));
    return `<div class="pin-card" data-pin-id="${pin.id}" data-url="${escapeHtml(pin.url)}" title="${escapeHtml(pin.url)}">
      ${renderFavicon(pin, 28)}
      <span class="pin-title">${title}</span>
    </div>`;
  }

  function renderAddCard() {
    return `<div class="pin-card pin-card-add" id="add-pin-btn" title="添加链接">
      <div class="pin-icon-placeholder" style="width:28px;height:28px;background:transparent;color:var(--text-muted);font-size:20px">+</div>
      <span class="pin-title">添加</span>
    </div>`;
  }

  function renderListItem(item, showTime) {
    const title = escapeHtml(item.customTitle || item.title || '无标题');
    const url = escapeHtml(getDomain(item.url));
    const time = showTime && item.lastVisitTime ? timeAgo(item.lastVisitTime) : '';
    return `<div class="list-item" data-url="${escapeHtml(item.url)}" title="${escapeHtml(item.url)}">
      ${renderFavicon(item, 20)}
      <div class="list-item-content">
        <div class="list-item-title">${title}</div>
        <div class="list-item-url">${url}</div>
      </div>
      ${time ? `<span class="list-item-time">${time}</span>` : ''}
    </div>`;
  }

  function renderSection(label, count, content) {
    if (!content) return '';
    return `<div class="section-header">${label} <span class="section-count">(${count})</span></div>${content}`;
  }

  // === Main Render ===
  function renderPanel() {
    const pins = api.getPins();
    const history = api.getHistory().slice(0, 10);

    let html = '';

    // Search box
    html += `<div class="search-box">
      <div style="position:relative">
        <span class="search-icon">&#x1F50D;</span>
        <input class="search-input" id="search-input" type="text" placeholder="搜索书签、历史、链接..." autofocus>
      </div>
    </div>`;

    // Pins grid
    if (pins.length > 0 || true) {
      const pinCards = pins.map(renderPinCard).join('') + renderAddCard();
      html += renderSection('&#x1F4CC; 置顶链接', pins.length,
        `<div class="pin-grid">${pinCards}</div>`);
    }

    // Recent history
    if (history.length > 0) {
      const items = history.map(item => renderListItem(item, true)).join('');
      html += renderSection('&#x1F552; 最近访问', history.length, items);
    } else {
      html += `<div class="empty-state">暂无历史记录，请确保浏览器扩展已连接</div>`;
    }

    document.getElementById('app').innerHTML = html;
    bindEvents();
  }

  function renderSearchResults(keyword) {
    const results = api.search(keyword);
    let html = '';

    // Keep search box
    html += `<div class="search-box">
      <div style="position:relative">
        <span class="search-icon">&#x1F50D;</span>
        <input class="search-input" id="search-input" type="text" value="${escapeHtml(keyword)}" autofocus>
      </div>
    </div>`;

    const total = results.pins.length + results.bookmarks.length + results.history.length;

    if (total === 0) {
      html += `<div class="empty-state">没有找到 "${escapeHtml(keyword)}" 相关结果</div>`;
    } else {
      if (results.pins.length > 0) {
        const items = results.pins.map(renderPinCard).join('');
        html += renderSection('&#x1F4CC; 置顶', results.pins.length,
          `<div class="pin-grid">${items}</div>`);
      }
      if (results.bookmarks.length > 0) {
        const items = results.bookmarks.slice(0, 20).map(item => renderListItem(item, false)).join('');
        html += renderSection('&#x1F516; 书签', results.bookmarks.length, items);
      }
      if (results.history.length > 0) {
        const items = results.history.slice(0, 20).map(item => renderListItem(item, true)).join('');
        html += renderSection('&#x1F552; 历史', results.history.length, items);
      }
    }

    document.getElementById('app').innerHTML = html;
    bindEvents();

    // Restore cursor position
    const input = document.getElementById('search-input');
    if (input) {
      input.focus();
      input.setSelectionRange(keyword.length, keyword.length);
    }
  }

  // === Event Binding ===
  function bindEvents() {
    const input = document.getElementById('search-input');
    if (input) {
      input.addEventListener('input', debounce((e) => {
        currentKeyword = e.target.value.trim();
        if (currentKeyword) {
          renderSearchResults(currentKeyword);
        } else {
          renderPanel();
        }
      }, DEBOUNCE_MS));
    }

    // Pin card clicks → open URL
    document.querySelectorAll('.pin-card[data-url]').forEach(card => {
      card.addEventListener('click', () => {
        utools.shellOpenExternal(card.dataset.url);
        utools.hideMainWindow();
      });
    });

    // List item clicks → open URL
    document.querySelectorAll('.list-item[data-url]').forEach(item => {
      item.addEventListener('click', () => {
        utools.shellOpenExternal(item.dataset.url);
        utools.hideMainWindow();
      });
    });

    // Add pin button
    const addBtn = document.getElementById('add-pin-btn');
    if (addBtn) {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showAddModal();
      });
    }

    // Pin card right-click → context menu
    document.querySelectorAll('.pin-card[data-pin-id]').forEach(card => {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        contextMenuTarget = card.dataset.pinId;
        showContextMenu(e.clientX, e.clientY);
      });
    });
  }

  // === Context Menu ===
  function showContextMenu(x, y) {
    hideContextMenu();
    const menu = document.createElement('div');
    menu.className = 'context-menu show';
    menu.id = 'ctx-menu';
    menu.innerHTML = `
      <div class="context-menu-item" data-action="edit">&#9998; 编辑</div>
      <div class="context-menu-item" data-action="move-left">&#8592; 左移</div>
      <div class="context-menu-item" data-action="move-right">&#8594; 右移</div>
      <div class="context-menu-divider"></div>
      <div class="context-menu-item danger" data-action="delete">&#128465; 删除</div>
    `;
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    document.body.appendChild(menu);

    menu.addEventListener('click', (e) => {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (!action || !contextMenuTarget) return;

      if (action === 'delete') {
        api.removePin(contextMenuTarget);
        renderPanel();
      } else if (action === 'edit') {
        showEditModal(contextMenuTarget);
      } else if (action === 'move-left' || action === 'move-right') {
        const pins = api.getPins();
        const idx = pins.findIndex(p => p.id === contextMenuTarget);
        const swapIdx = action === 'move-left' ? idx - 1 : idx + 1;
        if (swapIdx >= 0 && swapIdx < pins.length) {
          const ids = pins.map(p => p.id);
          [ids[idx], ids[swapIdx]] = [ids[swapIdx], ids[idx]];
          api.reorderPins(ids);
          renderPanel();
        }
      }
      hideContextMenu();
    });

    // Click outside to close
    setTimeout(() => {
      document.addEventListener('click', hideContextMenu, { once: true });
    }, 0);
  }

  function hideContextMenu() {
    const menu = document.getElementById('ctx-menu');
    if (menu) menu.remove();
  }

  // === Modal ===
  function showEditModal(pinId) {
    const pins = api.getPins();
    const pin = pins.find(p => p.id === pinId);
    if (!pin) return;

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay show';
    overlay.id = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-title">编辑链接</div>
        <div class="modal-field">
          <div class="modal-label">名称</div>
          <input class="modal-input" id="modal-title" value="${escapeHtml(pin.customTitle || pin.title || '')}">
        </div>
        <div class="modal-field">
          <div class="modal-label">图标 URL</div>
          <input class="modal-input" id="modal-icon" value="${escapeHtml(pin.customIcon || '')}" placeholder="留空使用默认图标">
        </div>
        <div class="modal-field">
          <div class="modal-label">网址</div>
          <input class="modal-input" value="${escapeHtml(pin.url)}" readonly style="opacity:0.6">
        </div>
        <div class="modal-actions">
          <button class="btn btn-secondary" id="modal-cancel">取消</button>
          <button class="btn btn-primary" id="modal-save">保存</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
    document.getElementById('modal-save').addEventListener('click', () => {
      const title = document.getElementById('modal-title').value.trim();
      const icon = document.getElementById('modal-icon').value.trim();
      api.updatePin(pinId, {
        customTitle: title || null,
        customIcon: icon || null,
      });
      closeModal();
      renderPanel();
    });
  }

  function showAddModal() {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay show';
    overlay.id = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-title">添加链接</div>
        <div class="modal-field">
          <div class="modal-label">网址</div>
          <input class="modal-input" id="modal-url" placeholder="https://">
        </div>
        <div class="modal-field">
          <div class="modal-label">名称（可选）</div>
          <input class="modal-input" id="modal-title" placeholder="留空自动获取">
        </div>
        <div class="modal-actions">
          <button class="btn btn-secondary" id="modal-cancel">取消</button>
          <button class="btn btn-primary" id="modal-save">添加</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
    document.getElementById('modal-save').addEventListener('click', () => {
      const url = document.getElementById('modal-url').value.trim();
      const title = document.getElementById('modal-title').value.trim();
      if (!url) return;
      api.addPin({
        url,
        title: title || getDomain(url),
        favicon: null,
      });
      closeModal();
      renderPanel();
    });
  }

  function closeModal() {
    const overlay = document.getElementById('modal-overlay');
    if (overlay) overlay.remove();
  }

  // === Theme Detection ===
  function applyTheme() {
    if (typeof utools !== 'undefined' && !utools.isDarkColors()) {
      document.body.classList.add('light');
    } else {
      document.body.classList.remove('light');
    }
  }

  // === uTools Lifecycle ===
  function init() {
    applyTheme();
    renderPanel();
  }

  if (typeof utools !== 'undefined') {
    utools.onPluginEnter(({ code, type, payload }) => {
      applyTheme();
      if (code === 'search-all' && payload) {
        currentKeyword = payload;
        renderSearchResults(payload);
      } else {
        currentKeyword = '';
        renderPanel();
      }
    });
  }

  // Init on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
```

**Step 2: Commit**

```bash
git add utools-plugin/assets/app.js
git commit -m "feat: implement main panel UI with search, pins, context menu, and modals"
```

---

### Task 7: Scaffold Chrome Extension — manifest.json + background.js

**Files:**
- Create: `chrome-extension/manifest.json`
- Create: `chrome-extension/background.js`

**Step 1: Create directory**

```bash
mkdir -p chrome-extension/popup chrome-extension/icons
```

**Step 2: Write manifest.json**

```json
{
  "manifest_version": 3,
  "name": "Quick Bookmarks Connector",
  "version": "1.0.0",
  "description": "为 uTools Quick Bookmarks 提供书签和历史数据",
  "permissions": [
    "bookmarks",
    "history",
    "activeTab",
    "contextMenus"
  ],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    }
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

**Step 3: Write background.js**

```js
// background.js — Service Worker for Quick Bookmarks Connector

const API_BASE = 'http://127.0.0.1:9527';
const HISTORY_SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes
const HEALTH_CHECK_INTERVAL = 30 * 1000;     // 30 seconds

let isConnected = false;

// === HTTP Helpers ===
async function post(path, data) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

async function get(path) {
  const res = await fetch(`${API_BASE}${path}`);
  return res.json();
}

// === Health Check ===
async function checkHealth() {
  try {
    await get('/api/health');
    if (!isConnected) {
      isConnected = true;
      updateIcon(true);
    }
  } catch {
    if (isConnected) {
      isConnected = false;
      updateIcon(false);
    }
  }
}

function updateIcon(connected) {
  const path = connected ? 'icons/icon' : 'icons/icon';
  chrome.action.setBadgeText({ text: connected ? '' : '!' });
  chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
}

// === Bookmark Sync ===
async function syncAllBookmarks() {
  if (!isConnected) return;
  try {
    const tree = await chrome.bookmarks.getTree();
    const bookmarks = flattenBookmarks(tree, '');
    await post('/api/sync/bookmarks', { bookmarks });
    console.log(`Synced ${bookmarks.length} bookmarks`);
  } catch (err) {
    console.error('Bookmark sync failed:', err);
  }
}

function flattenBookmarks(nodes, folder) {
  const result = [];
  for (const node of nodes) {
    if (node.url) {
      result.push({
        id: 'bm_' + node.id,
        url: node.url,
        title: node.title || '',
        favicon: `https://www.google.com/s2/favicons?domain=${new URL(node.url).hostname}&sz=32`,
        folder: folder,
        dateAdded: node.dateAdded || 0,
      });
    }
    if (node.children) {
      const subFolder = folder ? `${folder}/${node.title}` : node.title;
      result.push(...flattenBookmarks(node.children, subFolder));
    }
  }
  return result;
}

// Listen for bookmark changes
chrome.bookmarks.onCreated.addListener(() => syncAllBookmarks());
chrome.bookmarks.onRemoved.addListener(() => syncAllBookmarks());
chrome.bookmarks.onChanged.addListener(() => syncAllBookmarks());

// === History Sync ===
async function syncRecentHistory() {
  if (!isConnected) return;
  try {
    const items = await chrome.history.search({
      text: '',
      maxResults: 200,
      startTime: Date.now() - 7 * 24 * 60 * 60 * 1000, // last 7 days
    });
    const history = items.map(item => ({
      id: 'hi_' + item.id,
      url: item.url,
      title: item.title || '',
      favicon: `https://www.google.com/s2/favicons?domain=${new URL(item.url).hostname}&sz=32`,
      visitCount: item.visitCount || 0,
      lastVisitTime: item.lastVisitTime || 0,
    }));
    await post('/api/sync/history', { history });
    console.log(`Synced ${history.length} history items`);
  } catch (err) {
    console.error('History sync failed:', err);
  }
}

// === Context Menu: Pin current page ===
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'pin-to-quick-bookmarks',
    title: '添加到 Quick Bookmarks',
    contexts: ['page'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'pin-to-quick-bookmarks' && tab) {
    if (!isConnected) {
      console.warn('Not connected to Quick Bookmarks');
      return;
    }
    try {
      await post('/api/pin', {
        url: tab.url,
        title: tab.title || '',
        favicon: tab.favIconUrl || null,
      });
      console.log('Pinned:', tab.url);
    } catch (err) {
      console.error('Pin failed:', err);
    }
  }
});

// === Message handler for popup ===
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'getStatus') {
    sendResponse({ connected: isConnected });
  } else if (msg.action === 'pinCurrentTab') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab || !isConnected) {
        sendResponse({ ok: false, error: 'Not connected' });
        return;
      }
      try {
        const result = await post('/api/pin', {
          url: tab.url,
          title: tab.title || '',
          favicon: tab.favIconUrl || null,
        });
        sendResponse({ ok: true, pin: result });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
    });
    return true; // async sendResponse
  }
});

// === Init ===
checkHealth();
setInterval(checkHealth, HEALTH_CHECK_INTERVAL);

// Initial sync after connection
setTimeout(async () => {
  if (isConnected) {
    await syncAllBookmarks();
    await syncRecentHistory();
  }
}, 3000);

// Periodic history sync
setInterval(syncRecentHistory, HISTORY_SYNC_INTERVAL);
```

**Step 4: Commit**

```bash
git add chrome-extension/
git commit -m "feat: scaffold Chrome extension with bookmark/history sync and pin support"
```

---

### Task 8: Implement Chrome Extension Popup

**Files:**
- Create: `chrome-extension/popup/popup.html`
- Create: `chrome-extension/popup/popup.css`
- Create: `chrome-extension/popup/popup.js`

**Step 1: Write popup.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div class="popup">
    <h1 class="popup-title">&#x1F4CC; Quick Bookmarks</h1>

    <div id="connected-view" style="display:none">
      <div class="field">
        <label class="label">标题</label>
        <input class="input" id="pin-title" placeholder="自动获取">
      </div>
      <div class="field">
        <label class="label">网址</label>
        <div class="url-display" id="pin-url"></div>
      </div>
      <button class="btn-pin" id="btn-pin">添加到 Quick Bookmarks</button>
      <div class="msg" id="msg"></div>
    </div>

    <div id="disconnected-view" style="display:none">
      <div class="status-badge disconnected">
        <span class="dot"></span> 未连接 uTools
      </div>
      <p class="hint">请确保 uTools Quick Bookmarks 插件已启动</p>
    </div>

    <div class="status-bar" id="status-bar"></div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
```

**Step 2: Write popup.css**

```css
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  width: 300px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #1a1b1e;
  color: #e4e4e7;
  font-size: 13px;
}

.popup { padding: 16px; }

.popup-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 14px;
}

.field { margin-bottom: 12px; }

.label {
  display: block;
  font-size: 11px;
  font-weight: 600;
  color: #71717a;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  margin-bottom: 4px;
}

.input {
  width: 100%;
  padding: 8px 10px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 6px;
  color: #e4e4e7;
  font-size: 13px;
  outline: none;
}

.input:focus {
  border-color: rgba(99,102,241,0.5);
}

.url-display {
  font-size: 12px;
  color: #a1a1aa;
  padding: 8px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.btn-pin {
  width: 100%;
  padding: 8px;
  background: #6366f1;
  color: #fff;
  border: none;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background 150ms;
}

.btn-pin:hover { background: #818cf8; }
.btn-pin:disabled { opacity: 0.5; cursor: not-allowed; }

.msg {
  margin-top: 8px;
  font-size: 12px;
  text-align: center;
  min-height: 18px;
}

.msg.success { color: #10b981; }
.msg.error { color: #ef4444; }

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 12px;
  margin-bottom: 8px;
}

.status-badge .dot {
  width: 6px; height: 6px;
  border-radius: 50%;
}

.status-badge.connected { background: rgba(16,185,129,0.1); color: #10b981; }
.status-badge.connected .dot { background: #10b981; }
.status-badge.disconnected { background: rgba(239,68,68,0.1); color: #ef4444; }
.status-badge.disconnected .dot { background: #ef4444; }

.hint { font-size: 12px; color: #71717a; }

.status-bar {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255,255,255,0.06);
  font-size: 11px;
}
```

**Step 3: Write popup.js**

```js
document.addEventListener('DOMContentLoaded', async () => {
  const connectedView = document.getElementById('connected-view');
  const disconnectedView = document.getElementById('disconnected-view');
  const statusBar = document.getElementById('status-bar');
  const btnPin = document.getElementById('btn-pin');
  const titleInput = document.getElementById('pin-title');
  const urlDisplay = document.getElementById('pin-url');
  const msg = document.getElementById('msg');

  // Get connection status
  chrome.runtime.sendMessage({ action: 'getStatus' }, (res) => {
    if (res && res.connected) {
      connectedView.style.display = 'block';
      statusBar.innerHTML = '<span class="status-badge connected"><span class="dot"></span> 已连接</span>';

      // Fill current tab info
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (tab) {
          titleInput.value = tab.title || '';
          urlDisplay.textContent = tab.url || '';
        }
      });
    } else {
      disconnectedView.style.display = 'block';
      statusBar.innerHTML = '<span class="status-badge disconnected"><span class="dot"></span> 未连接</span>';
    }
  });

  // Pin button
  btnPin.addEventListener('click', () => {
    btnPin.disabled = true;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      const customTitle = titleInput.value.trim();

      chrome.runtime.sendMessage({
        action: 'pinCurrentTab',
        title: customTitle || tab.title,
      }, (res) => {
        if (res && res.ok) {
          msg.className = 'msg success';
          msg.textContent = '已添加到 Quick Bookmarks ✓';
          setTimeout(() => window.close(), 1000);
        } else {
          msg.className = 'msg error';
          msg.textContent = '添加失败: ' + (res?.error || '未知错误');
          btnPin.disabled = false;
        }
      });
    });
  });
});
```

**Step 4: Commit**

```bash
git add chrome-extension/popup/
git commit -m "feat: implement Chrome extension popup for one-click pinning"
```

---

### Task 9: Generate Placeholder Icons

**Files:**
- Create: `utools-plugin/logo.png`
- Create: `chrome-extension/icons/icon16.png`
- Create: `chrome-extension/icons/icon48.png`
- Create: `chrome-extension/icons/icon128.png`

**Step 1: Generate SVG-based icons using Node.js script**

Create a temporary script `scripts/gen-icons.js`:

```js
// Generate simple placeholder icons as PNG using Canvas
// Run: node scripts/gen-icons.js
// Requires: npm install canvas (or just use placeholder PNGs)

const fs = require('fs');
const { createCanvas } = require('canvas');

function generateIcon(size, outputPath) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Background gradient
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#6366f1');
  gradient.addColorStop(1, '#818cf8');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, size * 0.2);
  ctx.fill();

  // Text "Q"
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${size * 0.55}px -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Q', size / 2, size / 2 + size * 0.03);

  const buffer = canvas.toBuffer('image/png');
  fs.writeFileSync(outputPath, buffer);
  console.log(`Generated: ${outputPath}`);
}

generateIcon(128, 'utools-plugin/logo.png');
generateIcon(16, 'chrome-extension/icons/icon16.png');
generateIcon(48, 'chrome-extension/icons/icon48.png');
generateIcon(128, 'chrome-extension/icons/icon128.png');
```

If `canvas` npm package is not available, create simple 1-color PNGs manually or use any PNG editor. The icons are placeholders — a purple rounded square with "Q" letter.

**Step 2: Commit**

```bash
git add utools-plugin/logo.png chrome-extension/icons/
git commit -m "feat: add placeholder icons for plugin and extension"
```

---

### Task 10: Integration Testing & Polish

**Files:**
- Modify: `utools-plugin/preload.js` (if adjustments needed)
- Modify: `utools-plugin/assets/app.js` (if adjustments needed)

**Step 1: Manual test checklist for uTools plugin**

1. Open uTools Developer Tools → select `utools-plugin/plugin.json`
2. Type "bm" or "Quick Bookmarks" → panel should appear with search box + empty pins grid
3. Click "+" to add a pin → modal appears, enter URL → pin appears in grid
4. Right-click pin → context menu (edit/move/delete) works
5. Type in search box → results filter correctly
6. Click a link → opens in browser, uTools hides

**Step 2: Manual test checklist for Chrome extension**

1. Load `chrome-extension/` as unpacked extension in `chrome://extensions`
2. Click extension icon → popup shows connection status
3. If uTools plugin is running → shows "已连接", fill in title, click "添加"
4. Right-click any page → "添加到 Quick Bookmarks" context menu works
5. Bookmarks should sync on extension load
6. History syncs every 5 minutes

**Step 3: Adjust panel height dynamically**

Add to `app.js` init function:

```js
// Dynamically adjust uTools height based on content
function adjustHeight() {
  if (typeof utools !== 'undefined') {
    const height = Math.min(500, Math.max(200, document.getElementById('app').scrollHeight + 20));
    utools.setExpendHeight(height);
  }
}
```

Call `adjustHeight()` after each render.

**Step 4: Final commit**

```bash
git add -A
git commit -m "feat: polish integration, add dynamic height adjustment"
```

---

## Summary: File Inventory

```
utools-plugin/
├── plugin.json              # Task 1
├── preload.js               # Task 2 + 3
├── index.html               # Task 1
├── logo.png                 # Task 9
└── assets/
    ├── style.css            # Task 4
    ├── api.js               # Task 5
    └── app.js               # Task 6

chrome-extension/
├── manifest.json            # Task 7
├── background.js            # Task 7
├── popup/
│   ├── popup.html           # Task 8
│   ├── popup.css            # Task 8
│   └── popup.js             # Task 8
└── icons/
    ├── icon16.png           # Task 9
    ├── icon48.png           # Task 9
    └── icon128.png          # Task 9
```
