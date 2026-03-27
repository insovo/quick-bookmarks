// api.js — Thin wrapper around window.services from preload

const api = {
  // Pins
  getPins() { return window.services.getPins(); },
  addPin(data) { return window.services.addPin(data); },
  removePin(id) { return window.services.removePin(id); },
  updatePin(id, updates) { return window.services.updatePin(id, updates); },
  reorderPins(orderedIds) { return window.services.reorderPins(orderedIds); },

  // Groups
  getGroups() { return window.services.getGroups(); },
  addGroup(name) { return window.services.addGroup(name); },
  removeGroup(id) { return window.services.removeGroup(id); },
  updateGroup(id, updates) { return window.services.updateGroup(id, updates); },
  getGroupPins(groupId) { return window.services.getGroupPins(groupId); },
  addPinToGroup(pinId, groupId) { return window.services.addPinToGroup(pinId, groupId); },
  removePinFromGroup(pinId) { return window.services.removePinFromGroup(pinId); },
  mergeGroups(sourceGroupId, targetGroupId) { return window.services.mergeGroups(sourceGroupId, targetGroupId); },

  // Grid
  getGridItems() { return window.services.getGridItems(); },
  reorderGrid(orderedIds) { return window.services.reorderGrid(orderedIds); },
  reorderGroupPins(groupId, ids) { return window.services.reorderGroupPins(groupId, ids); },

  // Cache
  getBookmarks() { return window.services.getBookmarks(); },
  getHistory() { return window.services.getHistory(); },

  // Search
  search(keyword) { return window.services.search(keyword); },

  // Import / Export
  importBookmarkFile(path) { return window.services.importBookmarkFile(path); },
  exportBookmarkFile(path) { return window.services.exportBookmarkFile(path); },

  // Misc
  getServerStatus() { return window.services.getServerStatus(); },

  // 打开 URL：普通 URL 用 shellOpenExternal，chrome 内部 URL 用 Node.js 直接调 Chrome
  openUrl(url) {
    if (typeof utools === 'undefined') {
      window.open(url, '_blank');
      return;
    }
    if (/^chrome(-extension)?:\/\//.test(url)) {
      window.services.openInChrome(url);
    } else {
      utools.shellOpenExternal(url);
    }
    utools.hideMainWindow();
  },
};
