document.addEventListener('DOMContentLoaded', function() {
  var connectedView = document.getElementById('connected-view');
  var disconnectedView = document.getElementById('disconnected-view');
  var statusBar = document.getElementById('status-bar');
  var btnPin = document.getElementById('btn-pin');
  var titleInput = document.getElementById('pin-title');
  var urlDisplay = document.getElementById('pin-url');
  var msg = document.getElementById('msg');

  chrome.runtime.sendMessage({ action: 'getStatus' }, function(res) {
    if (res && res.connected) {
      connectedView.style.display = 'block';
      statusBar.innerHTML = '<span class="status-badge connected"><span class="dot"></span> 已连接</span>';

      chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        var tab = tabs[0];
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

  btnPin.addEventListener('click', function() {
    btnPin.disabled = true;
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      var tab = tabs[0];
      var customTitle = titleInput.value.trim();

      chrome.runtime.sendMessage({
        action: 'pinCurrentTab',
        title: customTitle || tab.title,
      }, function(res) {
        if (res && res.ok) {
          msg.className = 'msg success';
          msg.textContent = '已添加到 Quick Bookmarks ✓';
          setTimeout(function() { window.close(); }, 1000);
        } else {
          msg.className = 'msg error';
          msg.textContent = '添加失败: ' + (res && res.error ? res.error : '未知错误');
          btnPin.disabled = false;
        }
      });
    });
  });
});
