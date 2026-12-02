/* =========================================================
   智物精管·视忆 —— 会员权益与功能门禁
   会员专享：智能到期提醒、临期食谱与营养建议、家庭空间
   ========================================================= */
var MEMBERSHIP_KEY = 'zhiwu_membership_v1';
var MEMBERSHIP_DEMO_CODE = 'ZHIWU-VIP-2026';

function membershipRead() {
  try {
    var raw = localStorage.getItem(MEMBERSHIP_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return null;
}
function membershipWrite(record) {
  try {
    if (record) localStorage.setItem(MEMBERSHIP_KEY, JSON.stringify(record));
    else localStorage.removeItem(MEMBERSHIP_KEY);
  } catch (e) { /* ignore */ }
}
function membershipIsPremium() {
  var m = membershipRead();
  if (!m || m.tier !== 'premium' || m.status !== 'active') return false;
  var expires = Date.parse(m.expiresAt || 0);
  return !isNaN(expires) && expires > Date.now();
}
function membershipExpiryText() {
  var m = membershipRead();
  if (!m || !m.expiresAt) return '';
  var d = new Date(m.expiresAt);
  if (isNaN(d.getTime())) return '';
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
}
function membershipDaysLeft() {
  var m = membershipRead();
  if (!m || !m.expiresAt) return 0;
  return Math.max(0, Math.ceil((Date.parse(m.expiresAt) - Date.now()) / 86400000));
}
function membershipCardHTML() {
  var premium = membershipIsPremium();
  var h = '<div class="card membership-card"><h3>⭐ 会员中心 <span class="membership-badge">' + (premium ? 'PREMIUM' : 'FREE') + '</span></h3>';
  if (premium) {
    h += '<div class="membership-status active"><div class="membership-crown">👑</div><div><b>会员权益已开通</b><span>有效期至 ' + esc(membershipExpiryText()) + ' · 剩余 ' + membershipDaysLeft() + ' 天</span></div></div>';
    h += '<div class="membership-perks"><span>🔔 智能到期提醒</span><span>🍳 临期食谱建议</span><span>🏠 家庭共享空间</span></div>';
    h += '<button class="btn btn-ghost btn-block" onclick="openMembershipCenter()">查看会员权益</button>';
  } else {
    h += '<div class="membership-status free"><div class="membership-crown">🌱</div><div><b>当前为免费版</b><span>升级会员后解锁主动提醒、食谱建议和家庭协作</span></div></div>';
    h += '<div class="membership-perks locked"><span>🔒 智能到期提醒</span><span>🔒 临期食谱建议</span><span>🔒 家庭共享空间</span></div>';
    h += '<button class="btn btn-primary btn-block" onclick="openMembershipCenter()">⭐ 开通会员</button>';
  }
  h += '</div>';
  return h;
}
function openMembershipCenter() {
  openPremiumPaywall('');
}
function openPremiumPaywall(feature, afterActivate) {
  if (membershipIsPremium()) {
    var doneHtml = modalHead('⭐ 会员权益');
    doneHtml += '<div class="membership-status active"><div class="membership-crown">👑</div><div><b>会员权益已开通</b><span>有效期至 ' + esc(membershipExpiryText()) + '</span></div></div>';
    doneHtml += '<div class="membership-feature-list"><div><b>🔔 智能到期提醒</b><span>系统通知、每日汇总和系统日历提醒</span></div><div><b>🍳 临期食谱与营养建议</b><span>优先消耗临期食品，结合蛋白质摄入给出晚餐建议</span></div><div><b>🏠 家庭共享空间</b><span>邀请家人共同管理物品、保质期、饮食与视忆记录</span></div></div>';
    doneHtml += '<button class="btn btn-primary btn-block" onclick="closeModal()">知道了</button>';
    openModal(doneHtml, true);
    if (typeof afterActivate === 'function') afterActivate();
    return true;
  }
  window.__membershipAfterActivate = typeof afterActivate === 'function' ? afterActivate : null;
  var h = modalHead('⭐ 会员专享功能');
  h += '<div class="membership-hero"><div class="membership-hero-icon">👑</div><div><b>升级智物精管·视忆会员</b><span>让识别数据变成主动提醒、食谱建议和家庭协作。</span></div></div>';
  if (feature) h += '<div class="membership-feature-hint">你正在使用：<b>' + esc(feature) + '</b></div>';
  h += '<div class="membership-feature-list"><div><b>🔔 智能到期提醒</b><span>临期/过期系统通知、每日汇总、系统日历导入</span></div><div><b>🍳 临期食谱与营养建议</b><span>自动推荐消耗食谱，结合今日蛋白质摄入给出晚餐建议</span></div><div><b>🏠 家庭共享空间</b><span>邀请家人加入，共同管理物品和生活记录</span></div></div>';
  h += '<div class="field"><label>会员激活码</label><input id="membership_code" maxlength="30" placeholder="请输入运营提供的激活码" style="text-transform:uppercase" /></div>';
  h += '<button class="btn btn-primary btn-block" onclick="membershipActivateFromModal()">激活会员</button>';
  h += '<div class="disclaimer">演示环境使用激活码开通；正式运营时应由服务端校验订单或订阅状态。</div>';
  openModal(h, true);
  return false;
}
function membershipRequire(feature, afterActivate) {
  if (membershipIsPremium()) {
    if (typeof afterActivate === 'function') afterActivate();
    return true;
  }
  openPremiumPaywall(feature, afterActivate);
  return false;
}
function membershipActivateFromModal() {
  var input = document.getElementById('membership_code');
  var code = (input && input.value || '').trim().toUpperCase();
  if (!code) { toast('请输入会员激活码'); return; }
  var button = document.querySelector('#modal-root .btn-primary');
  if (button) { button.disabled = true; button.textContent = '激活中…'; }
  membershipActivate(code).then(function (ok) {
    if (button && document.body.contains(button)) { button.disabled = false; button.textContent = '激活会员'; }
    if (!ok) return;
    closeModal();
    toast('会员权益已开通');
    render();
    if (typeof initReminderEngine === 'function') initReminderEngine();
    var cb = window.__membershipAfterActivate;
    window.__membershipAfterActivate = null;
    if (typeof cb === 'function') setTimeout(cb, 150);
  }).catch(function (e) {
    if (button && document.body.contains(button)) { button.disabled = false; button.textContent = '激活会员'; }
    toast((e && e.message) || '会员激活失败');
  });
}
function membershipSaveFromRow(row, source) {
  var expires = row && (row.expires_at || row.expiresAt);
  var tier = (row && (row.plan || row.tier)) || 'premium';
  var status = (row && row.status) || 'active';
  if (!expires || Date.parse(expires) <= Date.now()) return false;
  membershipWrite({ tier: tier, status: status, expiresAt: expires, source: source || 'server', updatedAt: new Date().toISOString() });
  return true;
}
function membershipActivateServer(code) {
  if (typeof Cloud === 'undefined' || !Cloud.isLoggedIn()) return Promise.resolve(null);
  return Cloud.ensureSession().then(function (sess) {
    if (!sess || sess.offline || !sess.user) return null;
    return fetch(String(window.APP_CONFIG.SUPABASE_URL).replace(/\/+$/, '') + '/rest/v1/rpc/activate_membership_code', {
      method: 'POST',
      headers: {
        'apikey': window.APP_CONFIG.SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + sess.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_code: code })
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
        if (!res.ok) {
          var err = new Error((data && (data.message || data.details || data.error)) || ('HTTP ' + res.status));
          err.status = res.status; throw err;
        }
        return Array.isArray(data) ? data[0] : data;
      });
    });
  });
}
function membershipActivate(code) {
  var normalized = String(code || '').trim().toUpperCase();
  return membershipActivateServer(normalized).then(function (row) {
    if (row && membershipSaveFromRow(row, 'server-code')) return true;
    if (normalized === MEMBERSHIP_DEMO_CODE) {
      var expires = new Date();
      expires.setDate(expires.getDate() + 365);
      membershipWrite({ tier: 'premium', status: 'active', expiresAt: expires.toISOString(), source: 'demo-code', updatedAt: new Date().toISOString() });
      return true;
    }
    toast('激活码无效或已过期');
    return false;
  }).catch(function (e) {
    var schemaMissing = e && (e.status === 404 || /PGRST205|Could not find the table|schema cache/i.test(e.message || ''));
    if (normalized === MEMBERSHIP_DEMO_CODE && (schemaMissing || !Cloud.isLoggedIn() || !e.status || /network|failed to fetch|ssl/i.test(e.message || ''))) {
      var expires = new Date();
      expires.setDate(expires.getDate() + 365);
      membershipWrite({ tier: 'premium', status: 'active', expiresAt: expires.toISOString(), source: 'demo-code', updatedAt: new Date().toISOString() });
      return true;
    }
    throw e;
  });
}
function membershipRefresh() {
  if (typeof Cloud === 'undefined' || !Cloud.isLoggedIn()) return Promise.resolve(false);
  return Cloud.ensureSession().then(function (sess) {
    if (!sess || sess.offline || !sess.user) return false;
    return fetch(String(window.APP_CONFIG.SUPABASE_URL).replace(/\/+$/, '') + '/rest/v1/memberships?user_id=eq.' + encodeURIComponent(sess.user.id) + '&select=plan,status,expires_at', {
      headers: {
        'apikey': window.APP_CONFIG.SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + sess.token
      }
    }).then(function (res) {
      return res.text().then(function (text) {
        if (!res.ok) return false;
        var rows = null;
        try { rows = text ? JSON.parse(text) : null; } catch (e) { return false; }
        if (Array.isArray(rows) && rows[0] && membershipSaveFromRow(rows[0], 'server')) return true;
        return false;
      });
    });
  }).catch(function () { return false; });
}
window.Membership = {
  isPremium: membershipIsPremium,
  require: membershipRequire,
  cardHTML: membershipCardHTML,
  openPaywall: openPremiumPaywall,
  activate: membershipActivate,
  refresh: membershipRefresh,
  expiryText: membershipExpiryText,
  daysLeft: membershipDaysLeft
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  setTimeout(function () { membershipRefresh(); }, 1200);
}