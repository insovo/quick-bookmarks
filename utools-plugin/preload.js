// ============================================================
// Section 1: DB Layer — Pins
// ============================================================

const DB_KEYS = {
  PINS: 'pins:list',
  BOOKMARKS: 'cache:bookmarks',
  HISTORY: 'cache:history',
  SETTINGS: 'settings',
  GROUPS: 'groups:list',
};

function getPins() {
  return JSON.parse(utools.dbStorage.getItem(DB_KEYS.PINS) || '[]');
}

function savePins(pins) {
  utools.dbStorage.setItem(DB_KEYS.PINS, JSON.stringify(pins));
}

function addPin({ url, title, favicon, groupId }) {
  const pins = getPins();
  const pin = {
    id: 'pin_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    url,
    title,
    favicon: favicon || null,
    customIcon: null,
    customTitle: null,
    groupId: groupId || null,
    order: pins.length,
    createdAt: Date.now(),
  };
  pins.push(pin);
  savePins(pins);
  return pin;
}

function removePin(id) {
  const pins = getPins().filter(p => p.id !== id);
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

// ============================================================
// Section 1b: DB Layer — Groups
// ============================================================

function getGroups() {
  return JSON.parse(utools.dbStorage.getItem(DB_KEYS.GROUPS) || '[]');
}

function saveGroups(groups) {
  utools.dbStorage.setItem(DB_KEYS.GROUPS, JSON.stringify(groups));
}

function addGroup(name) {
  const groups = getGroups();
  const pins = getPins().filter(p => !p.groupId);
  const allOrders = [...pins.map(p => p.order), ...groups.map(g => g.order), 0];
  const group = {
    id: 'grp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    name,
    icon: null,
    order: Math.max(...allOrders) + 1,
    createdAt: Date.now(),
  };
  groups.push(group);
  saveGroups(groups);
  return group;
}

function removeGroup(id) {
  const groups = getGroups().filter(g => g.id !== id);
  saveGroups(groups);
  // 组内 pin 变为独立
  const pins = getPins();
  pins.forEach(p => { if (p.groupId === id) p.groupId = null; });
  savePins(pins);
}

function updateGroup(id, updates) {
  const groups = getGroups();
  const idx = groups.findIndex(g => g.id === id);
  if (idx === -1) return null;
  Object.assign(groups[idx], updates);
  saveGroups(groups);
  return groups[idx];
}

function getGroupPins(groupId) {
  return getPins().filter(p => p.groupId === groupId).sort((a, b) => a.order - b.order);
}

function addPinToGroup(pinId, groupId) {
  const pins = getPins();
  const pin = pins.find(p => p.id === pinId);
  if (!pin) return;
  pin.groupId = groupId;
  pin.order = pins.filter(p => p.groupId === groupId).length;
  savePins(pins);
}

function removePinFromGroup(pinId) {
  const pins = getPins();
  const pin = pins.find(p => p.id === pinId);
  if (!pin || !pin.groupId) return;
  pin.groupId = null;
  const groups = getGroups();
  const allOrders = [...pins.filter(p => !p.groupId).map(p => p.order), ...groups.map(g => g.order), 0];
  pin.order = Math.max(...allOrders) + 1;
  savePins(pins);
}

function mergeGroups(sourceGroupId, targetGroupId) {
  const pins = getPins();
  const targetPins = pins.filter(p => p.groupId === targetGroupId);
  let maxOrder = targetPins.length > 0 ? Math.max(...targetPins.map(p => p.order)) + 1 : 0;
  pins.forEach(p => {
    if (p.groupId === sourceGroupId) {
      p.groupId = targetGroupId;
      p.order = maxOrder++;
    }
  });
  savePins(pins);
  // 删除源分组
  const groups = getGroups().filter(g => g.id !== sourceGroupId);
  saveGroups(groups);
}

function getGridItems() {
  const pins = getPins().filter(p => !p.groupId);
  const groups = getGroups();
  const items = [];
  pins.forEach(p => items.push({ type: 'pin', id: p.id, order: p.order, data: p }));
  groups.forEach(g => items.push({ type: 'group', id: g.id, order: g.order, data: g }));
  items.sort((a, b) => a.order - b.order);
  return items;
}

function reorderGrid(orderedIds) {
  const pins = getPins();
  const groups = getGroups();
  const pinMap = Object.fromEntries(pins.map(p => [p.id, p]));
  const groupMap = Object.fromEntries(groups.map(g => [g.id, g]));
  orderedIds.forEach((id, i) => {
    if (pinMap[id]) pinMap[id].order = i;
    if (groupMap[id]) groupMap[id].order = i;
  });
  savePins(pins);
  saveGroups(groups);
}

function reorderGroupPins(groupId, orderedPinIds) {
  const pins = getPins();
  orderedPinIds.forEach((id, i) => {
    const pin = pins.find(p => p.id === id);
    if (pin) pin.order = i;
  });
  savePins(pins);
}

// ============================================================
// Section 1c: Bookmark / History Cache
// ============================================================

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

// ============================================================
// Section 1d: Bookmark HTML Import
// ============================================================

const fs = require('fs');

function parseBookmarkHtml(html) {
  const result = [];
  const lines = html.split('\n');
  const folderStack = [];
  let pendingFolder = null;

  for (const line of lines) {
    const trimmed = line.trim();

    const folderMatch = trimmed.match(/<H3[^>]*>([^<]+)<\/H3>/i);
    if (folderMatch) {
      pendingFolder = folderMatch[1];
      continue;
    }

    if (/<DL>/i.test(trimmed)) {
      folderStack.push(pendingFolder || '');
      pendingFolder = null;
      continue;
    }

    if (/<\/DL>/i.test(trimmed)) {
      folderStack.pop();
      continue;
    }

    const linkMatch = trimmed.match(/<A\s+([^>]+)>([^<]*)<\/A>/i);
    if (linkMatch) {
      const attrs = linkMatch[1];
      const title = linkMatch[2];
      const hrefMatch = attrs.match(/HREF="([^"]+)"/i);
      const iconMatch = attrs.match(/ICON="([^"]+)"/i);

      if (hrefMatch) {
        const namedFolders = folderStack.filter(f => f);
        const folder = namedFolders.length > 1 ? namedFolders[namedFolders.length - 1] : null;
        result.push({
          url: hrefMatch[1],
          title: title || '',
          favicon: iconMatch ? iconMatch[1] : null,
          folder,
        });
      }
    }
  }

  return result;
}

