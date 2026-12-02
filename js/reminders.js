/* =========================================================
   智物精管·视忆 —— 到期通知与系统日历提醒
   浏览器 PWA 系统通知 + 可导入系统日历的 ICS 文件
   ========================================================= */
var REMINDER_SENT_KEY = 'zhiwu_notify_sent_v1';
var reminderTimer = null;
var reminderServiceWorker = null;

function reminderNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}
function reminderPermission() {
  return reminderNotificationSupported() ? Notification.permission : 'unsupported';
}
function reminderStatusText() {
  var p = reminderPermission();
  if (p === 'granted') return '系统通知已开启';
  if (p === 'denied') return '通知权限已关闭，请到浏览器设置中重新开启';
  if (p === 'unsupported') return '当前浏览器不支持系统通知';
  return '系统通知尚未开启';
}
function reminderStatusHTML() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) return '<div class="reminder-status warn">🔒 系统通知与日历提醒为会员专享</div>';
  var p = reminderPermission();
  var cls = p === 'granted' ? 'ok' : (p === 'denied' ? 'warn' : '');
  var icon = p === 'granted' ? '🔔' : '🔕';
  return '<div class="reminder-status ' + cls + '">' + icon + ' ' + esc(reminderStatusText()) + '</div>';
}
function registerReminderServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register('sw.js').then(function (reg) {
    reminderServiceWorker = reg;
    return reg;
  }).catch(function () {
    reminderServiceWorker = null;
    return null;
  });
}
function reminderDateKey(d) {
  var x = d || new Date();
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}

function expiryReminderItems() {
  var thresholds = (DB.settings && DB.settings.remindDays) || [30, 7, 3];
  return expiringItems().filter(function (item) {
    var d = daysUntil(item.expireDate);
    if (d === null) return false;
    return d < 0 || d <= 7 || thresholds.indexOf(d) >= 0;
  }).sort(function (a, b) {
    return (daysUntil(a.expireDate) || 0) - (daysUntil(b.expireDate) || 0);
  });
}

function expiryDigest(items) {
  var expired = items.filter(function (i) { return daysUntil(i.expireDate) < 0; }).length;
  var due = items.length - expired;
  var title = expired > 0
    ? expired + ' 件已过期，' + due + ' 件临期'
    : items.length + ' 件物品即将到期';
  var names = items.slice(0, 4).map(function (i) {
    return i.name + '（' + fmt(daysUntil(i.expireDate)) + '）';
  });
  var body = names.join('、');
  if (items.length > names.length) body += ' 等 ' + items.length + ' 件';
  if (typeof buildProactiveAdvice === 'function') {
    var tips = buildProactiveAdvice(3).map(function (advice) { return advice.title; }).slice(0, 2);
    if (tips.length) body = tips.join('；');
  }
  return { title: title, body: body || '打开智物精管·视忆查看详情' };
}

function showReminderNotification(title, body, tag) {
  var options = {
    body: body,
    icon: 'icon.svg',
    badge: 'icon.svg',
    tag: tag || 'zhiwu-expiry',
    renotify: false,
    data: { url: './index.html#expiry' }
  };
  if (reminderServiceWorker && reminderServiceWorker.showNotification) {
    return reminderServiceWorker.showNotification(title, options);
  }
  try {
    var n = new Notification(title, options);
    n.onclick = function () { window.focus(); location.hash = 'expiry'; n.close(); };
    return Promise.resolve(n);
  } catch (e) {
    return Promise.reject(e);
  }
}

function sendExpiryDigest(manual) {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    if (manual) openPremiumPaywall('智能到期提醒');
    return Promise.resolve(false);
  }
  var p = reminderPermission();
  if (p !== 'granted') {
    if (manual) toast('请先开启系统通知权限');
    return Promise.resolve(false);
  }
  if (!manual && DB.settings && DB.settings.notify === false) return Promise.resolve(false);
  var items = expiryReminderItems();
  if (!items.length) {
    if (manual) toast('当前没有临期或过期物品');
    return Promise.resolve(false);
  }
  var today = reminderDateKey();
  var sentToday = '';
  try { sentToday = localStorage.getItem(REMINDER_SENT_KEY) || ''; } catch (e) { /* ignore */ }
  if (!manual && sentToday === today) return Promise.resolve(false);
  var digest = expiryDigest(items);
  return showReminderNotification(digest.title, digest.body, 'zhiwu-expiry-' + today).then(function () {
    try { localStorage.setItem(REMINDER_SENT_KEY, today); } catch (e) { /* ignore */ }
    if (manual) toast('已发送到期提醒');
    return true;
  }).catch(function () {
    if (manual) toast('通知发送失败，请检查浏览器通知权限');
    return false;
  });
}

function enableExpiryNotifications() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    Membership.require('智能到期提醒', enableExpiryNotifications);
    return;
  }
  if (!reminderNotificationSupported()) {
    toast('当前浏览器不支持系统通知，请使用“日历提醒”');
    return;
  }
  var done = function () {
    if (DB.settings) DB.settings.notify = Notification.permission === 'granted';
    saveDB();
    render();
    if (Notification.permission === 'granted') sendExpiryDigest(true);
    else toast(reminderStatusText());
  };
  if (Notification.permission === 'default') {
    Notification.requestPermission().then(done).catch(done);
  } else {
    done();
  }
}

