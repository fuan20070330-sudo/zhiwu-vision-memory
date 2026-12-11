/* =========================================================
   智物精管·视忆 —— 老年版界面
   大字体、语音优先、只保留物品库与保质期入口。
   ========================================================= */
var ELDER_MODE_KEY = 'zhiwu_ui_mode';
var elderAutoOpenTimer = null;

function elderMode() {
  return document.documentElement.classList.contains('elder-mode');
}

function elderApplyChrome() {
  var memoryNav = document.querySelector('#mainnav [data-view="memory"] .nav-label');
  if (memoryNav) memoryNav.textContent = elderMode() ? '语音' : '视忆';
  var title = document.querySelector('.brand-text h1');
  var subtitle = document.querySelector('.brand-text p');
  if (title) title.textContent = elderMode() ? '智物精管·老年版' : '智物精管·视忆';
  if (subtitle) subtitle.textContent = elderMode() ? '点一下，直接说话' : '家庭物品、保质期与饮食记忆';
}

function uiModeCardHTML() {
  return '<div class="card ui-mode-card">' +
    '<h3>界面模式</h3>' +
    '<p class="ui-mode-copy">老年版使用更大的字体，进入后直接显示语音界面，只保留物品库和保质期。</p>' +
    '<div class="ui-mode-switch">' +
      '<button type="button" class="ui-mode-choice' + (!elderMode() ? ' active' : '') + '" onclick="elderSetMode(\'normal\')">普通版</button>' +
      '<button type="button" class="ui-mode-choice' + (elderMode() ? ' active' : '') + '" onclick="elderSetMode(\'elder\')">老年版</button>' +
    '</div>' +
    '<div class="ui-mode-current">当前：' + (elderMode() ? '老年版' : '普通版') + '</div>' +
  '</div>';
}

function elderSetMode(mode) {
  var next = mode === 'elder' ? 'elder' : 'normal';
  try { localStorage.setItem(ELDER_MODE_KEY, next); } catch (e) { /* ignore */ }
  document.documentElement.classList.toggle('elder-mode', next === 'elder');
  elderApplyChrome();
  if (next === 'elder') {
    if (typeof closeModal === 'function') closeModal();
    if (currentView() !== 'memory') history.replaceState(null, '', '#memory');
    render();
    if (elderAutoOpenTimer) clearTimeout(elderAutoOpenTimer);
    elderAutoOpenTimer = setTimeout(function () {
      if (elderMode() && typeof openVoiceChat === 'function') openVoiceChat();
    }, 220);
    if (typeof toast === 'function') toast('已切换到老年版');
  } else {
    if (typeof closeVoiceChat === 'function') closeVoiceChat();
    render();
    if (typeof toast === 'function') toast('已切换到普通版');
  }
}

function renderElderVoiceHome() {
  var total = activeItems().length;
  var urgent = typeof countUrgent === 'function' ? countUrgent() : 0;
  var html = '<div class="elder-voice-home">';
  html += '<section class="elder-voice-hero">';
  html += '<div class="elder-kicker">老年版 · 语音助手</div>';
  html += '<h2>您好，想找什么？</h2>';
  html += '<p>点一下下面的大按钮，然后直接说话。</p>';
  html += '<button type="button" class="elder-mic" onclick="openVoiceChat()" aria-label="点击说话">';
  html += '<span class="elder-mic-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"></path></svg></span>';
  html += '<span>点击说话</span>';
  html += '</button>';
  html += '<div class="elder-examples">可以说：“雨伞在哪里”“添加牛奶放在冰箱”“删除雨伞”</div>';
  html += '</section>';
  html += '<div class="elder-shortcuts">';
  html += '<button type="button" onclick="go(\'items\')"><b>物品库</b><span>查看家里所有物品</span></button>';
  html += '<button type="button" onclick="go(\'expiry\')"><b>保质期</b><span>查看快过期和已过期物品</span></button>';
  html += '</div>';
  html += '<div class="elder-home-summary">家里共有 <b>' + total + '</b> 件物品，<b class="' + (urgent ? 'warn' : '') + '">' + urgent + '</b> 件需要关注保质期。</div>';
  html += '</div>';
  $('#view').innerHTML = html;
}

function renderElderProfile() {
  var s = DB.settings || {};
  var html = uiModeCardHTML();
  html += accountCardHTML();
  if (typeof membershipCardHTML === 'function') html += membershipCardHTML();
  if (typeof familyCardHTML === 'function') html += familyCardHTML();
  html += '<div class="card elder-reminder-card"><h3>临期提醒</h3>';
  html += '<p class="ui-mode-copy">当物品快要到期时，可以打开系统通知或加入手机日历。</p>';
  html += '<label class="elder-check"><input type="checkbox" id="p_notify"' + (s.notify ? ' checked' : '') + ' onchange="updateNotify(this.checked)" /> 开启临期提醒</label>';
  html += '<div class="elder-settings-actions"><button class="btn btn-primary" onclick="enableExpiryNotifications()">打开系统通知</button><button class="btn btn-ghost" onclick="openCalendarReminderModal()">加入系统日历</button></div>';
  html += typeof reminderStatusHTML === 'function' ? reminderStatusHTML() : '';
  html += '</div>';
  html += '<div class="card"><h3>数据管理</h3><div class="elder-settings-actions"><button class="btn btn-ghost" onclick="exportData()">导出数据</button><button class="btn btn-danger" onclick="resetDemo()">重置演示数据</button></div></div>';
  $('#view').innerHTML = html;
}

function elderBoot() {
  elderApplyChrome();
  if (!elderMode()) {
    render();
    return;
  }
  var v = currentView();
  if (v === 'home' || v === 'diet') {
    history.replaceState(null, '', '#memory');
    v = 'memory';
  }
  render();
  if (elderAutoOpenTimer) clearTimeout(elderAutoOpenTimer);
  elderAutoOpenTimer = setTimeout(function () {
    if (elderMode() && typeof openVoiceChat === 'function') openVoiceChat();
  }, 260);
}

/* 老年版中阻止回到已隐藏的首页和饮食页 */
(function () {
  if (typeof go !== 'function') return;
  var baseGo = go;
  go = function (view) {
    if (elderMode() && (view === 'home' || view === 'diet')) view = 'memory';
    return baseGo(view);
  };
})();

elderBoot();