function importBookmarkFile(filePath) {
  const html = fs.readFileSync(filePath, 'utf-8');
  return importBookmarkHtml(html);
}

function importBookmarkHtml(html) {
  const items = parseBookmarkHtml(html);
  const pins = getPins();
  const groups = getGroups();
  const folderMap = {};

  let maxOrder = 0;
  pins.filter(p => !p.groupId).forEach(p => { if (p.order > maxOrder) maxOrder = p.order; });
  groups.forEach(g => { if (g.order > maxOrder) maxOrder = g.order; });

  for (const item of items) {
    if (item.folder && !folderMap[item.folder]) {
      let group = groups.find(g => g.name === item.folder);
      if (!group) {
        maxOrder++;
        group = {
          id: 'grp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
          name: item.folder,
          icon: null,
          order: maxOrder,
          createdAt: Date.now(),
        };
        groups.push(group);
      }
      folderMap[item.folder] = group.id;
    }
  }

  let added = 0;
  for (const item of items) {
    if (pins.some(p => p.url === item.url)) continue;
    const groupId = item.folder ? (folderMap[item.folder] || null) : null;
    const order = groupId
      ? pins.filter(p => p.groupId === groupId).length
      : (++maxOrder);
    pins.push({
      id: 'pin_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      url: item.url,
      title: item.title,
      favicon: item.favicon || null,
      customIcon: null,
      customTitle: null,
      groupId,
      order,
      createdAt: Date.now(),
    });
    added++;
  }

  savePins(pins);
  saveGroups(groups);
  return { added, groups: Object.keys(folderMap).length, total: items.length, skipped: items.length - added };
}

// ============================================================
// Section 1e: Bookmark HTML Export
// ============================================================

