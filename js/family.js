/* =========================================================
   智物精管·视忆 —— 家庭空间与成员协作
   依赖 Cloud 提供的 Supabase 会话与家庭数据同步
   ========================================================= */
var FAMILY_PENDING_KEY = 'zhiwu_family_pending_invite_v1';
var FAMILY_BACKUP_KEY = 'zhiwu_family_personal_backup_v1';
var familyRestorePromise = null;
var familyRestoring = false;

function familyConfigured() {
  return typeof Cloud !== 'undefined' && Cloud.isReady && Cloud.isReady();
}
function familyLoggedIn() {
  return typeof Cloud !== 'undefined' && Cloud.isLoggedIn && Cloud.isLoggedIn();
}
function familyActive() {
  return typeof Cloud !== 'undefined' && Cloud.getFamily ? Cloud.getFamily() : null;
}
function familyBase() {
  return String((window.APP_CONFIG && window.APP_CONFIG.SUPABASE_URL) || '').replace(/\/+$/, '');
}
function familyPendingInviteCode() {
  try { return localStorage.getItem(FAMILY_PENDING_KEY) || ''; } catch (e) { return ''; }
}
function familyRememberInviteCode(code) {
  try { if (code) localStorage.setItem(FAMILY_PENDING_KEY, code); else localStorage.removeItem(FAMILY_PENDING_KEY); } catch (e) { /* ignore */ }
}
function familySchemaHelpText() {
  return '家庭空间服务暂不可用，请稍后重试';
}
function familyHandleError(e) {
  toast(familyFriendlyError(e));
}
function familyFriendlyError(e) {
  var msg = String((e && e.message) || e || '未知错误');
  if ((e && e.status === 404) || /PGRST205|Could not find the table|schema cache|relation .* does not exist/i.test(msg)) return familySchemaHelpText();
  if (/duplicate key|already exists/i.test(msg)) return '该邀请码已被使用，请重新生成邀请码';
  if (/row-level security|permission denied/i.test(msg)) return '没有权限执行该操作，请确认当前账号是否为家庭成员';
  return msg;
}
function familyRequest(path, options) {
  var token = options.token;
  var headers = {
    'apikey': window.APP_CONFIG.SUPABASE_ANON_KEY,
    'Authorization': 'Bearer ' + token,
    'Content-Type': 'application/json',
    'Prefer': options.prefer || 'return=representation'
  };
  var opt = { method: options.method || 'GET', headers: headers };
  if (options.body !== undefined) opt.body = JSON.stringify(options.body);
  return fetch(familyBase() + '/rest/v1/' + path, opt).then(function (res) {
    return res.text().then(function (text) {
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
      if (!res.ok) {
        var msg = (data && (data.message || data.details || data.hint || data.error_description || data.error)) || ('HTTP ' + res.status);
        var err = new Error(msg); err.status = res.status; err.data = data; throw err;
      }
      return data;
    });
  });
}
function familyWithSession(fn) {
  return Cloud.ensureSession().then(function (sess) {
    if (!sess || sess.offline || !sess.user || !sess.token) throw new Error('请先登录后再使用家庭空间');
    return fn(sess);
  });
}
function familyInviteMatchesActive(code) {
  var fam = familyActive();
  return !!(fam && code && String(fam.inviteCode || '').toUpperCase() === String(code || '').toUpperCase());
}
function familyRestoreMembership() {
  if (!familyConfigured() || !familyLoggedIn()) return Promise.resolve(null);
  var current = familyActive();
  if (current) return Promise.resolve(current);
  if (familyRestorePromise) return familyRestorePromise;
  familyRestoring = true;
  familyRestorePromise = familyWithSession(function (sess) {
    return familyRequest('family_members?select=family_id,role,email,joined_at&user_id=eq.' + encodeURIComponent(sess.user.id) + '&order=joined_at.asc&limit=1', { token: sess.token }).then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) return null;
      var member = rows[0];
      return familyRequest('families?select=id,name,invite_code&id=eq.' + encodeURIComponent(member.family_id) + '&limit=1', { token: sess.token }).then(function (families) {
        if (!Array.isArray(families) || !families.length) return null;
        var family = families[0];
        var state = familySetState({ id: family.id, name: family.name, invite_code: family.invite_code, role: member.role }, sess);
        return Cloud.syncNow(true, true).then(function () { return state; });
      });
    });
  }).then(function (result) {
    familyRestoring = false;
    familyRestorePromise = null;
    if (result) familyRememberInviteCode('');
    return result;
  }, function () {
    familyRestoring = false;
    familyRestorePromise = null;
    return null;
  });
  return familyRestorePromise;
}
function familyBootstrap() {
  if (!familyLoggedIn()) return;
  if (familyActive()) {
    familyRememberInviteCode('');
    familyRefreshMembers(false);
    return;
  }
  familyRestoreMembership().then(function () {
    if (typeof render === 'function') render();
  });
}
function familyRoleText(role) {
  if (role === 'owner') return '创建者';
  if (role === 'admin') return '管理员';
  return '成员';
}
function familyInviteLink(code) {
  return location.origin + location.pathname + '?join=' + encodeURIComponent(code || '') + '#home';
}
function familyCopyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { toast('已复制'); }).catch(function () { familyCopyFallback(text); });
  }
  familyCopyFallback(text);
}
function familyCopyFallback(text) {
  var ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败，请手动选择'); }
  ta.remove();
}
function familyStateFromRow(row, sess) {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code || row.inviteCode || '',
    role: row.role || 'member',
    userId: sess.user.id,
    memberCount: row.member_count || 1,
    joinedAt: new Date().toISOString()
  };
}
function familySetState(row, sess) {
  var state = familyStateFromRow(row, sess);
  Cloud.setFamily(state);
  return state;
}
function familyCardHTML() {
  var h = '<div class="card family-card"><h3>🏠 家庭空间 <span class="family-badge">共享协作</span></h3>';
  if (!familyConfigured()) {
    h += '<div class="muted">家庭空间暂不可用。</div></div>';
    return h;
  }
  if (!familyLoggedIn()) {
    h += '<div class="family-empty"><div class="ic">👨‍👩‍👧‍👦</div><div><b>和家人共同管理生活</b><p>登录后创建家庭空间，或使用邀请码加入家人的空间。</p></div></div>';
    h += '<div class="family-actions"><button class="btn btn-primary" onclick="openAuthModal()">🔐 登录后使用</button><button class="btn btn-ghost" onclick="openJoinFamilyModal()">🔑 输入邀请码</button></div>';
    if (familyPendingInviteCode()) h += '<div class="family-pending">检测到家庭邀请码：' + esc(familyPendingInviteCode()) + '，登录后可加入。</div>';
    h += '</div>';
    return h;
  }
  if (familyRestoring && !familyActive()) {
    h += '<div class="family-empty"><div class="ic">🏠</div><div><b>正在恢复家庭空间…</b></div></div></div>';
    return h;
  }
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    h += '<div class="family-empty family-locked"><div class="ic">🔒</div><div><b>家庭空间 · 会员专享</b><p>开通会员后可创建或加入家庭空间，邀请家人共同管理物品与生活记录。</p></div></div>';
    if (familyPendingInviteCode()) h += '<div class="family-pending">检测到家庭邀请码：' + esc(familyPendingInviteCode()) + '</div>';
    h += '<button class="btn btn-primary btn-block" onclick="openPremiumPaywall(\'家庭共享空间\', function(){openJoinFamilyModal()})">⭐ 开通会员解锁</button>';
    h += '<button class="btn btn-ghost btn-block" onclick="openJoinFamilyModal()">🔑 已有邀请码</button>';
    h += '</div>';
    return h;
  }
  var fam = familyActive();
  if (!fam) {
    h += '<div class="family-empty"><div class="ic">👨‍👩‍👧‍👦</div><div><b>尚未加入家庭空间</b><p>创建空间后邀请家人，或输入邀请码加入已有空间。</p></div></div>';
    h += '<div class="family-actions"><button class="btn btn-primary" onclick="openCreateFamilyModal()">＋ 创建家庭空间</button><button class="btn btn-ghost" onclick="openJoinFamilyModal()">🔑 输入邀请码</button></div>';
    if (familyPendingInviteCode()) h += '<div class="family-pending">待加入邀请码：' + esc(familyPendingInviteCode()) + ' <button onclick="openJoinFamilyModal(\'' + esc(familyPendingInviteCode()) + '\')">立即加入</button></div>';

    h += '</div>';
    return h;
  }
  h += '<div class="family-active-head"><div class="family-avatar">🏠</div><div><div class="family-name">' + esc(fam.name) + '</div><div class="muted">' + familyRoleText(fam.role) + ' · ' + (fam.memberCount || 1) + ' 位成员</div></div></div>';
  h += '<div class="family-code-box"><div><span>家庭邀请码</span><b>' + esc(fam.inviteCode || '-') + '</b></div><button class="btn btn-sm btn-ghost" onclick="familyCopyText(\'' + esc(fam.inviteCode || '') + '\')">复制</button></div>';
  h += '<div class="family-actions"><button class="btn btn-primary" onclick="openFamilyManageModal()">👥 管理家庭</button><button class="btn btn-ghost" onclick="familyCopyText(familyInviteLink(\'' + esc(fam.inviteCode || '') + '\'))">🔗 复制邀请链接</button></div>';
  h += '<div class="family-sync-note">家庭成员的物品、保质期、饮食和视忆记录会共享同步。</div>';
  h += '</div>';
  return h;
}