/* ---------- 系统日历 ICS ---------- */
function icsEscape(value) {
  return String(value == null ? '' : value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}
function icsDateTime(dateISO, hour, minute) {
  var d = String(dateISO || '').replace(/-/g, '');
  if (d.length !== 8) return '';
  return d + 'T' + String(hour || 0).padStart(2, '0') + String(minute || 0).padStart(2, '0') + '00';
}
function icsUtcStamp() {
  var d = new Date();
  return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0') + 'T' + String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0') + String(d.getUTCSeconds()).padStart(2, '0') + 'Z';
}
function calendarItems(scope, itemId) {
  var list = expiringItems();
  if (itemId) list = list.filter(function (i) { return i.id === itemId; });
  if (scope === 'urgent') list = list.filter(function (i) { return daysUntil(i.expireDate) <= 7; });
  return list.sort(function (a, b) { return String(a.expireDate).localeCompare(String(b.expireDate)); });
}
function reminderAlarm(trigger, description) {
  return [
    'BEGIN:VALARM',
    'TRIGGER:' + trigger,
    'ACTION:DISPLAY',
    'DESCRIPTION:' + icsEscape(description),
    'END:VALARM'
  ];
}
function calendarEventForItem(item) {
  var days = daysUntil(item.expireDate);
  var expired = days < 0;
  var eventDate = item.expireDate;
  if (expired) {
    var now = new Date();
    if (now.getHours() >= 9) now.setDate(now.getDate() + 1);
    eventDate = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }
  var start = icsDateTime(eventDate, 9, 0);
  var end = icsDateTime(eventDate, 9, 30);
  var summary = expired ? '【已过期】' + item.name + ' 请及时处理' : item.name + ' 到期提醒';
  var description = '智物精管·视忆提醒\n存放位置：' + (item.location || '未设置') + '\n到期日：' + item.expireDate + '\n当前状态：' + fmt(days);
  var lines = [
    'BEGIN:VEVENT',
    'UID:' + item.id + '-expiry@zhiwu-vision-memory',
    'DTSTAMP:' + icsUtcStamp(),
    'DTSTART;TZID=Asia/Shanghai:' + start,
    'DTEND;TZID=Asia/Shanghai:' + end,
    'SUMMARY:' + icsEscape(summary),
    'DESCRIPTION:' + icsEscape(description),
    'CATEGORIES:智物精管,物品保质期',
    'STATUS:CONFIRMED',
    'SEQUENCE:0'
  ];
  if (!expired) {
    lines = lines.concat(reminderAlarm('-P7D', item.name + ' 将在 7 天后到期'));
    lines = lines.concat(reminderAlarm('-P1D', item.name + ' 明天到期'));
  }
  lines = lines.concat(reminderAlarm('PT0S', summary));
  lines.push('END:VEVENT');
  return lines;
}
function buildExpiryCalendar(scope, itemId) {
  var items = calendarItems(scope, itemId);
  if (!items.length) return '';
  var lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Zhiwu Vision Memory//Expiry Reminder//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:智物精管·视忆 到期提醒',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Shanghai',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:CST',
    'END:STANDARD',
    'END:VTIMEZONE'
  ];
  items.forEach(function (item) { lines = lines.concat(calendarEventForItem(item)); });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
function downloadExpiryCalendar(scope, itemId) {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    Membership.require('系统日历提醒', function () { downloadExpiryCalendar(scope, itemId); });
    return;
  }
  var text = buildExpiryCalendar(scope, itemId);
  if (!text) {
    toast('当前没有可加入日历的到期物品');
    return;
  }
  var blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '智物精管-到期提醒-' + reminderDateKey() + '.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  toast('日历文件已生成，请用系统日历打开导入');
}
function openCalendarReminderModal() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    Membership.require('系统日历提醒', openCalendarReminderModal);
    return;
  }
  var allCount = calendarItems('all').length;
  var urgentCount = calendarItems('urgent').length;
  var html = modalHead('📅 加入系统日历提醒');
  html += '<div class="muted" style="margin-bottom:12px">下载 `.ics` 文件后，用手机或电脑的系统日历打开并导入。日历会包含到期当天、提前 1 天和提前 7 天的提醒。</div>';
  html += '<button class="btn btn-primary btn-block calendar-choice" onclick="closeModal();downloadExpiryCalendar(\'urgent\')"><span>⏰ 临期与已过期</span><b>' + urgentCount + ' 件</b></button>';
  html += '<button class="btn btn-ghost btn-block calendar-choice" onclick="closeModal();downloadExpiryCalendar(\'all\')"><span>📅 全部到期物品</span><b>' + allCount + ' 件</b></button>';
  html += '<div class="disclaimer">导入后由系统日历负责提醒，即使网页未打开也可以收到日历通知。</div>';
  openModal(html, true);
}

function initReminderEngine() {
  registerReminderServiceWorker();
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) return;
  if (reminderTimer) clearInterval(reminderTimer);
  setTimeout(function () { sendExpiryDigest(false); }, 1800);
  reminderTimer = setInterval(function () { sendExpiryDigest(false); }, 60000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) sendExpiryDigest(false);
  });
  window.addEventListener('focus', function () { sendExpiryDigest(false); });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReminderEngine);
  else setTimeout(initReminderEngine, 0);
}