function exportBookmarkHtml() {
  const pins = getPins();
  const groups = getGroups();
  const standalone = pins.filter(p => !p.groupId).sort((a, b) => a.order - b.order);
  const groupMap = {};
  groups.forEach(g => { groupMap[g.id] = { group: g, pins: [] }; });
  pins.filter(p => p.groupId && groupMap[p.groupId])
    .sort((a, b) => a.order - b.order)
    .forEach(p => groupMap[p.groupId].pins.push(p));

  let html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n';
  html += '<!-- This is an automatically generated file. -->\n';
  html += '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n';
  html += '<TITLE>Bookmarks</TITLE>\n';
  html += '<H1>Bookmarks</H1>\n';
  html += '<DL><p>\n';

  function pinToHtml(pin, indent) {
    const title = pin.customTitle || pin.title || '';
    const icon = pin.customIcon || pin.favicon;
    const iconAttr = icon ? ' ICON="' + icon + '"' : '';
    return indent + '<DT><A HREF="' + pin.url + '"' + iconAttr + '>' + title + '</A>\n';
  }

  // 独立 pin
  standalone.forEach(p => { html += pinToHtml(p, '    '); });

  // 分组
  groups.sort((a, b) => a.order - b.order).forEach(g => {
    const entry = groupMap[g.id];
    html += '    <DT><H3>' + g.name + '</H3>\n';
    html += '    <DL><p>\n';
    entry.pins.forEach(p => { html += pinToHtml(p, '        '); });
    html += '    </DL><p>\n';
  });

  html += '</DL><p>\n';
  return html;
}

function exportBookmarkFile(filePath) {
  fs.writeFileSync(filePath, exportBookmarkHtml(), 'utf-8');
}

// ============================================================
// Section 2: HTTP Server
// ============================================================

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

// 用 Node.js 直接调 Chrome 打开 chrome-extension:// 等内部 URL
const { execFile } = require('child_process');

function openInChrome(url) {
  if (process.platform === 'darwin') {
    execFile('open', ['-a', 'Google Chrome', url], (err) => {
      if (err) {
        execFile('open', ['-a', 'Microsoft Edge', url], () => {});
      }
    });
  } else if (process.platform === 'win32') {
    execFile('cmd', ['/c', 'start', 'chrome', url], (err) => {
      if (err) {
        execFile('cmd', ['/c', 'start', 'msedge', url], () => {});
      }
    });
  } else {
    execFile('google-chrome', [url], (err) => {
      if (err) {
        execFile('microsoft-edge', [url], () => {});
      }
    });
  }
}

function startServer() {
  const port = getSettings().port || 9527;

  server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      sendJSON(res, {});
      return;
    }

    const url = req.url.split('?')[0];

    try {
      if (url === '/api/health' && req.method === 'GET') {
        sendJSON(res, { status: 'ok', timestamp: Date.now() });
      }
      else if (url === '/api/pins' && req.method === 'GET') {
        sendJSON(res, getPins());
      }
      else if (url === '/api/pin' && req.method === 'POST') {
        const body = await parseBody(req);
        const pin = addPin(body);
        sendJSON(res, pin, 201);
      }
      else if (url === '/api/bookmarks' && req.method === 'GET') {
        sendJSON(res, getBookmarks());
      }
      else if (url === '/api/sync/bookmarks' && req.method === 'POST') {
        const body = await parseBody(req);
        saveBookmarks(body.bookmarks || []);
        sendJSON(res, { ok: true, count: (body.bookmarks || []).length });
      }
      else if (url === '/api/history' && req.method === 'GET') {
        sendJSON(res, getHistory());
      }
      else if (url === '/api/sync/history' && req.method === 'POST') {
        const body = await parseBody(req);
        saveHistory(body.history || []);
        sendJSON(res, { ok: true, count: (body.history || []).length });
      }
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

// ============================================================
// Section 3: Search + Services Export
// ============================================================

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
  // Pins
  getPins, addPin, removePin, updatePin, reorderPins,
  // Groups
  getGroups, addGroup, removeGroup, updateGroup,
  getGroupPins, addPinToGroup, removePinFromGroup, mergeGroups,
  // Grid
  getGridItems, reorderGrid, reorderGroupPins,
  // Cache
  getBookmarks, getHistory,
  // Search
  search,
  // Import / Export
  importBookmarkFile,
  exportBookmarkFile,
  // Misc
  getServerStatus: () => ({ running: !!server }),
  getSettings,
  openInChrome,
};

startServer();

// 注意：不要在 onPluginOut 中 stopServer()
// HTTP Server 需要持续运行，Chrome 扩展才能保持连接
// uTools 的 single: true 模式下 preload 进程会常驻内存