function openCreateFamilyModal() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    Membership.require('家庭共享空间', openCreateFamilyModal);
    return;
  }
  if (!familyLoggedIn()) { openAuthModal(); return; }
  var html = modalHead('👨‍👩‍👧‍👦 创建家庭空间');
  html += '<div class="field"><label>家庭名称</label><input id="family_name" maxlength="30" placeholder="例如：我们的家 / 301 宿舍" /></div>';
  html += '<div class="muted">创建后会生成邀请码，家人登录后输入邀请码即可加入。</div>';
  html += '<button class="btn btn-primary btn-block" onclick="familyCreateSubmit()">创建并开启共享</button>';
  openModal(html, true);
}
function familyCreateSubmit() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) { openPremiumPaywall('家庭共享空间'); return; }
  var name = (document.getElementById('family_name').value || '').trim();
  if (!name) { toast('请填写家庭名称'); return; }
  try { localStorage.setItem(FAMILY_BACKUP_KEY, JSON.stringify(DB)); } catch (e) { /* ignore */ }
  familyWithSession(function (sess) {
    return familyRequest('rpc/create_family_space', { method: 'POST', token: sess.token, body: { p_name: name } }).then(function (rows) {
      var row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('创建家庭空间失败');
      familySetState(row, sess);
      familyRememberInviteCode('');
      closeModal();
      toast('家庭空间已创建');
      render();
      return Cloud.syncNow(false);
    });
  }).then(function () {
    if (Cloud.startRealtime) Cloud.startRealtime();
    render();
  }).catch(function (e) {
    familyHandleError(e);
  });
}
function openJoinFamilyModal(code) {
  var preset = code || familyPendingInviteCode() || '';
  var logged = familyLoggedIn();
  var premium = !(typeof Membership !== 'undefined' && Membership.isPremium) || Membership.isPremium();
  var html = modalHead('🔑 加入家庭空间');
  html += '<div class="field"><label>家庭邀请码</label><input id="family_join_code" maxlength="12" value="' + esc(preset) + '" placeholder="例如：A1B2C3D4" style="text-transform:uppercase" /></div>';
  html += '<div class="muted">加入后将切换到家庭共享数据，你原来的个人空间数据仍会保留。</div>';
  if (!logged) html += '<div class="family-pending">请先登录，再继续加入家庭空间。</div>';
  else if (!premium) html += '<div class="family-pending">家庭空间为会员专享，提交后将引导激活会员。</div>';
  var buttonText = !logged ? '登录并加入' : (!premium ? '开通会员并加入' : '加入家庭空间');
  html += '<button class="btn btn-primary btn-block" onclick="familyJoinSubmit()">' + buttonText + '</button>';
  openModal(html, true);
  var input = document.getElementById('family_join_code');
  if (input) { input.focus(); input.select(); }
}
function familyJoinSubmit() {
  var code = (document.getElementById('family_join_code').value || '').trim().toUpperCase();
  if (!code) { toast('请输入邀请码'); return; }
  familyRememberInviteCode(code);
  if (!familyLoggedIn()) { openAuthModal(); return; }
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    openPremiumPaywall('家庭共享空间', function () { openJoinFamilyModal(code); });
    return;
  }
  if (!window.confirm('加入家庭空间后将切换到共享物品库。你的个人空间数据会保留，确定继续？')) return;
  try { localStorage.setItem(FAMILY_BACKUP_KEY, JSON.stringify(DB)); } catch (e) { /* ignore */ }
  familyWithSession(function (sess) {
    return familyRequest('rpc/join_family_space', { method: 'POST', token: sess.token, body: { p_code: code } }).then(function (rows) {
      var row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('邀请码无效或已失效');
      familySetState(row, sess);
      familyRememberInviteCode('');
      closeModal();
      toast('已加入家庭空间');
      return Cloud.syncNow(true, true).then(function (result) {
        return familyRefreshMembers(false).then(function () { return result; });
      });
    });
  }).then(function () {
    if (Cloud.startRealtime) Cloud.startRealtime();
    render();
    toast('已切换到家庭共享数据');
  }).catch(function (e) {
    familyHandleError(e);
  });
}
function openFamilyManageModal() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    Membership.require('家庭共享空间', openFamilyManageModal);
    return;
  }
  var fam = familyActive();
  if (!fam) { openCreateFamilyModal(); return; }
  var html = modalHead('👥 管理家庭空间');
  html += '<div class="family-active-head"><div class="family-avatar">🏠</div><div><div class="family-name">' + esc(fam.name) + '</div><div class="muted">' + familyRoleText(fam.role) + '</div></div></div>';
  html += '<div class="family-code-box"><div><span>邀请码</span><b>' + esc(fam.inviteCode || '-') + '</b></div><div class="batch-actions"><button class="btn btn-sm btn-ghost" onclick="familyCopyText(\'' + esc(fam.inviteCode || '') + '\')">复制码</button>';
  if (fam.role === 'owner') html += '<button class="btn btn-sm btn-ghost" onclick="familyRegenerateInvite()">刷新</button>';
  html += '</div></div>';
  html += '<button class="btn btn-primary btn-block" onclick="openFamilyMembersModal()">👥 查看和管理成员</button>';
  html += '<button class="btn btn-ghost btn-block" onclick="familyLeave()">' + (fam.role === 'owner' ? '解散家庭空间' : '退出家庭空间') + '</button>';
  html += '<div class="family-sync-note">所有成员都可以管理物品、保质期、饮食和视忆记录。</div>';
  openModal(html, true);
}
function openFamilyMembersModal() {
  var fam = familyActive();
  if (!fam) return;
  var html = modalHead('👥 家庭成员');
  html += '<div id="familyMemberList"><div class="muted">正在加载成员…</div></div>';
  openModal(html, true);
  familyWithSession(function (sess) {
    return familyRequest('family_members?select=user_id,email,role,joined_at&family_id=eq.' + encodeURIComponent(fam.id) + '&order=joined_at.asc', { token: sess.token });
  }).then(function (rows) {
    var list = Array.isArray(rows) ? rows : [];
    fam.memberCount = list.length;
    Cloud.setFamily(fam);
    var body = '<div class="family-member-list">';
    list.forEach(function (m) {
      var me = m.user_id === fam.userId;
      body += '<div class="family-member-row"><div class="family-member-avatar">' + (m.role === 'owner' ? '👑' : '👤') + '</div><div class="family-member-main"><b>' + esc(m.email || '家庭成员') + (me ? '（我）' : '') + '</b><span>' + familyRoleText(m.role) + ' · ' + (m.joined_at ? new Date(m.joined_at).toLocaleDateString() : '') + '</span></div>';
      if (fam.role === 'owner' && m.role !== 'owner') body += '<button class="btn btn-sm btn-danger" onclick="familyRemoveMember(\'' + m.user_id + '\')">移除</button>';
      body += '</div>';
    });
    body += '</div>';
    var box = document.getElementById('familyMemberList'); if (box) box.innerHTML = body;
    render();
  }).catch(function (e) {
    var box = document.getElementById('familyMemberList'); if (box) box.innerHTML = '<div class="empty"><div class="ic">⚠️</div><p>' + esc(familyFriendlyError(e)) + '</p></div>';
  });
}
function familyRefreshMembers(showToast) {
  var fam = familyActive();
  if (!fam || !familyLoggedIn()) return Promise.resolve([]);
  return familyWithSession(function (sess) {
    return familyRequest('family_members?select=user_id,email,role,joined_at&family_id=eq.' + encodeURIComponent(fam.id), { token: sess.token });
  }).then(function (rows) {
    fam.memberCount = Array.isArray(rows) ? rows.length : fam.memberCount;
    Cloud.setFamily(fam);
    if (showToast) toast('成员信息已刷新');
    return rows || [];
  }).catch(function (e) {
    if (showToast) toast(familyFriendlyError(e));
    return [];
  });
}
function familyRemoveMember(userId) {
  var fam = familyActive();
  if (!fam || fam.role !== 'owner') return;
  if (!window.confirm('确定将该成员移出家庭空间？')) return;
  familyWithSession(function (sess) {
    return familyRequest('family_members?family_id=eq.' + encodeURIComponent(fam.id) + '&user_id=eq.' + encodeURIComponent(userId), { method: 'DELETE', token: sess.token });
  }).then(function () {
    toast('已移除成员');
    openFamilyMembersModal();
  }).catch(function (e) { toast(familyFriendlyError(e)); });
}
function familyRegenerateInvite() {
  var fam = familyActive();
  if (!fam || fam.role !== 'owner') return;
  if (!window.confirm('刷新后旧邀请码将失效，确定继续？')) return;
  familyWithSession(function (sess) {
    return familyRequest('rpc/regenerate_family_invite', { method: 'POST', token: sess.token, body: { p_family_id: fam.id } });
  }).then(function (res) {
    var code = Array.isArray(res) ? res[0] : res;
    if (code && typeof code === 'object') code = code.invite_code || code.regenerate_family_invite;
    fam.inviteCode = String(code || fam.inviteCode);
    Cloud.setFamily(fam);
    openFamilyManageModal();
    render();
    toast('邀请码已刷新');
  }).catch(function (e) { toast(familyFriendlyError(e)); });
}
function familyLeave() {
  var fam = familyActive();
  if (!fam) return;
  var owner = fam.role === 'owner';
  var msg = owner ? '创建者退出将解散家庭空间，所有成员将失去共享访问。确定继续？' : '确定退出该家庭空间并切回个人空间？';
  if (!window.confirm(msg)) return;
  familyWithSession(function (sess) {
    if (owner) return familyRequest('rpc/delete_family_space', { method: 'POST', token: sess.token, body: { p_family_id: fam.id } });
    return familyRequest('family_members?family_id=eq.' + encodeURIComponent(fam.id) + '&user_id=eq.' + encodeURIComponent(sess.user.id), { method: 'DELETE', token: sess.token });
  }).then(function () {
    Cloud.setFamily(null);
    try {
      var raw = localStorage.getItem(FAMILY_BACKUP_KEY);
      if (raw) {
        var backup = JSON.parse(raw);
        if (backup && backup.items && backup.dietLog) {
          if (!backup.meta) backup.meta = {};
          backup.meta.dirty = false;
          applyRemoteSnapshot(backup);
        }
      }
    } catch (e) { /* ignore */ }
    closeModal();
    toast(owner ? '家庭空间已解散' : '已退出家庭空间');
    render();
    return Cloud.syncNow(true);
  }).then(function () { render(); }).catch(function (e) { toast(familyFriendlyError(e)); });
}
function familyAfterLogin() {
  familyRestoreMembership().then(function (restored) {
    var code = familyPendingInviteCode();
    if (!code) {
      if (restored || familyActive()) familyRefreshMembers(false);
      return;
    }
    if (familyInviteMatchesActive(code)) {
      familyRememberInviteCode('');
      toast('你已在该家庭空间');
      if (typeof render === 'function') render();
      return;
    }
    if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
      setTimeout(function () { openPremiumPaywall('家庭共享空间', function () { openJoinFamilyModal(code); }); }, 350);
    } else {
      setTimeout(function () { openJoinFamilyModal(code); }, 350);
    }
  });
}
function familyCaptureInviteFromUrl() {
  try {
    var params = new URLSearchParams(location.search || '');
    var code = (params.get('join') || '').trim().toUpperCase();
    if (!code) return;
    familyRememberInviteCode(code);
    params.delete('join');
    var q = params.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + (location.hash || '#home'));
    if (typeof render === 'function') render();
    if (familyLoggedIn()) {
      familyRestoreMembership().then(function () {
        if (familyInviteMatchesActive(code)) {
          familyRememberInviteCode('');
          toast('你已在该家庭空间');
          if (typeof render === 'function') render();
          return;
        }
        setTimeout(function () { openJoinFamilyModal(code); }, 300);
      });
    } else toast('已识别家庭邀请码，登录后可加入家庭空间');
  } catch (e) { /* ignore */ }
}
function familyBoot() {
  familyCaptureInviteFromUrl();
  setTimeout(familyBootstrap, 350);
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (familyLoggedIn() && !familyActive()) familyRestoring = true;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', familyBoot);
  else setTimeout(familyBoot, 0);
}