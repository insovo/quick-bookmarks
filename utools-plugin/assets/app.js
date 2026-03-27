(function () {
  'use strict';

  var DEBOUNCE_MS = 150;
  var COLORS = [
    '#6366f1', '#ec4899', '#f59e0b', '#10b981',
    '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6',
  ];
  var DRAG_THRESHOLD = 6;
  var MERGE_DELAY_PIN = 300;
  var MERGE_DELAY_GROUP = 200;

  var currentKeyword = '';
  var contextMenuTarget = null;
  var gridExpanded = false;

  // ── Drag state ───────────────────────────────────────────

  var drag = {
    pending: false,
    active: false,
    sourceEl: null,
    sourceId: null,
    sourceIdx: -1,
    ghost: null,
    startX: 0, startY: 0,
    offsetX: 0, offsetY: 0,
    cards: [],
    rects: [],
    cols: 0, colW: 0, rowH: 0,
    gridRect: null,
    targetIdx: -1,
    mergeTimer: null,
    mergeTargetId: null,
    mergeReady: false,
    mergeLeaveTimer: null,
  };

  // ── Utilities ────────────────────────────────────────────

  function debounce(fn, ms) {
    var timer;
    return function () {
      var args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(null, args); }, ms);
    };
  }

  function timeAgo(ts) {
    var diff = Date.now() - ts;
    var mins = Math.floor(diff / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return mins + 'm';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h';
    var days = Math.floor(hours / 24);
    if (days < 30) return days + 'd';
    return Math.floor(days / 30) + 'mo';
  }

  function getColorForUrl(url) {
    var hash = 0;
    for (var i = 0; i < url.length; i++) {
      hash = ((hash << 5) - hash + url.charCodeAt(i)) | 0;
    }
    return COLORS[Math.abs(hash) % COLORS.length];
  }

  function getInitial(title) { return (title || '?').charAt(0).toUpperCase(); }

  function escapeHtml(str) {
    var el = document.createElement('div');
    el.textContent = str;
    return el.innerHTML;
  }

  function getDomain(url) {
    try { return new URL(url).hostname; }
    catch (e) { return url; }
  }

  // ── Render helpers ───────────────────────────────────────

  function renderFavicon(item, size) {
    size = size || 20;
    var icon = item.customIcon || item.favicon;
    if (icon) {
      return '<img class="' + (size > 20 ? 'pin-icon' : 'list-item-icon') + '" src="' + escapeHtml(icon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">' +
        '<div class="pin-icon-placeholder" style="display:none;width:' + size + 'px;height:' + size + 'px;background:' + getColorForUrl(item.url) + '">' + getInitial(item.customTitle || item.title) + '</div>';
    }
    return '<div class="pin-icon-placeholder" style="width:' + size + 'px;height:' + size + 'px;background:' + getColorForUrl(item.url) + '">' + getInitial(item.customTitle || item.title) + '</div>';
  }

  function renderMiniIcon(pin) {
    var icon = pin.customIcon || pin.favicon;
    if (icon) {
      return '<img class="group-icon-mini" src="' + escapeHtml(icon) + '" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">' +
        '<div class="group-icon-empty" style="display:none;background:' + getColorForUrl(pin.url) + '">' + getInitial(pin.customTitle || pin.title) + '</div>';
    }
    return '<div class="group-icon-empty" style="background:' + getColorForUrl(pin.url) + '">' + getInitial(pin.customTitle || pin.title) + '</div>';
  }

  function renderPinCard(pin, htmlDraggable) {
    var title = escapeHtml(pin.customTitle || pin.title || getDomain(pin.url));
    var attr = htmlDraggable ? ' draggable="true"' : '';
    return '<div class="pin-card"' + attr + ' data-pin-id="' + pin.id + '" data-url="' + escapeHtml(pin.url) + '" title="' + escapeHtml(pin.url) + '">' +
      renderFavicon(pin, 28) +
      '<span class="pin-title">' + title + '</span></div>';
  }

  function renderGroupCard(group) {
    var pins = api.getGroupPins(group.id);
    var previewHtml = '';
    for (var i = 0; i < 4; i++) {
      previewHtml += pins[i] ? renderMiniIcon(pins[i]) : '<div class="group-icon-empty"></div>';
    }
    return '<div class="pin-card group-card" data-group-id="' + group.id + '" title="' + escapeHtml(group.name) + ' (' + pins.length + ')">' +
      '<div class="group-icon-grid">' + previewHtml + '</div>' +
      '<span class="pin-title">' + escapeHtml(group.name) + '</span></div>';
  }

  function renderAddCard() {
    return '<div class="pin-card pin-card-add" id="add-pin-btn" title="添加链接">' +
      '<div class="pin-icon-placeholder" style="width:28px;height:28px;background:transparent;color:var(--text-muted);font-size:20px">+</div>' +
      '<span class="pin-title">添加</span></div>';
  }

  function renderListItem(item, showTime) {
    var title = escapeHtml(item.customTitle || item.title || '无标题');
    var url = escapeHtml(getDomain(item.url));
    var time = showTime && item.lastVisitTime ? timeAgo(item.lastVisitTime) : '';
    return '<div class="list-item" data-url="' + escapeHtml(item.url) + '" title="' + escapeHtml(item.url) + '">' +
      renderFavicon(item, 20) +
      '<div class="list-item-content">' +
        '<div class="list-item-title">' + title + '</div>' +
        '<div class="list-item-url">' + url + '</div>' +
      '</div>' +
      (time ? '<span class="list-item-time">' + time + '</span>' : '') +
      '</div>';
  }

  function renderSection(label, count, content) {
    if (!content) return '';
    return '<div class="section-header">' + label + ' <span class="section-count">(' + count + ')</span></div>' + content;
  }

  // ── Main panel ───────────────────────────────────────────

  function renderPanel() {
    var gridItems = api.getGridItems();
    var history = api.getHistory().slice(0, 10);
    var html = '';

    var cards = gridItems.map(function (item) {
      if (item.type === 'group') return renderGroupCard(item.data);
      return renderPinCard(item.data, false);
    }).join('') + renderAddCard();

    html += renderSection('&#x1F4CC; Quick Bookmarks', gridItems.length,
      '<div class="pin-grid-container">' +
        '<div class="pin-grid-wrapper' + (gridExpanded ? '' : ' collapsed') + '" id="pin-grid-wrapper">' +
          '<div class="pin-grid" id="main-grid">' + cards + '</div>' +
          '<div class="pin-grid-fade"></div>' +
        '</div>' +
      '</div>');

    if (history.length > 0) {
      html += renderSection('&#x1F552; 最近访问', history.length,
        history.map(function (item) { return renderListItem(item, true); }).join(''));
    } else {
      html += '<div class="empty-state">暂无历史记录，请确保浏览器扩展已连接</div>';
    }

    document.getElementById('app').innerHTML = html;
    bindEvents();
    setupMainGridDrag();
    setupExpandBtn();
    adjustHeight();
  }

  function setupExpandBtn() {
    var wrapper = document.getElementById('pin-grid-wrapper');
    var grid = document.getElementById('main-grid');
    if (!wrapper || !grid) return;

    // 仅当内容超出 2 行时显示展开按钮
    var needsExpand = grid.scrollHeight > 170;
    if (!needsExpand && !gridExpanded) return;

    var bar = document.createElement('div');
    bar.className = 'expand-bar';
    var btn = document.createElement('button');
    btn.className = 'expand-btn';
    btn.id = 'expand-btn';
    btn.innerHTML = gridExpanded ? '收起 &#9650;' : '展开全部 &#9660;';
    bar.appendChild(btn);
    wrapper.parentNode.appendChild(bar);

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      gridExpanded = !gridExpanded;
      renderPanel();
      if (!gridExpanded) {
        // 收起时滚动到面板顶部，确保看到「展开全部」按钮
        var container = document.querySelector('.pin-grid-container');
        if (container) {
          container.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  }

  function renderSearchResults(keyword) {
    var results = api.search(keyword);
    var html = '';
    var total = results.pins.length + results.bookmarks.length + results.history.length;

    if (total === 0) {
      html += '<div class="empty-state">没有找到 "' + escapeHtml(keyword) + '" 相关结果</div>';
    } else {
      if (results.pins.length > 0) {
        html += renderSection('&#x1F4CC; 置顶', results.pins.length,
          '<div class="pin-grid">' + results.pins.map(function (p) { return renderPinCard(p, false); }).join('') + '</div>');
      }
      if (results.bookmarks.length > 0) {
        html += renderSection('&#x1F516; 书签', results.bookmarks.length,
          results.bookmarks.slice(0, 20).map(function (item) { return renderListItem(item, false); }).join(''));
      }
      if (results.history.length > 0) {
        html += renderSection('&#x1F552; 历史', results.history.length,
          results.history.slice(0, 20).map(function (item) { return renderListItem(item, true); }).join(''));
      }
    }

    document.getElementById('app').innerHTML = html;
    bindEvents();
    adjustHeight();
  }

  var debouncedSearch = debounce(function (keyword) {
    currentKeyword = keyword;
    if (keyword) renderSearchResults(keyword);
    else renderPanel();
  }, DEBOUNCE_MS);

  // ── Event binding ────────────────────────────────────────

  function bindEvents() {
    // Pin clicks (skip if in main grid – handled separately for drag)
    document.querySelectorAll('.pin-card[data-url]').forEach(function (card) {
      if (card.closest('#main-grid')) return; // main grid uses pointer events
      card.addEventListener('click', function () { api.openUrl(card.dataset.url); });
    });

    // Group card clicks (skip main grid)
    document.querySelectorAll('.group-card[data-group-id]').forEach(function (card) {
      if (card.closest('#main-grid')) return;
      card.addEventListener('click', function () { showGroupExpand(card.dataset.groupId); });
    });

    // List item clicks
    document.querySelectorAll('.list-item[data-url]').forEach(function (item) {
      item.addEventListener('click', function () { api.openUrl(item.dataset.url); });
    });

    // Add button
    var addBtn = document.getElementById('add-pin-btn');
    if (addBtn) {
      addBtn.addEventListener('click', function (e) { e.stopPropagation(); showAddModal(); });
    }
  }

  // ── iPhone-style Drag & Drop (main grid) ─────────────────

  function setupMainGridDrag() {
    var grid = document.getElementById('main-grid');
    if (!grid) return;

    grid.addEventListener('pointerdown', onGridPointerDown);

    // 右键菜单
    grid.addEventListener('contextmenu', function (e) {
      var card = e.target.closest('.pin-card[data-pin-id], .group-card[data-group-id]');
      if (!card || card.classList.contains('pin-card-add')) return;
      e.preventDefault();
      if (card.dataset.pinId) {
        contextMenuTarget = card.dataset.pinId;
        showPinContextMenu(e.clientX, e.clientY);
      } else if (card.dataset.groupId) {
        contextMenuTarget = card.dataset.groupId;
        showGroupContextMenu(e.clientX, e.clientY);
      }
    });

    // 点击事件（由 pointerup 处理，不在这里绑定）
  }

  function onGridPointerDown(e) {
    if (e.button !== 0) return; // 只响应左键
    var card = e.target.closest('.pin-card[data-pin-id], .group-card[data-group-id]');
    if (!card || card.classList.contains('pin-card-add')) return;

    e.preventDefault();
    drag.pending = true;
    drag.active = false;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.sourceEl = card;
    drag.sourceId = card.dataset.pinId || card.dataset.groupId;

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  function onPointerMove(e) {
    var dx = e.clientX - drag.startX;
    var dy = e.clientY - drag.startY;

    if (drag.pending && !drag.active) {
      if (Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;
      activateDrag(e);
    }

    if (!drag.active) return;

    // 移动 ghost
    drag.ghost.style.left = (e.clientX - drag.offsetX) + 'px';
    drag.ghost.style.top = (e.clientY - drag.offsetY) + 'px';

    // 计算目标位置
    var targetIdx = calcTargetIdx(e.clientX, e.clientY);
    var overlap = checkOverlap(e.clientX, e.clientY);

    if (overlap) {
      // 光标在某张卡片中心区域 → 准备合并/加入分组
      if (drag.mergeLeaveTimer) { clearTimeout(drag.mergeLeaveTimer); drag.mergeLeaveTimer = null; }
      handleMergeHover(overlap);
      // 卡片不位移
      clearShifts();
      drag.targetIdx = drag.sourceIdx;
    } else if (drag.mergeTargetId && !drag.mergeReady) {
      // 刚离开 merge 区域，给 150ms 宽限期再取消（防抖动）
      if (!drag.mergeLeaveTimer) {
        drag.mergeLeaveTimer = setTimeout(function () {
          drag.mergeLeaveTimer = null;
          cancelMerge();
        }, 150);
      }
      // 宽限期内不做位移
    } else {
      // 普通位移模式（或 mergeReady 后离开直接保持 ready 状态）
      if (!drag.mergeReady) cancelMerge();
      if (targetIdx !== drag.targetIdx) {
        drag.targetIdx = targetIdx;
        applyShifts();
      }
    }
  }

  function onPointerUp(e) {
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);

    if (!drag.active) {
      // 没有拖动，当作点击
      drag.pending = false;
      if (drag.sourceEl) {
        var id = drag.sourceEl.dataset.pinId || drag.sourceEl.dataset.groupId;
        if (drag.sourceEl.dataset.groupId) {
          showGroupExpand(drag.sourceEl.dataset.groupId);
        } else if (drag.sourceEl.dataset.url) {
          api.openUrl(drag.sourceEl.dataset.url);
        }
      }
      return;
    }

    if (drag.mergeReady && drag.mergeTargetId) {
      // 合并操作
      var targetIsGroup = drag.mergeTargetId.startsWith('grp_');
      var sourceIsPin = drag.sourceId.startsWith('pin_');
      var mergeTargetId = drag.mergeTargetId;
      var mergeSourceId = drag.sourceId;

      if (sourceIsPin && targetIsGroup) {
        // pin → 已有分组
        api.addPinToGroup(mergeSourceId, mergeTargetId);
      } else if (sourceIsPin && !targetIsGroup) {
        // pin + pin → 新建分组，继承目标卡片在 grid 中的位置
        var gridItems = api.getGridItems();
        var targetItem = gridItems.find(function (i) { return i.id === mergeTargetId; });
        var targetOrder = targetItem ? targetItem.order : 0;
        var group = api.addGroup('新分组');
        api.addPinToGroup(mergeTargetId, group.id);
        api.addPinToGroup(mergeSourceId, group.id);
        api.updateGroup(group.id, { order: targetOrder });
        var newGridItems = api.getGridItems();
        var newIds = newGridItems.map(function (i) { return i.id; });
        api.reorderGrid(newIds);
        cleanupDrag();
        renderPanel();
        showRenameGroupModal(group.id);
        return;
      } else if (!sourceIsPin && targetIsGroup) {
        // group + group → 合并，源分组的 pin 全部移入目标分组
        api.mergeGroups(mergeSourceId, mergeTargetId);
      } else if (!sourceIsPin && !targetIsGroup) {
        // group 拖到 pin → 不支持（已在 handleMergeHover 拦截）
      }
    } else if (drag.targetIdx !== drag.sourceIdx) {
      // 重排操作
      var items = api.getGridItems();
      var ids = items.map(function (i) { return i.id; });
      var moved = ids.splice(drag.sourceIdx, 1)[0];
      var insertAt = drag.targetIdx > drag.sourceIdx ? drag.targetIdx - 1 : drag.targetIdx;
      if (insertAt < 0) insertAt = 0;
      ids.splice(insertAt, 0, moved);
      api.reorderGrid(ids);
    }

    cleanupDrag();
    renderPanel();
  }

  function activateDrag(e) {
    drag.active = true;
    drag.pending = false;

    var grid = document.getElementById('main-grid');
    drag.gridRect = grid.getBoundingClientRect();

    // 收集所有可拖拽卡片（不含 add 按钮）
    drag.cards = [];
    drag.rects = [];
    var children = grid.children;
    for (var i = 0; i < children.length; i++) {
      var ch = children[i];
      if (ch.classList.contains('pin-card-add')) continue;
      drag.cards.push(ch);
      drag.rects.push(ch.getBoundingClientRect());
      if (ch === drag.sourceEl) drag.sourceIdx = drag.cards.length - 1;
    }

    // 计算网格参数
    calcGridParams();

    // 创建 ghost
    var rect = drag.sourceEl.getBoundingClientRect();
    drag.offsetX = e.clientX - rect.left;
    drag.offsetY = e.clientY - rect.top;

    drag.ghost = drag.sourceEl.cloneNode(true);
    drag.ghost.className = 'pin-card drag-ghost';
    drag.ghost.style.width = rect.width + 'px';
    drag.ghost.style.height = rect.height + 'px';
    drag.ghost.style.left = rect.left + 'px';
    drag.ghost.style.top = rect.top + 'px';
    document.body.appendChild(drag.ghost);

    // 隐藏原卡片
    drag.sourceEl.classList.add('drag-source');
    drag.targetIdx = drag.sourceIdx;

    // 展开面板以便拖到下方
    var wrapper = document.getElementById('pin-grid-wrapper');
    if (wrapper) wrapper.classList.remove('collapsed');
  }

  function calcGridParams() {
    if (drag.rects.length < 2) {
      drag.cols = 1;
      drag.colW = drag.rects[0] ? drag.rects[0].width + 8 : 80;
      drag.rowH = drag.rects[0] ? drag.rects[0].height + 8 : 80;
      return;
    }
    var firstTop = drag.rects[0].top;
    drag.cols = 1;
    for (var i = 1; i < drag.rects.length; i++) {
      if (Math.abs(drag.rects[i].top - firstTop) < 5) drag.cols++;
      else break;
    }
    drag.colW = drag.rects[1].left - drag.rects[0].left;
    drag.rowH = drag.cols < drag.rects.length
      ? drag.rects[drag.cols].top - drag.rects[0].top
      : drag.rects[0].height + 8;
  }

  function calcTargetIdx(x, y) {
    var relX = x - drag.gridRect.left;
    var relY = y - drag.gridRect.top;
    var col = Math.max(0, Math.min(Math.floor(relX / drag.colW), drag.cols - 1));
    var row = Math.max(0, Math.floor(relY / drag.rowH));
    var idx = row * drag.cols + col;
    return Math.max(0, Math.min(idx, drag.cards.length - 1));
  }

  function checkOverlap(x, y) {
    for (var i = 0; i < drag.rects.length; i++) {
      if (i === drag.sourceIdx) continue;
      // 用当前实际位置（含 CSS transform 位移后的位置）
      var r = drag.cards[i].getBoundingClientRect();
      var mx = r.width * 0.08;
      var my = r.height * 0.08;
      if (x > r.left + mx && x < r.right - mx && y > r.top + my && y < r.bottom - my) {
        return { idx: i, id: drag.cards[i].dataset.pinId || drag.cards[i].dataset.groupId };
      }
    }
    return null;
  }

  function handleMergeHover(overlap) {
    // group 拖到非 group 上 → 不支持
    if (drag.sourceId.startsWith('grp_') && !overlap.id.startsWith('grp_')) {
      cancelMerge();
      return;
    }
    // pin 拖到 pin/group，或 group 拖到 group → 可以合并
    if (drag.mergeTargetId === overlap.id) {
      // 已在计时中
      return;
    }
    cancelMerge();
    drag.mergeTargetId = overlap.id;
    var delay = overlap.id.startsWith('grp_') ? MERGE_DELAY_GROUP : MERGE_DELAY_PIN;

    // 立即添加 hover 效果
    drag.cards[overlap.idx].classList.add('merge-hover');

    drag.mergeTimer = setTimeout(function () {
      drag.mergeReady = true;
      drag.cards[overlap.idx].classList.add('merge-ready');
      drag.cards[overlap.idx].classList.remove('merge-hover');
    }, delay);
  }

  function cancelMerge() {
    if (drag.mergeTimer) {
      clearTimeout(drag.mergeTimer);
      drag.mergeTimer = null;
    }
    if (drag.mergeLeaveTimer) {
      clearTimeout(drag.mergeLeaveTimer);
      drag.mergeLeaveTimer = null;
    }
    drag.mergeTargetId = null;
    drag.mergeReady = false;
    drag.cards.forEach(function (c) {
      c.classList.remove('merge-ready', 'merge-hover');
    });
  }

  function applyShifts() {
    var s = drag.sourceIdx;
    var t = drag.targetIdx;
    var rects = drag.rects;

    drag.cards.forEach(function (card, i) {
      if (i === s) return; // source is hidden
      card.classList.add('shifting');

      var tx = 0, ty = 0;
      if (s < t && i > s && i <= t) {
        // 源在左/上，目标在右/下 → 中间的卡片往前移一格
        tx = rects[i - 1].left - rects[i].left;
        ty = rects[i - 1].top - rects[i].top;
      } else if (s > t && i >= t && i < s) {
        // 源在右/下，目标在左/上 → 中间的卡片往后移一格
        tx = rects[i + 1].left - rects[i].left;
        ty = rects[i + 1].top - rects[i].top;
      } else {
        tx = 0;
        ty = 0;
      }
      card.style.transform = tx || ty ? 'translate(' + tx + 'px,' + ty + 'px)' : '';
    });
  }

  function clearShifts() {
    drag.cards.forEach(function (card) {
      card.style.transform = '';
    });
  }

  function cleanupDrag() {
    cancelMerge();
    if (drag.ghost) {
      drag.ghost.remove();
      drag.ghost = null;
    }
    if (drag.sourceEl) {
      drag.sourceEl.classList.remove('drag-source');
    }
    drag.cards.forEach(function (card) {
      card.classList.remove('shifting');
      card.style.transform = '';
    });
    drag.active = false;
    drag.pending = false;
    drag.sourceEl = null;
    drag.sourceId = null;
    drag.sourceIdx = -1;
    drag.targetIdx = -1;
    drag.cards = [];
    drag.rects = [];
  }

  // ── Group expand view ────────────────────────────────────

  function showGroupExpand(groupId) {
    var groups = api.getGroups();
    var group = groups.find(function (g) { return g.id === groupId; });
    if (!group) return;
    var pins = api.getGroupPins(groupId);

    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay show';
    overlay.id = 'group-expand-overlay';

    var pinCards = pins.length > 0
      ? pins.map(function (pin) { return renderPinCard(pin, true); }).join('')
      : '<div class="empty-state" style="padding:16px">分组为空</div>';

    overlay.innerHTML =
      '<div class="group-expand">' +
        '<div class="group-expand-header">' +
          '<span class="group-expand-name" id="group-expand-name" title="点击重命名" style="cursor:pointer">' + escapeHtml(group.name) + '</span>' +
          '<span class="group-expand-count">' + pins.length + ' 个链接</span>' +
        '</div>' +
        '<div class="pin-grid" id="group-grid">' + pinCards + '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    // 点击分组名可以直接 inline 重命名
    var nameEl = document.getElementById('group-expand-name');
    nameEl.addEventListener('click', function () {
      var input = document.createElement('input');
      input.className = 'modal-input';
      input.value = group.name;
      input.style.cssText = 'font-size:15px;font-weight:600;width:auto;min-width:80px;max-width:200px;padding:2px 6px;';
      nameEl.replaceWith(input);
      input.focus();
      input.select();
      var save = function () {
        var newName = input.value.trim();
        if (newName && newName !== group.name) {
          api.updateGroup(groupId, { name: newName });
          group.name = newName;
        }
        var span = document.createElement('span');
        span.className = 'group-expand-name';
        span.id = 'group-expand-name';
        span.title = '点击重命名';
        span.style.cursor = 'pointer';
        span.textContent = group.name;
        input.replaceWith(span);
        span.addEventListener('click', arguments.callee); // won't work, rebind below
        // 重新打开以刷新
        overlay.remove();
        showGroupExpand(groupId);
        renderPanel();
      };
      input.addEventListener('blur', save);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { input.value = group.name; input.blur(); }
      });
    });

    overlay.querySelectorAll('.pin-card[data-url]').forEach(function (card) {
      card.addEventListener('click', function () { api.openUrl(card.dataset.url); });
    });

    overlay.querySelectorAll('.pin-card[data-pin-id]').forEach(function (card) {
      card.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        contextMenuTarget = card.dataset.pinId;
        showPinInGroupContextMenu(e.clientX, e.clientY, groupId);
      });
    });

    bindGroupDragEvents(groupId);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) { overlay.remove(); renderPanel(); }
    });
  }

  function bindGroupDragEvents(groupId) {
    var grid = document.getElementById('group-grid');
    var overlay = document.getElementById('group-expand-overlay');
    if (!grid || !overlay) return;
    var cards = grid.querySelectorAll('[draggable="true"]');
    var draggingPinId = null;

    cards.forEach(function (card) {
      card.addEventListener('dragstart', function (e) {
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', card.dataset.pinId);
        draggingPinId = card.dataset.pinId;
      });
      card.addEventListener('dragend', function () {
        card.classList.remove('dragging');
        grid.querySelectorAll('.drag-over').forEach(function (el) { el.classList.remove('drag-over'); });
        draggingPinId = null;
      });
      card.addEventListener('dragover', function (e) {
        e.preventDefault();
        if (!card.classList.contains('dragging')) card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', function () { card.classList.remove('drag-over'); });
      card.addEventListener('drop', function (e) {
        e.preventDefault();
        card.classList.remove('drag-over');
        var sourceId = e.dataTransfer.getData('text/plain');
        var targetId = card.dataset.pinId;
        if (!sourceId || sourceId === targetId) return;
        var pins = api.getGroupPins(groupId);
        var ids = pins.map(function (p) { return p.id; });
        var from = ids.indexOf(sourceId);
        var to = ids.indexOf(targetId);
        if (from === -1 || to === -1) return;
        ids.splice(from, 1);
        ids.splice(to, 0, sourceId);
        api.reorderGroupPins(groupId, ids);
        overlay.remove();
        showGroupExpand(groupId);
      });
    });

    // 拖到弹窗外部（遮罩层）= 移出分组
    overlay.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    overlay.addEventListener('drop', function (e) {
      e.preventDefault();
      var sourceId = e.dataTransfer.getData('text/plain');
      if (!sourceId) return;
      // 确保是拖到遮罩上，不是拖到 group-expand 内部
      var expandBox = overlay.querySelector('.group-expand');
      if (expandBox && expandBox.contains(e.target)) return;
      // 移出分组
      api.removePinFromGroup(sourceId);
      overlay.remove();
      renderPanel();
    });
  }

  // ── Context menus ────────────────────────────────────────

  function hideContextMenu() {
    var menu = document.getElementById('ctx-menu');
    if (menu) menu.remove();
  }

  function positionContextMenu(menu, x, y) {
    // 先放到 DOM 中以获取实际尺寸，但不可见
    menu.style.left = '-9999px';
    menu.style.top = '-9999px';
    document.body.appendChild(menu);
    var rect = menu.getBoundingClientRect();
    var mw = rect.width;
    var mh = rect.height;
    var finalX = x + mw > window.innerWidth ? window.innerWidth - mw - 4 : x;
    var finalY = y + mh > window.innerHeight ? window.innerHeight - mh - 4 : y;
    if (finalX < 0) finalX = 4;
    if (finalY < 0) finalY = 4;
    menu.style.left = finalX + 'px';
    menu.style.top = finalY + 'px';
  }

  function showPinContextMenu(x, y) {
    hideContextMenu();
    var menu = document.createElement('div');
    menu.className = 'context-menu show';
    menu.id = 'ctx-menu';

    var groups = api.getGroups();
    var groupItems = '';
    if (groups.length > 0) {
      groupItems = '<div class="context-menu-divider"></div><div class="context-menu-sub-label">移入分组</div>';
      groups.forEach(function (g) {
        groupItems += '<div class="context-menu-item" data-action="move-to-group" data-group-id="' + g.id + '">' + escapeHtml(g.name) + '</div>';
      });
    }

    menu.innerHTML =
      '<div class="context-menu-item" data-action="edit">&#9998; 编辑</div>' +
      '<div class="context-menu-item" data-action="new-group">&#128193; 新建分组并移入</div>' +
      groupItems +
      '<div class="context-menu-divider"></div>' +
      '<div class="context-menu-item danger" data-action="delete">&#128465; 删除</div>';
    positionContextMenu(menu, x, y);

    menu.addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target || !contextMenuTarget) return;
      var action = target.dataset.action;
      if (action === 'delete') { api.removePin(contextMenuTarget); renderPanel(); }
      else if (action === 'edit') { showEditModal(contextMenuTarget); }
      else if (action === 'move-to-group') { api.addPinToGroup(contextMenuTarget, target.dataset.groupId); renderPanel(); }
      else if (action === 'new-group') { showNewGroupModal(contextMenuTarget); }
      hideContextMenu();
    });
    setTimeout(function () { document.addEventListener('click', hideContextMenu, { once: true }); }, 0);
  }

  function showGroupContextMenu(x, y) {
    hideContextMenu();
    var menu = document.createElement('div');
    menu.className = 'context-menu show';
    menu.id = 'ctx-menu';
    menu.innerHTML =
      '<div class="context-menu-item" data-action="rename">&#9998; 重命名</div>' +
      '<div class="context-menu-item" data-action="ungroup-all">&#8617; 解散分组</div>' +
      '<div class="context-menu-divider"></div>' +
      '<div class="context-menu-item danger" data-action="delete">&#128465; 删除分组</div>';
    positionContextMenu(menu, x, y);

    menu.addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target || !contextMenuTarget) return;
      var action = target.dataset.action;
      if (action === 'delete') { api.removeGroup(contextMenuTarget); renderPanel(); }
      else if (action === 'rename') { showRenameGroupModal(contextMenuTarget); }
      else if (action === 'ungroup-all') {
        api.getGroupPins(contextMenuTarget).forEach(function (p) { api.removePinFromGroup(p.id); });
        api.removeGroup(contextMenuTarget);
        renderPanel();
      }
      hideContextMenu();
    });
    setTimeout(function () { document.addEventListener('click', hideContextMenu, { once: true }); }, 0);
  }

  function showPinInGroupContextMenu(x, y, groupId) {
    hideContextMenu();
    var menu = document.createElement('div');
    menu.className = 'context-menu show';
    menu.id = 'ctx-menu';

    // 构建「移入其他分组」子菜单
    var groups = api.getGroups();
    var otherGroups = groups.filter(function (g) { return g.id !== groupId; });
    var transferItems = '';
    if (otherGroups.length > 0) {
      transferItems = '<div class="context-menu-divider"></div><div class="context-menu-sub-label">移入其他分组</div>';
      otherGroups.forEach(function (g) {
        transferItems += '<div class="context-menu-item" data-action="transfer" data-group-id="' + g.id + '">' + escapeHtml(g.name) + '</div>';
      });
    }

    menu.innerHTML =
      '<div class="context-menu-item" data-action="edit">&#9998; 编辑</div>' +
      '<div class="context-menu-item" data-action="ungroup">&#8617; 移出分组</div>' +
      transferItems +
      '<div class="context-menu-divider"></div>' +
      '<div class="context-menu-item danger" data-action="delete">&#128465; 删除</div>';
    positionContextMenu(menu, x, y);

    menu.addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target || !contextMenuTarget) return;
      var action = target.dataset.action;
      if (action === 'delete') api.removePin(contextMenuTarget);
      else if (action === 'edit') {
        var ov = document.getElementById('group-expand-overlay');
        if (ov) ov.remove();
        showEditModal(contextMenuTarget, function () { showGroupExpand(groupId); renderPanel(); });
        hideContextMenu(); return;
      }
      else if (action === 'ungroup') api.removePinFromGroup(contextMenuTarget);
      else if (action === 'transfer') {
        api.addPinToGroup(contextMenuTarget, target.dataset.groupId);
      }
      hideContextMenu();
      var ov = document.getElementById('group-expand-overlay');
      if (ov) ov.remove();
      showGroupExpand(groupId);
      renderPanel();
    });
    setTimeout(function () { document.addEventListener('click', hideContextMenu, { once: true }); }, 0);
  }

  // ── Modals ───────────────────────────────────────────────

  function closeModal() {
    var ov = document.getElementById('modal-overlay');
    if (ov) ov.remove();
  }

  function showEditModal(pinId, onSave) {
    var pins = api.getPins();
    var pin = pins.find(function (p) { return p.id === pinId; });
    if (!pin) return;
    var ov = document.createElement('div');
    ov.className = 'modal-overlay show'; ov.id = 'modal-overlay';
    ov.innerHTML =
      '<div class="modal">' +
        '<div class="modal-title">编辑链接</div>' +
        '<div class="modal-field"><div class="modal-label">名称</div>' +
          '<input class="modal-input" id="modal-title" value="' + escapeHtml(pin.customTitle || pin.title || '') + '"></div>' +
        '<div class="modal-field"><div class="modal-label">图标 URL</div>' +
          '<input class="modal-input" id="modal-icon" value="' + escapeHtml(pin.customIcon || '') + '" placeholder="留空使用默认图标"></div>' +
        '<div class="modal-field"><div class="modal-label">网址</div>' +
          '<input class="modal-input" value="' + escapeHtml(pin.url) + '" readonly style="opacity:0.6"></div>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-secondary" id="modal-cancel">取消</button>' +
          '<button class="btn btn-primary" id="modal-save">保存</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
    document.getElementById('modal-save').addEventListener('click', function () {
      api.updatePin(pinId, {
        customTitle: document.getElementById('modal-title').value.trim() || null,
        customIcon: document.getElementById('modal-icon').value.trim() || null,
      });
      closeModal();
      if (onSave) onSave(); else renderPanel();
    });
  }

  function showAddModal() {
    var ov = document.createElement('div');
    ov.className = 'modal-overlay show'; ov.id = 'modal-overlay';
    ov.innerHTML =
      '<div class="modal">' +
        '<div class="modal-title">添加链接</div>' +
        '<div class="modal-field"><div class="modal-label">网址</div>' +
          '<input class="modal-input" id="modal-url" placeholder="https://"></div>' +
        '<div class="modal-field"><div class="modal-label">名称（可选）</div>' +
          '<input class="modal-input" id="modal-title" placeholder="留空使用域名"></div>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-import" id="modal-import">&#128228; 导入</button>' +
          '<button class="btn btn-import" id="modal-export">&#128229; 导出</button>' +
          '<div style="flex:1"></div>' +
          '<button class="btn btn-secondary" id="modal-cancel">取消</button>' +
          '<button class="btn btn-primary" id="modal-save">添加</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
    document.getElementById('modal-save').addEventListener('click', function () {
      var url = document.getElementById('modal-url').value.trim();
      var title = document.getElementById('modal-title').value.trim();
      if (!url) return;
      api.addPin({ url: url, title: title || getDomain(url), favicon: null });
      closeModal(); renderPanel();
    });
    document.getElementById('modal-import').addEventListener('click', function () { closeModal(); doImport(); });
    document.getElementById('modal-export').addEventListener('click', function () { closeModal(); doExport(); });
  }

  function showNewGroupModal(pinId) {
    var ov = document.createElement('div');
    ov.className = 'modal-overlay show'; ov.id = 'modal-overlay';
    ov.innerHTML =
      '<div class="modal">' +
        '<div class="modal-title">新建分组</div>' +
        '<div class="modal-field"><div class="modal-label">分组名称</div>' +
          '<input class="modal-input" id="modal-group-name" placeholder="输入分组名称"></div>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-secondary" id="modal-cancel">取消</button>' +
          '<button class="btn btn-primary" id="modal-save">创建</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
    document.getElementById('modal-save').addEventListener('click', function () {
      var name = document.getElementById('modal-group-name').value.trim();
      if (!name) return;
      var group = api.addGroup(name);
      if (pinId) api.addPinToGroup(pinId, group.id);
      closeModal(); renderPanel();
    });
  }

  function showRenameGroupModal(groupId) {
    var groups = api.getGroups();
    var group = groups.find(function (g) { return g.id === groupId; });
    if (!group) return;
    var ov = document.createElement('div');
    ov.className = 'modal-overlay show'; ov.id = 'modal-overlay';
    ov.innerHTML =
      '<div class="modal">' +
        '<div class="modal-title">重命名分组</div>' +
        '<div class="modal-field"><div class="modal-label">名称</div>' +
          '<input class="modal-input" id="modal-group-name" value="' + escapeHtml(group.name) + '"></div>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-secondary" id="modal-cancel">取消</button>' +
          '<button class="btn btn-primary" id="modal-save">保存</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
    document.getElementById('modal-save').addEventListener('click', function () {
      var name = document.getElementById('modal-group-name').value.trim();
      if (!name) return;
      api.updateGroup(groupId, { name: name });
      closeModal(); renderPanel();
    });
  }

  // ── Import ───────────────────────────────────────────────

  function doImport() {
    if (typeof utools === 'undefined') return;
    var files = utools.showOpenDialog({
      title: '选择书签 HTML 文件',
      filters: [{ name: 'HTML', extensions: ['html', 'htm'] }],
      properties: ['openFile'],
    });
    if (files && files.length > 0) showImportResult(api.importBookmarkFile(files[0]));
  }

  function doExport() {
    if (typeof utools === 'undefined') return;
    var file = utools.showSaveDialog({
      title: '导出置顶链接',
      defaultPath: 'quick-bookmarks.html',
      filters: [{ name: 'HTML', extensions: ['html'] }],
    });
    if (file) {
      api.exportBookmarkFile(file);
      showExportResult(file);
    }
  }

  function showExportResult(filePath) {
    var ov = document.createElement('div');
    ov.className = 'modal-overlay show'; ov.id = 'modal-overlay';
    ov.innerHTML =
      '<div class="modal">' +
        '<div class="modal-title">&#10004; 导出完成</div>' +
        '<div style="padding:8px 0;color:var(--text-secondary);font-size:13px;line-height:1.8">' +
          '已导出到：<br><b style="word-break:break-all">' + escapeHtml(filePath) + '</b>' +
        '</div>' +
        '<div class="modal-actions"><button class="btn btn-primary" id="modal-save">确定</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('modal-save').addEventListener('click', closeModal);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
  }

  function showImportResult(result) {
    var ov = document.createElement('div');
    ov.className = 'modal-overlay show'; ov.id = 'modal-overlay';
    ov.innerHTML =
      '<div class="modal">' +
        '<div class="modal-title">&#10004; 导入完成</div>' +
        '<div style="padding:8px 0;color:var(--text-secondary);font-size:13px;line-height:2">' +
          '共解析 <b>' + result.total + '</b> 个书签<br>' +
          '成功导入 <b>' + result.added + '</b> 个<br>' +
          '创建分组 <b>' + result.groups + '</b> 个' +
          (result.skipped > 0 ? '<br>跳过重复 <b>' + result.skipped + '</b> 个' : '') +
        '</div>' +
        '<div class="modal-actions"><button class="btn btn-primary" id="modal-save">确定</button></div></div>';
    document.body.appendChild(ov);
    var close = function () { closeModal(); renderPanel(); };
    document.getElementById('modal-save').addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
  }

  // ── Layout / Theme / Init ────────────────────────────────

  function adjustHeight() {
    if (typeof utools !== 'undefined') {
      var h = Math.min(500, Math.max(200, document.getElementById('app').scrollHeight + 20));
      utools.setExpendHeight(h);
    }
  }

  function applyTheme() {
    if (typeof utools !== 'undefined' && !utools.isDarkColors()) document.body.classList.add('light');
    else document.body.classList.remove('light');
  }

  function init() { applyTheme(); renderPanel(); }

  if (typeof utools !== 'undefined') {
    utools.onPluginEnter(function (data) {
      applyTheme();
      utools.setSubInput(function (obj) { debouncedSearch(obj.text.trim()); }, '搜索书签、历史、链接...', false);
      if (data.code === 'search-all' && data.payload) {
        currentKeyword = data.payload;
        utools.setSubInputValue(data.payload);
        renderSearchResults(data.payload);
      } else {
        currentKeyword = '';
        renderPanel();
      }
      utools.subInputFocus();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
