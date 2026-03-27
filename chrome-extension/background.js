// background.js — Service Worker for Quick Bookmarks Connector

const API_BASE = 'http://127.0.0.1:9527';
const HISTORY_SYNC_INTERVAL = 5 * 60 * 1000;
const HEALTH_CHECK_INTERVAL = 10 * 1000;     // 10秒检测一次（原30秒太慢）
const RECONNECT_INTERVAL = 3 * 1000;          // 断线后3秒快速重试

let isConnected = false;
let healthTimer = null;

async function post(path, data) {
  const res = await fetch(API_BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  });
  return res.json();
}

async function get(path) {
  const res = await fetch(API_BASE + path, {
    signal: AbortSignal.timeout(5000),
  });
  return res.json();
}

async function checkHealth() {
  try {
    await get('/api/health');
    if (!isConnected) {
      isConnected = true;
      chrome.action.setBadgeText({ text: '' });
      console.log('Connected to Quick Bookmarks');
      // 刚连上，立即同步数据
      syncAllBookmarks();
      syncRecentHistory();
      // 恢复正常检测间隔
      scheduleHealthCheck(HEALTH_CHECK_INTERVAL);
    }
  } catch {
    if (isConnected) {
      isConnected = false;
      chrome.action.setBadgeText({ text: '!' });
      chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
      console.log('Disconnected from Quick Bookmarks');
    }
    // 断线后用更短的间隔重试
    scheduleHealthCheck(RECONNECT_INTERVAL);
  }
}

function scheduleHealthCheck(interval) {
  if (healthTimer) clearInterval(healthTimer);
  healthTimer = setInterval(checkHealth, interval);
}

async function syncAllBookmarks() {
  if (!isConnected) return;
  try {
    const tree = await chrome.bookmarks.getTree();
    const bookmarks = flattenBookmarks(tree, '');
    await post('/api/sync/bookmarks', { bookmarks });
    console.log('Synced ' + bookmarks.length + ' bookmarks');
  } catch (err) {
    console.error('Bookmark sync failed:', err);
  }
}

function flattenBookmarks(nodes, folder) {
  const result = [];
  for (const node of nodes) {
    if (node.url) {
      let hostname;
      try { hostname = new URL(node.url).hostname; } catch { hostname = ''; }
      result.push({
        id: 'bm_' + node.id,
        url: node.url,
        title: node.title || '',
        favicon: 'https://www.google.com/s2/favicons?domain=' + hostname + '&sz=32',
        folder: folder,
        dateAdded: node.dateAdded || 0,
      });
    }
    if (node.children) {
      const subFolder = folder ? folder + '/' + node.title : node.title;
      result.push(...flattenBookmarks(node.children, subFolder));
    }
  }
  return result;
}

chrome.bookmarks.onCreated.addListener(function() { syncAllBookmarks(); });
chrome.bookmarks.onRemoved.addListener(function() { syncAllBookmarks(); });
chrome.bookmarks.onChanged.addListener(function() { syncAllBookmarks(); });

async function syncRecentHistory() {
  if (!isConnected) return;
  try {
    const items = await chrome.history.search({
      text: '',
      maxResults: 200,
      startTime: Date.now() - 7 * 24 * 60 * 60 * 1000,
    });
    const history = items.map(function(item) {
      let hostname;
      try { hostname = new URL(item.url).hostname; } catch { hostname = ''; }
      return {
        id: 'hi_' + item.id,
        url: item.url,
        title: item.title || '',
        favicon: 'https://www.google.com/s2/favicons?domain=' + hostname + '&sz=32',
        visitCount: item.visitCount || 0,
        lastVisitTime: item.lastVisitTime || 0,
      };
    });
    await post('/api/sync/history', { history });
    console.log('Synced ' + history.length + ' history items');
  } catch (err) {
    console.error('History sync failed:', err);
  }
}

chrome.runtime.onInstalled.addListener(function() {
  chrome.contextMenus.create({
    id: 'pin-to-quick-bookmarks',
    title: '添加到 Quick Bookmarks',
    contexts: ['page'],
  });
});

chrome.contextMenus.onClicked.addListener(async function(info, tab) {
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

chrome.runtime.onMessage.addListener(function(msg, sender, sendResponse) {
  if (msg.action === 'getStatus') {
    sendResponse({ connected: isConnected });
  } else if (msg.action === 'pinCurrentTab') {
    chrome.tabs.query({ active: true, currentWindow: true }, async function(tabs) {
      const tab = tabs[0];
      if (!tab || !isConnected) {
        sendResponse({ ok: false, error: 'Not connected' });
        return;
      }
      try {
        const result = await post('/api/pin', {
          url: tab.url,
          title: msg.title || tab.title || '',
          favicon: tab.favIconUrl || null,
        });
        sendResponse({ ok: true, pin: result });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
    });
    return true;
  }
});

// 启动心跳检测
checkHealth();
scheduleHealthCheck(HEALTH_CHECK_INTERVAL);

// 定期同步历史
setInterval(syncRecentHistory, HISTORY_SYNC_INTERVAL);
