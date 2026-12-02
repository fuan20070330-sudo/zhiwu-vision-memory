/* =========================================================
   智物精管 · 云端账号与同步引擎（Supabase REST）
   依赖：web/config.js（SUPABASE_URL / SUPABASE_ANON_KEY）
         js/app.js 暴露的 DB / ensureMeta / markSynced / applyRemoteSnapshot
   说明：个人数据存 user_data，家庭空间共享数据存 family_data；
         登录后自动同步，家庭成员通过 RLS 与 Realtime 协作；
         本地离线照常用，联网保存时自动上传。
   ========================================================= */
window.Cloud = (function () {
  'use strict';
  var CFG = (window.APP_CONFIG) || {};
  var AUTH_KEY = 'zhiwu_auth_v1';
  var FAMILY_KEY = 'zhiwu_family_v1';
  var DEBOUNCE_MS = 1500;
  var timer = null;

  function isReady() { return !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY); }
  function base() { return String(CFG.SUPABASE_URL).replace(/\/+$/, ''); }

  /* ---------- 基础请求 ---------- */
  function parseText(t) {
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) { return { raw: t }; }
  }
  /* 统一请求封装：带超时，避免移动网络下请求一直挂起导致界面停在“请稍候” */
  function http(url, opts, timeoutMs) {
    var limit = timeoutMs || 20000;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    var o = {};
    for (var k in (opts || {})) o[k] = opts[k];
    if (ctrl) {
      o.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, limit);
    }
    function clear() { if (timer) { clearTimeout(timer); timer = null; } }
    return fetch(url, o).catch(function (err) {
      if (err && (err.name === 'AbortError' || /aborted/i.test(err.message || ''))) {
        var e = new Error('请求超时：网络较慢或无法访问云端，请稍后重试');
        e.timeout = true;
        throw e;
      }
      if (err && err.name === 'TypeError') {
        var e2 = new Error('网络异常：无法连接云端，请检查网络后重试');
        e2.offline = true;
        throw e2;
      }
      throw err;
    }).then(function (r) {
      return r.text().then(function (t) {
        var data = parseText(t);
        if (!r.ok) {
          var msg = (data && (data.msg || data.message || data.error_description || data.error)) || ('HTTP ' + r.status);
          var err = new Error(msg);
          err.status = r.status; err.data = data;
          throw err;
        }
        return data;
      });
    }).then(function (v) { clear(); return v; }, function (e) { clear(); throw e; });
  }
  function hdrs(extra) {
    var h = { 'apikey': CFG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }
  function authHdrs(token) { return hdrs({ 'Authorization': 'Bearer ' + token }); }

  /* ---------- 会话存取 ---------- */
  function readAuth() {
    try {
      var raw = localStorage.getItem(AUTH_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return null;
  }
  function writeAuth(a) {
    try { if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a)); else localStorage.removeItem(AUTH_KEY); } catch (e) { /* ignore */ }
  }
  function readFamily() {
    try {
      var raw = localStorage.getItem(FAMILY_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return null;
  }
  function writeFamily(f) {
    try { if (f) localStorage.setItem(FAMILY_KEY, JSON.stringify(f)); else localStorage.removeItem(FAMILY_KEY); } catch (e) { /* ignore */ }
  }
  function activeFamily() {
    var f = readFamily(), a = readAuth();
    if (!f || !f.id || !a || (f.userId && a.uid && f.userId !== a.uid)) return null;
    return f;
  }
  function setFamily(f) {
    writeFamily(f || null);
    stopRealtime();
    if (f && isLoggedIn()) startRealtime();
    return f || null;
  }
  function isLoggedIn() {
    var a = readAuth();
    return !!(a && a.access_token && a.email);
  }
  function currentEmail() { var a = readAuth(); return a ? (a.email || '') : ''; }
  function sessionExpiresAt(data) {
    if (data && data.expires_at) return Number(data.expires_at);
    if (data && data.expires_in) return Math.floor(Date.now() / 1000) + Number(data.expires_in);
    return null;
  }
  function rememberUser(a, u) {
    if (!a || !u) return;
    var next = {
      access_token: a.access_token,
      refresh_token: a.refresh_token || '',
      email: u.email || a.email || '',
      uid: u.id || a.uid || '',
      expires_at: a.expires_at || null,
      updated_at: new Date().toISOString()
    };
    writeAuth(next);
  }
  function offlineSession(a) {
    return { offline: true, token: '', email: (a && a.email) || '', user: { id: (a && a.uid) || '' } };
  }
  function isTransientError(err) {
    if (!err) return true;
    if (err.offline || err.timeout) return true;
    if (!err.status) return true;
    return err.status === 429 || err.status >= 500;
  }
  function sessionNeedsRefresh(a) {
    var exp = Number(a && a.expires_at);
    return !!(exp && exp <= (Math.floor(Date.now() / 1000) + 60));
  }

  /* ---------- 认证 ---------- */
  function signUp(email, password) {
    return http(base() + '/auth/v1/signup', {
      method: 'POST', headers: hdrs(),
      body: JSON.stringify({ email: email, password: password })
    }).then(function (data) {
      return { ok: true, data: data };
    });
  }
  function signIn(email, password) {
    return http(base() + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: hdrs(),
      body: JSON.stringify({ email: email, password: password })
    }).then(function (data) {
      if (!data.access_token) throw new Error('登录失败：未返回令牌');
      writeAuth({
        access_token: data.access_token,
        refresh_token: data.refresh_token || '',
        email: (data.user && data.user.email) || email,
        uid: (data.user && data.user.id) || '',
        expires_at: sessionExpiresAt(data),
        updated_at: new Date().toISOString()
      });
      return data;
    });
  }
  function refresh(a) {
    return http(base() + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: hdrs(),
      body: JSON.stringify({ refresh_token: a.refresh_token })
    }).then(function (data) {
      if (!data.access_token) throw new Error('刷新令牌失败');
      writeAuth({
        access_token: data.access_token,
        refresh_token: data.refresh_token || a.refresh_token,
        email: (data.user && data.user.email) || a.email,
        uid: (data.user && data.user.id) || a.uid || '',
        expires_at: sessionExpiresAt(data),
        updated_at: new Date().toISOString()
      });
      return data.access_token;
    });
  }
  function me(token) {
    return http(base() + '/auth/v1/user', { headers: authHdrs(token) });
  }
  /* 返回 {user, token}、{offline:true} 或 null（未登录/失效） */
  function verifySession(a) {
    return me(a.access_token).then(function (u) {
      rememberUser(a, u);
      return { user: u, token: a.access_token, email: u.email || a.email || '' };
    });
  }
  function refreshSession(a) {
    return refresh(a).then(function (tk) {
      var b = readAuth() || a;
      return me(tk).then(function (u) {
        rememberUser(b, u);
        return { user: u, token: tk, email: u.email || b.email || '' };
      });
    });
  }
  function ensureSession() {
    var a = readAuth();
    if (!a || !a.access_token) return Promise.resolve(null);
    var first = (sessionNeedsRefresh(a) && a.refresh_token) ? refreshSession(a) : verifySession(a);
    return first.catch(function (err) {
      if (err && err.status === 401 && a.refresh_token) return refreshSession(a);
      throw err;
    }).catch(function (err) {
      if (isTransientError(err)) return offlineSession(a);
      writeAuth(null);
      return null;
    });
  }
  function validToken() {
    var a = readAuth();
    if (!a || !a.access_token) return Promise.resolve('');
    if (a.expires_at && !sessionNeedsRefresh(a)) return Promise.resolve(a.access_token);
    return ensureSession().then(function (sess) {
      return (sess && !sess.offline && sess.token) ? sess.token : '';
    }).catch(function () { return ''; });
  }  function getAccessToken() { var a = readAuth(); return a ? (a.access_token || '') : ''; }
  function signOut() { stopRealtime(); writeAuth(null); writeFamily(null); return Promise.resolve(); }

  /* ---------- 云数据（表 user_data，RLS 只允许本人读写） ---------- */
  function pull(token, uid) {
    var q = 'user_id=eq.' + encodeURIComponent(uid);
    return http(base() + '/rest/v1/user_data?select=payload,updated_at&' + q, {
      headers: authHdrs(token)
    }).then(function (rows) {
      if (!rows || !rows.length) return null;
      return { payload: rows[0].payload, updatedAt: rows[0].updated_at };
    });
  }
  function push(token, uid, snapshot) {
    var h = authHdrs(token);
    h['Prefer'] = 'resolution=merge-duplicates,return=representation';
    return http(base() + '/rest/v1/user_data?on_conflict=user_id', {
      method: 'POST', headers: h,
      body: JSON.stringify({ user_id: uid, payload: snapshot, updated_at: new Date().toISOString() })
    }).then(function (rows) {
      if (rows && rows[0]) return rows[0].updated_at;
      return new Date().toISOString();
    });
  }

  /* ---------- 家庭共享数据（表 family_data，RLS 仅允许家庭成员访问） ---------- */
  function pullFamily(token, familyId) {
    var q = 'family_id=eq.' + encodeURIComponent(familyId);
    return http(base() + '/rest/v1/family_data?select=payload,updated_at&' + q, {
      headers: authHdrs(token)
    }).then(function (rows) {
      if (!rows || !rows.length) return null;
      return { payload: rows[0].payload, updatedAt: rows[0].updated_at };
    });
  }
  function pushFamily(token, familyId, snapshot, uid) {
    var h = authHdrs(token);
    h['Prefer'] = 'resolution=merge-duplicates,return=representation';
    return http(base() + '/rest/v1/family_data?on_conflict=family_id', {
      method: 'POST', headers: h,
      body: JSON.stringify({ family_id: familyId, payload: snapshot, updated_at: new Date().toISOString(), updated_by: uid })
    }).then(function (rows) {
      if (rows && rows[0]) return rows[0].updated_at;
      return new Date().toISOString();
    });
  }
  function usableSnapshot(snapshot) {
    return !!(snapshot && snapshot.items && snapshot.dietLog);
  }

  function ts(x) { var t = Date.parse(x); return isNaN(t) ? 0 : t; }

  /* ---------- 同步主流程 ----------
     afterLogin=true：若本地是“未改动的初始演示数据”，直接采用云端，避免误覆盖 */
  function syncNow(afterLogin, forceDownload) {
    if (!isReady()) return Promise.resolve({ ok: false, reason: 'noconfig' });
    return ensureSession().then(function (sess) {
      if (!sess) return { ok: false, reason: 'noauth' };
      if (sess.offline) return { ok: false, reason: 'offline' };
      var uid = sess.user.id;
      var fam = activeFamily();
      var scope = fam ? 'family' : 'personal';
      ensureMeta();
      var localDirty = !!DB.meta.dirty;
      var localTime = ts(DB.meta.updatedAt);
      var puller = fam ? function () { return pullFamily(sess.token, fam.id); } : function () { return pull(sess.token, uid); };
      var pusher = fam ? function () { return pushFamily(sess.token, fam.id, DB, uid); } : function () { return push(sess.token, uid, DB); };
      return puller().then(function (row) {
        if (!row || !usableSnapshot(row.payload)) {
          /* 云端还没有有效数据 → 上传本地 */
          return pusher().then(function (serverTime) {
            markSynced(serverTime);
            return { ok: true, action: 'uploaded', uid: uid, scope: scope };
          });
        }
        var cloudTime = ts(row.updatedAt);
        if (forceDownload || (afterLogin && !localDirty)) {
          applyRemoteSnapshot(row.payload);
          return { ok: true, action: 'downloaded', uid: uid, scope: scope };
        }
        if (localTime > cloudTime) {
          return pusher().then(function (serverTime) {
            markSynced(serverTime);
            return { ok: true, action: 'uploaded', uid: uid, scope: scope };
          });
        }
        if (cloudTime > localTime) {
          applyRemoteSnapshot(row.payload);
          return { ok: true, action: 'downloaded', uid: uid, scope: scope };
        }
        return { ok: true, action: 'insync', uid: uid, scope: scope };
      });
    });
  }

  /* 本地每次保存后防抖自动上传 */
  function scheduleSync() {
    if (!isReady() || !isLoggedIn()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      syncNow(false).catch(function (e) { console.warn('云同步失败：', e && e.message); });
    }, DEBOUNCE_MS);
  }

  /* =======================================================
     实时同步：Supabase Realtime（WebSocket）+ 轮询兜底
     ======================================================= */
  var ws = null, wsRef = 0, wsState = 'idle';   /* idle | connecting | connected | fallback */
  var wsUid = null, wsToken = null, wsFamilyId = null;
  var hbTimer = null, reconnectTimer = null, pollTimer = null;

  function status() { return wsState; }

  function realtimeUrl() {
    return base().replace(/^https:/, 'wss:') + '/realtime/v1/websocket?apikey=' +
      encodeURIComponent(CFG.SUPABASE_ANON_KEY) + '&vsn=1.0.0';
  }
  function wsSend(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

  function startRealtime() {
    if (!isReady() || !isLoggedIn()) return;
    if (typeof WebSocket === 'undefined') { startFallback('浏览器不支持 WebSocket'); return; }
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    wsState = 'connecting';
    ensureSession().then(function (sess) {
      if (!sess) { wsState = 'idle'; return; }
      if (sess.offline) { startFallback('云端暂不可达'); return; }
      var fam = activeFamily();
      wsUid = sess.user.id; wsToken = sess.token; wsFamilyId = fam ? fam.id : null;
      try { ws = new WebSocket(realtimeUrl()); } catch (e) { startFallback(e.message); return; }
      ws.onopen = function () {
        wsRef++;
        var table = wsFamilyId ? 'family_data' : 'user_data';
        var filter = wsFamilyId ? ('family_id=eq.' + wsFamilyId) : ('user_id=eq.' + wsUid);
        wsSend({
          topic: 'realtime:public:' + table,
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { ack: false, self: false },
              presence: { key: wsFamilyId || wsUid },
              postgres_changes: [{ event: '*', schema: 'public', table: table, filter: filter }]
            },
            access_token: wsToken
          },
          ref: String(wsRef)
        });
        if (hbTimer) clearInterval(hbTimer);
        hbTimer = setInterval(function () {
          wsRef++;
          wsSend({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(wsRef) });
        }, 25000);
      };
      ws.onmessage = function (ev) {
        var msg = null;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.event === 'phx_reply' && msg.payload && msg.payload.status === 'ok') {
          wsState = 'connected'; stopPolling();
          if (typeof render === 'function' && currentView() === 'profile') render();
          return;
        }
        if (msg.event === 'phx_error' || msg.event === 'phx_close') { onWsDown(); return; }
        if (msg.event === 'postgres_changes') { handleChange(msg.payload); return; }
      };
      ws.onclose = function () { onWsDown(); };
      ws.onerror = function () { /* onclose 会接手 */ };
    }).catch(function () { startFallback('会话校验失败'); });
  }

  function onWsDown() {
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
    ws = null;
    if (!isLoggedIn()) { wsState = 'idle'; return; }
    startFallback('连接断开');
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(function () { wsState = 'idle'; startRealtime(); }, 8000);
  }

  function stopRealtime() {
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    stopPolling();
    if (ws) { try { ws.close(); } catch (e) { } ws = null; }
    wsState = 'idle'; wsUid = null; wsToken = null; wsFamilyId = null;
  }

  /* 轮询兜底：WebSocket 不可用时每 30 秒拉取一次 */
  function startFallback(reason) {
    wsState = 'fallback';
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      if (!isLoggedIn()) { stopPolling(); return; }
      syncNow(false).catch(function () { });
    }, 30000);
    if (typeof render === 'function' && currentView() === 'profile') render();
  }
  function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  /* 收到别的设备写入 → 实时应用到本机 */
  function handleChange(payload) {
    var rec = payload && payload.data && payload.data.record;
    if (!rec || !rec.payload) return;
    var fam = activeFamily();
    if (fam) {
      if (!rec.family_id || rec.family_id !== fam.id) return;
    } else if (!rec.user_id || rec.user_id !== wsUid) {
      return;
    }
    ensureMeta();
    var incoming = ts(rec.updated_at);
    var local = ts(DB.meta.updatedAt);
    if (incoming <= local) return;               /* 不是更新的版本，忽略 */
    if (DB.meta.dirty) {                          /* 本机有未同步改动：不覆盖，提示用户 */
      if (typeof toast === 'function') toast('其他设备有更新，点“🔄 立即同步”获取');
      return;
    }
    applyRemoteSnapshot(rec.payload);
    if (typeof toast === 'function') toast('已实时同步其他设备的最新数据');
  }

  return {
    isReady: isReady,
    isLoggedIn: isLoggedIn,
    currentEmail: currentEmail,
    getAccessToken: getAccessToken,
    validToken: validToken,
    ensureSession: ensureSession,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    getFamily: activeFamily,
    setFamily: setFamily,
    syncNow: syncNow,
    scheduleSync: scheduleSync,
    startRealtime: startRealtime,
    stopRealtime: stopRealtime,
    realtimeStatus: status
  };
})();

/* 页面启动自动同步（确保 Cloud 已就绪后触发） */
if (typeof cloudAuto === 'function') { cloudAuto(); }


