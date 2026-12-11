/* =========================================================
   智物精管 web 演示原型 —— 核心逻辑（第 1 部分）
   依赖 js/mock.js（window.MOCK）
   ========================================================= */
var KEY = 'zhiwu_v1';
var DB = loadDB();

/* ---------- 工具 ---------- */
function $(s) { return document.querySelector(s); }
function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
function uid() { return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function todayISO() { return MOCK.iso(new Date()); }
function daysUntil(dateISO) {
  if (!dateISO) return null;
  var t0 = new Date(); t0.setHours(0, 0, 0, 0);
  var d = new Date(dateISO + 'T00:00:00');
  return Math.round((d - t0) / 86400000);
}
function fmt(days) {
  if (days === null || days === undefined) return '';
  if (days < 0) return '已过期 ' + Math.abs(days) + ' 天';
  if (days === 0) return '今天到期';
  return '剩 ' + days + ' 天';
}
function fallbackIcon(item) {
  if (item.icon) return item.icon;
  var map = { '数码': '🔌', '文具': '🖊️', '药品': '💊', '食品': '🥫', '日用品': '🧴', '工具': '🪛', '衣物': '👕', '证件票据': '🪪', '运动户外': '🏸', '小家电': '💨', '其他': '📦' };
  return map[item.category] || '📦';
}

/* ---------- 数据存储 ---------- */
var applyingRemote = false;
function deviceId() {
  try {
    var k = 'zhiwu_device';
    var v = localStorage.getItem(k);
    if (!v) { v = 'dev-' + Math.random().toString(36).slice(2, 10); localStorage.setItem(k, v); }
    return v;
  } catch (e) { return 'dev-anon'; }
}
function nowUTC() { return new Date().toISOString(); }

/* ---------- 视觉记忆事件 ---------- */
function ensureMemoryData() {
  if (!Array.isArray(DB.memoryEvents)) DB.memoryEvents = [];
  var known = {};
  DB.memoryEvents.forEach(function (e) { if (e && e.itemId) known[e.itemId] = true; });
  DB.items.forEach(function (item, idx) {
    if (known[item.id]) return;
    var day = item.createdAt || todayISO();
    var hour = String(9 + (idx % 8)).padStart(2, '0');
    DB.memoryEvents.push({
      id: 'mem-' + (item.id || idx),
      itemId: item.id,
      itemName: item.name || '未命名物品',
      type: 'created',
      location: item.location || '',
      detail: '首次记录到家庭视觉记忆',
      at: day + 'T' + hour + ':00:00'
    });
  });
  if (DB.memoryEvents.length > 400) DB.memoryEvents = DB.memoryEvents.slice(-400);
}
function recordMemoryEvent(item, type, detail, location) {
  if (!item) return;
  ensureMemoryData();
  DB.memoryEvents.unshift({
    id: uid(),
    itemId: item.id,
    itemName: item.name || '未命名物品',
    type: type || 'updated',
    location: location === undefined ? (item.location || '') : location,
    detail: detail || '',
    at: nowUTC()
  });
  if (DB.memoryEvents.length > 400) DB.memoryEvents.length = 400;
}
function ensureMeta() {
  if (!DB.meta) DB.meta = {};
  if (!DB.meta.deviceId) DB.meta.deviceId = deviceId();
  if (!DB.meta.updatedAt) DB.meta.updatedAt = nowUTC();
  if (DB.meta.dirty === undefined) DB.meta.dirty = false;
}
function loadDB() {
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var d = JSON.parse(raw);
      if (d && d.items && d.dietLog) { if (!d.meta) d.meta = {}; return d; }
    }
  } catch (e) { /* file:// 下可能不可用，退回内存 */ }
  var s = MOCK.seed();
  if (!s.meta) s.meta = {};
  s.meta.deviceId = deviceId();
  s.meta.updatedAt = nowUTC();
  s.meta.dirty = false;
  return s;
}
function saveDB(skipRemote) {
  ensureMeta();
  if (!applyingRemote) { DB.meta.updatedAt = nowUTC(); DB.meta.dirty = true; }
  try { localStorage.setItem(KEY, JSON.stringify(DB)); }
  catch (e) { /* 忽略配额/隐私模式错误 */ }
  if (!skipRemote && !applyingRemote && typeof Cloud !== 'undefined' && Cloud.isReady && Cloud.isReady() && Cloud.isLoggedIn()) {
    Cloud.scheduleSync();
  }
}
/* 云同步成功后：记录服务端时间，标记为已同步（不再触发上传） */
function markSynced(serverTime) {
  applyingRemote = true;
  ensureMeta();
  DB.meta.updatedAt = serverTime || nowUTC();
  DB.meta.dirty = false;
  saveDB(true);
  applyingRemote = false;
}
/* 拉取云端快照并应用到本地 */
function applyRemoteSnapshot(snap) {
  applyingRemote = true;
  DB = snap;
  ensureMeta();
  ensureMemoryData();
  DB.meta.dirty = false;
  saveDB(true);
  applyingRemote = false;
  render();
}

/* ---------- 数据辅助 ---------- */
function activeItems() { return DB.items.filter(function (i) { return i.status !== 'done'; }); }
function expiringItems() {
  return activeItems().filter(function (i) { return i.expireDate; });
}
function getMeals(dateISO) {
  if (!DB.dietLog[dateISO]) DB.dietLog[dateISO] = { breakfast: [], lunch: [], dinner: [], snack: [] };
  return DB.dietLog[dateISO];
}
function sumKcal(arr) { return arr.reduce(function (s, x) { return s + (Number(x.kcal) || 0); }, 0); }
function sumNut(arr, k) { return arr.reduce(function (s, x) { return s + (Number(x[k]) || 0); }, 0); }
function allTodayMeals() {
  var m = getMeals(todayISO());
  return m.breakfast.concat(m.lunch, m.dinner, m.snack);
}
function expiryLevel(days) {
  if (days === null) return null;
  if (days < 0) return { key: 'expired', label: '已过期', cls: 'red', sort: 0 };
  if (days <= 7) return { key: 'soon7', label: '7 天内到期', cls: 'orange', sort: 1 };
  if (days <= 30) return { key: 'soon30', label: '30 天内到期', cls: 'amber', sort: 2 };
  return { key: 'normal', label: '正常', cls: 'green', sort: 3 };
}
function daysChip(days) {
  var lv = expiryLevel(days);
  if (!lv) return '';
  return '<span class="days ' + lv.cls + '">' + fmt(days) + '</span>';
}
function computeTarget(p) {
  var w = Number(p.weight) || 60, h = Number(p.height) || 170, a = Number(p.age) || 22;
  var bmr = p.gender === '女' ? 10 * w + 6.25 * h - 5 * a - 161 : 10 * w + 6.25 * h - 5 * a + 5;
  var tdee = Math.round(bmr * (Number(p.activity) || 1.4));
  var adj = p.goal === '减脂' ? -300 : (p.goal === '增肌' ? 200 : 0);
  var target = Math.max(1200, tdee + adj);
  return { bmr: Math.round(bmr), tdee: tdee, target: target };
}
function listLocations() {
  var set = {};
  DB.items.forEach(function (i) { if (i.location) set[i.location] = 1; });
  var base = ['书桌抽屉', '客厅电视柜·第2层', '卧室床头柜', '冰箱·冷藏层', '厨房橱柜', '药箱', '玄关柜'];
  base.forEach(function (x) { if (!set[x]) set[x] = 1; });
  return Object.keys(set);
}

/* ---------- 导航 / 路由 ---------- */
function go(view) {
  if (('#' + view) === location.hash) { render(); }
  else { location.hash = view; }
}
function currentView() {
  return (location.hash || '#home').replace('#', '') || 'home';
}
function render() {
  ensureMemoryData();
  var v = currentView();
  var elder = document.documentElement.classList.contains('elder-mode');
  var map = {
    home: renderHome,
    items: renderItems,
    memory: elder && typeof renderElderVoiceHome === 'function' ? renderElderVoiceHome : renderMemory,
    expiry: renderExpiry,
    diet: renderDiet,
    profile: elder && typeof renderElderProfile === 'function' ? renderElderProfile : renderProfile
  };
  (map[v] || renderHome)();
  $$('#mainnav .nav-item').forEach(function (b) {
    b.classList.toggle('active', b.getAttribute('data-view') === v);
  });
  updateExpiryBadge();
  window.scrollTo(0, 0);
}

/* 底部导航角标：临期(<=7天+过期) 数量 */
function updateExpiryBadge() {
  var n = countUrgent();
  var nav = $('#mainnav .nav-item[data-view="expiry"] .nav-icon');
  if (!nav) return;
  nav.setAttribute('data-badge', n > 0 ? String(n) : '');
}
function countUrgent() {
  return expiringItems().filter(function (i) {
    var d = daysUntil(i.expireDate);
    return d !== null && d <= 7;
  }).length;
}
function statCounts() {
  return {
    items: activeItems().length,
    urgent: countUrgent(),
    expired: expiringItems().filter(function (i) { return daysUntil(i.expireDate) < 0; }).length,
    kcal: sumKcal(allTodayMeals()),
    target: (DB.profile && DB.profile.targetKcal) || 1800
  };
}

/* ---------- 首页视图 ---------- */
function renderHome() {
  var st = statCounts();
  var exp = expiringItems().slice().sort(function (a, b) {
    return (daysUntil(a.expireDate) || 0) - (daysUntil(b.expireDate) || 0);
  }).filter(function (i) { return daysUntil(i.expireDate) <= 30; }).slice(0, 3);
  var recent = activeItems().slice().sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); }).slice(0, 3);

  var html = '<div class="home-dashboard">';
  html += '<section class="hero-capture" onclick="openCapture()" aria-label="拍照归档物品、保质期或饮食">';
  html += '  <div class="hero-copy">';
  html += '    <div class="hero-kicker">家庭视觉记忆</div>';
  html += '    <h2 class="t1">拍一下，记住东西放在哪</h2>';
  html += '    <p class="t2">物品 / 保质期 / 饮食</p>';
  html += '    <div class="hero-actions"><span class="hero-cta"><span data-icon="camera"></span>开始拍照</span><span class="hero-note">支持相册导入</span></div>';
  html += '  </div>';
  html += '  <div class="capture-preview" aria-hidden="true">';
  html += '    <div class="capture-preview-head"><span>最近归档</span><span class="capture-status"><i></i>可取景</span></div>';
  html += '    <div class="capture-scene">';
  if (recent.length === 0) {
    html += '      <div class="capture-empty">等待第一件物品</div>';
  } else {
    html += '      <div class="preview-grid">';
    recent.forEach(function (i) {
      html += '        <div class="preview-item"><span class="preview-icon">' + fallbackIcon(i) + '</span><span class="preview-name">' + esc(i.name) + '</span><small>' + esc(i.location || '未设置位置') + '</small></div>';
    });
    html += '      </div>';
  }
  html += '    </div>';
  html += '    <div class="capture-corner capture-corner-tl"></div><div class="capture-corner capture-corner-tr"></div>';
  html += '    <div class="capture-corner capture-corner-bl"></div><div class="capture-corner capture-corner-br"></div>';
  html += '  </div>';
  html += '</section>';

  html += '<section class="stat-grid" aria-label="家庭数据概览">';
  html += '  <div class="stat"><div class="num">' + st.items + '</div><div class="lbl">物品总数</div></div>';
  html += '  <div class="stat"><div class="num ' + (st.urgent > 0 ? 'warn' : '') + '">' + st.urgent + '</div><div class="lbl">临期或过期</div></div>';
  html += '  <div class="stat"><div class="num">' + st.kcal + '</div><div class="lbl">今日摄入 kcal</div></div>';
  html += '</section>';

  if (typeof renderProactiveAdviceCard === 'function') html += renderProactiveAdviceCard();

  html += '<section class="memory-callout" onclick="go(\'memory\')">';
  html += '  <div class="memory-callout-icon" data-icon="scan" aria-hidden="true"></div>';
  html += '  <div class="memory-callout-body"><div class="title">视忆</div></div>';
  html += '  <div class="memory-callout-arrow" data-icon="arrow-right" aria-hidden="true"></div>';
  html += '</section>';

  html += '<section class="card home-card home-expiry"><div class="card-head"><h2>临期提醒</h2><button class="text-link" onclick="go(\'expiry\')">查看全部</button></div>';
  if (exp.length === 0) {
    html += '<div class="empty-inline">暂无临期物品</div>';
  } else {
    html += '<div class="compact-list">';
    exp.forEach(function (i) {
      var d = daysUntil(i.expireDate);
      html += '<div class="expiry-row">';
      html += '  <div class="pic">' + fallbackIcon(i) + '</div>';
      html += '  <div class="meta"><div class="name">' + esc(i.name) + '</div><div class="sub">' + esc(i.location || '') + (i.storage ? ' · ' + esc(i.storage) : '') + '</div></div>';
      html += '  <div class="right">' + daysChip(d) + '</div>';
      html += '</div>';
    });
    html += '</div>';
  }
  html += '</section>';

  html += '<section class="card home-card home-recent"><div class="card-head"><h2>最近归档</h2><button class="text-link" onclick="go(\'items\')">物品库</button></div>';
  if (recent.length === 0) {
    html += '<div class="empty-inline">还没有物品，从上方拍照开始</div>';
  } else {
    html += '<div class="compact-list">';
    recent.forEach(function (i) {
      html += '<div class="expiry-row" onclick="openItemDetail(\'' + i.id + '\')">';
      html += '  <div class="pic">' + fallbackIcon(i) + '</div>';
      html += '  <div class="meta"><div class="name">' + esc(i.name) + '</div><div class="sub"><span data-icon="pin"></span>' + esc(i.location || '未设置位置') + '</div></div>';
      html += '  <div class="right"><span class="tag cat">' + esc(i.category || '其他') + '</span></div>';
      html += '</div>';
    });
    html += '</div>';
  }
  html += '</section>';

  html += '<section class="card home-card home-diet"><div class="card-head"><h2>今日饮食</h2><button class="text-link" onclick="go(\'diet\')">查看详情</button></div>';
  var pct = Math.min(100, Math.round(st.kcal / st.target * 100));
  html += '<div class="diet-summary"><span>目标 ' + st.target + ' kcal</span><strong>' + (st.kcal > st.target ? '已超出目标' : '完成 ' + pct + '%') + '</strong></div>';
  html += '<div class="kcal-progress"><i style="width:' + pct + '%" class="' + (st.kcal > st.target ? 'over' : '') + '"></i></div>';
  html += '<div class="diet-foot"><span>' + st.kcal + ' kcal</span><span>' + Math.max(0, st.target - st.kcal) + ' kcal 可用</span></div>';
  html += '</section>';
  html += '</div>';

  $('#view').innerHTML = html;
}
/* =========================================================
   第 2 部分：物品库 / 保质期 视图与操作
   ========================================================= */
var CATS = ['数码', '文具', '药品', '食品', '日用品', '工具', '厨具', '衣物', '证件票据', '运动户外', '小家电', '其他'];
var itemQ = '';
var itemCat = '全部';
var itemComposing = false;
var itemSelectMode = false;
var itemSelected = {};
var expirySelectMode = false;
var expirySelected = {};

function catSelect(sel, cur) {
  var s = '<option value="">请选择</option>';
  CATS.forEach(function (c) { s += '<option value="' + c + '"' + (c === cur ? ' selected' : '') + '>' + c + '</option>'; });
  return '<select id="' + sel + '">' + s + '</select>';
}

/* ---------- 物品库视图 ---------- */
function renderItems() {
  var list = filteredItems();
  var cats = ['全部'];
  activeItems().forEach(function (i) { if (cats.indexOf(i.category) < 0) cats.push(i.category); });

  var html = '<div class="card" style="padding:12px">';
  html += '<div class="searchbar"><input id="itemSearch" placeholder="搜索名称、位置或分类" value="' + esc(itemQ) + '" oncompositionstart="itemSearchComposition(true)" oncompositionend="itemSearchComposition(false, this.value)" oninput="itemSearch(this.value)" /></div>';
  html += '<div class="chips">';
  cats.forEach(function (c) {
    html += '<button class="chip' + (c === itemCat ? ' active' : '') + '" onclick="itemCatFilter(\'' + c + '\')">' + esc(c) + '</button>';
  });
  html += '</div>';
  html += '<div class="item-action-row">';
  html += '<button class="btn btn-primary" onclick="openItemForm(null)">＋ 手动添加物品</button>';
  html += '<button class="btn ' + (itemSelectMode ? 'btn-danger' : 'btn-ghost') + '" onclick="toggleItemBatchMode()">' + (itemSelectMode ? '× 退出批量' : '☑️ 批量管理') + '</button>';
  html += '</div>';
  html += '<div id="batchBar">' + batchToolbarHTML() + '</div>';
  html += '</div>';
  html += '<div id="itemResults">' + itemResultsHTML(list) + '</div>';
  $('#view').innerHTML = html;
}

function itemResultsHTML(list) {
  var html = '';
  if (list.length === 0) {
    html += '<div class="empty"><div class="ic">📭</div><p>没有找到相关物品</p></div>';
  } else {
    html += '<div class="item-grid">';
    list.forEach(function (i) { html += itemCardHTML(i); });
    html += '</div>';
  }
  return html;
}

function filteredItems() {
  var list = activeItems().slice();
  var kw = itemQ.trim().toLowerCase();
  if (kw) {
    list = list.filter(function (i) {
      return (i.name || '').toLowerCase().indexOf(kw) >= 0 ||
        (i.location || '').toLowerCase().indexOf(kw) >= 0 ||
        (i.category || '').toLowerCase().indexOf(kw) >= 0 ||
        (i.note || '').toLowerCase().indexOf(kw) >= 0;
    });
  }
  if (itemCat !== '全部') list = list.filter(function (i) { return (i.category || '其他') === itemCat; });
  list.sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
  return list;
}

function renderItemResults() {
  var box = $('#itemResults');
  if (!box) { renderItems(); return; }
  box.innerHTML = itemResultsHTML(filteredItems());
  var bar = $('#batchBar');
  if (bar) bar.innerHTML = batchToolbarHTML();
}

function itemSearch(v) {
  itemQ = v;
  /* 中文输入法组合期间不刷新列表，避免输入框和候选词被重建 */
  if (!itemComposing) renderItemResults();
}
function itemSearchComposition(active, v) {
  itemComposing = !!active;
  if (!itemComposing && typeof v === 'string') {
    itemQ = v;
    renderItemResults();
  }
}
function itemCatFilter(c) { itemCat = c; renderItems(); }

function itemSelectedCount() {
  var count = 0;
  activeItems().forEach(function (i) { if (itemSelected[i.id]) count++; });
  return count;
}
function batchToolbarHTML() {
  if (!itemSelectMode) return '';
  var visible = filteredItems();
  var selectedVisible = visible.filter(function (i) { return !!itemSelected[i.id]; }).length;
  var allVisible = visible.length > 0 && selectedVisible === visible.length;
  var count = itemSelectedCount();
  var html = '<div class="batch-toolbar">';
  html += '<div class="batch-count">已选 <b>' + count + '</b> 件</div>';
  html += '<div class="batch-actions">';
  html += '<button class="btn btn-sm btn-ghost" onclick="toggleSelectAllItems()">' + (allVisible ? '取消全选' : '全选当前') + '</button>';
  html += '<button class="btn btn-sm btn-danger" onclick="deleteSelectedItems()"' + (count ? '' : ' disabled') + '>🗑 删除所选</button>';
  html += '</div></div>';
  return html;
}
function toggleItemBatchMode() {
  itemSelectMode = !itemSelectMode;
  itemSelected = {};
  renderItems();
}
function toggleItemSelect(id) {
  if (!itemSelectMode) return;
  if (itemSelected[id]) delete itemSelected[id];
  else itemSelected[id] = true;
  renderItemResults();
}
function toggleSelectAllItems() {
  var visible = filteredItems();
  var allVisible = visible.length > 0 && visible.every(function (i) { return !!itemSelected[i.id]; });
  visible.forEach(function (i) {
    if (allVisible) delete itemSelected[i.id];
    else itemSelected[i.id] = true;
  });
  renderItemResults();
}
function deleteSelectedItems() {
  var ids = Object.keys(itemSelected).filter(function (id) {
    return DB.items.some(function (i) { return i.id === id && i.status !== 'done'; });
  });
  if (!ids.length) { toast('请先选择要删除的物品'); return; }
  if (!window.confirm('确定批量删除 ' + ids.length + ' 件物品？此操作不可恢复。')) return;
  var removed = [];
  DB.items.forEach(function (item) {
    if (ids.indexOf(item.id) >= 0) {
      removed.push(item);
      recordMemoryEvent(item, 'deleted', '通过批量管理删除');
    }
  });
  DB.items = DB.items.filter(function (item) { return ids.indexOf(item.id) < 0; });
  itemSelected = {};
  itemSelectMode = false;
  saveDB();
  renderItems();
  toast('已批量删除 ' + removed.length + ' 件物品');
}

function expirySelectedItems() {
  return expiringItems().filter(function (i) { return !!expirySelected[i.id]; });
}
function expiryBatchToolbarHTML() {
  if (!expirySelectMode) return '';
  var count = expirySelectedItems().length;
  var all = expiringItems();
  var allSelected = all.length > 0 && all.every(function (i) { return !!expirySelected[i.id]; });
  var html = '<div class="batch-toolbar expiry-batch-toolbar">';
  html += '<div class="batch-count">已选 <b>' + count + '</b> 件</div>';
  html += '<div class="batch-actions">';
  html += '<button class="btn btn-sm btn-ghost" onclick="toggleSelectAllExpiry()">' + (allSelected ? '取消全选' : '全选全部') + '</button>';
  html += '<button class="btn btn-sm btn-primary" onclick="applyExpiryBatch(\'complete\')"' + (count ? '' : ' disabled') + '>✅ 完成</button>';
  html += '<button class="btn btn-sm btn-danger" onclick="applyExpiryBatch(\'discard\')"' + (count ? '' : ' disabled') + '>🗑 丢弃</button>';
  html += '<button class="btn btn-sm btn-danger" onclick="applyExpiryBatch(\'delete\')"' + (count ? '' : ' disabled') + '>删除</button>';
  html += '</div></div>';
  return html;
}
function toggleExpiryBatchMode() {
  expirySelectMode = !expirySelectMode;
  expirySelected = {};
  renderExpiry();
}
function toggleExpirySelect(id) {
  if (!expirySelectMode) return;
  if (expirySelected[id]) delete expirySelected[id];
  else expirySelected[id] = true;
  renderExpiry();
}
function toggleSelectAllExpiry() {
  var all = expiringItems();
  var allSelected = all.length > 0 && all.every(function (i) { return !!expirySelected[i.id]; });
  all.forEach(function (i) {
    if (allSelected) delete expirySelected[i.id];
    else expirySelected[i.id] = true;
  });
  renderExpiry();
}
function applyExpiryBatch(act) {
  var items = expirySelectedItems();
  if (!items.length) { toast('请先选择物品'); return; }
  var actionText = act === 'delete' ? '永久删除' : (act === 'discard' ? '标记为已丢弃' : '标记为已食用/已用完');
  if (!window.confirm('确定将选中的 ' + items.length + ' 件物品' + actionText + '？')) return;
  var ids = items.map(function (i) { return i.id; });
  if (act === 'delete') {
    items.forEach(function (item) { recordMemoryEvent(item, 'deleted', '通过保质期批量管理删除'); });
    DB.items = DB.items.filter(function (item) { return ids.indexOf(item.id) < 0; });
  } else {
    items.forEach(function (item) {
      item.status = 'done';
      if (act === 'complete') {
        item.doneNote = item.kind === 'medicine' ? '已用完' : '已食用';
        recordMemoryEvent(item, item.kind === 'medicine' ? 'used' : 'consumed', '通过保质期批量管理完成');
      } else {
        item.doneNote = '已丢弃';
        recordMemoryEvent(item, 'discarded', '通过保质期批量管理丢弃');
      }
    });
  }
  expirySelected = {};
  expirySelectMode = false;
  saveDB();
  renderExpiry();
  toast('已处理 ' + items.length + ' 件物品');
}
function itemCardHTML(i) {
  var d = i.expireDate ? daysUntil(i.expireDate) : null;
  var selected = !!itemSelected[i.id];
  var action = itemSelectMode ? "toggleItemSelect('" + i.id + "')" : "openItemDetail('" + i.id + "')";
  var h = '<div class="item-card' + (itemSelectMode ? ' batch-mode' : '') + (selected ? ' selected' : '') + '" onclick="' + action + '">';
  if (itemSelectMode) {
    h += '<button class="batch-check" aria-label="选择 ' + esc(i.name) + '" aria-pressed="' + (selected ? 'true' : 'false') + '" onclick="event.stopPropagation();toggleItemSelect(\'' + i.id + '\')">' + (selected ? '✓' : '') + '</button>';
  }
  h += '<div class="pic">' + fallbackIcon(i) + '</div>';
  h += '<div class="meta">';
  h += '<div class="name">' + esc(i.name) + '</div>';
  h += '<div class="sub">📍 ' + esc(i.location || '未设置位置') + (i.count > 1 ? ' · ×' + i.count : '') + '</div>';
  h += '<div class="foot">';
  h += '<span class="tag cat">' + esc(i.category || '其他') + '</span>';
  if (i.kind === 'food') h += '<span class="tag">食品</span>';
  if (i.kind === 'medicine') h += '<span class="tag">药品</span>';
  if (d !== null) h += daysChip(d);
  h += '</div></div></div>';
  return h;
}

/* ---------- 保质期视图 ---------- */
function expiryGroups() {
  var g = { expired: [], soon7: [], soon30: [], normal: [] };
  expiringItems().forEach(function (i) {
    var d = daysUntil(i.expireDate);
    var lv = expiryLevel(d);
    if (lv) g[lv.key].push(i);
  });
  var cmp = function (a, b) { return (daysUntil(a.expireDate) || 0) - (daysUntil(b.expireDate) || 0); };
  g.expired.sort(cmp); g.soon7.sort(cmp); g.soon30.sort(cmp); g.normal.sort(cmp);
  return g;
}

function renderExpiry() {
  var g = expiryGroups();
  var urgentCount = g.expired.length + g.soon7.length;
  var html = '<div class="card reminder-card" style="padding:12px">';
  html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">';
  html += '<div><b style="font-size:16px">⏰ 保质期提醒</b><div class="muted">临期分级 · 及时处理不浪费</div></div>';
  html += '<div class="reminder-toolbar">';
  html += '<button class="btn btn-primary btn-sm" onclick="openCapture(\'expiry\')">📷 扫描包装</button>';
  html += '<button class="btn btn-ghost btn-sm" onclick="enableExpiryNotifications()">🔔 系统通知</button>';
  html += '<button class="btn btn-ghost btn-sm" onclick="openCalendarReminderModal()">📅 日历提醒</button>';
  html += '<button class="btn ' + (expirySelectMode ? 'btn-danger' : 'btn-ghost') + ' btn-sm" onclick="toggleExpiryBatchMode()">' + (expirySelectMode ? '× 退出批量' : '☑️ 批量管理') + '</button>';
  html += '</div></div>';
  html += '<div id="expiryBatchBar">' + expiryBatchToolbarHTML() + '</div>';
  html += '<div class="reminder-summary"><span>已过期 <b class="warn">' + g.expired.length + '</b></span><span>7 天内到期 <b>' + g.soon7.length + '</b></span><span>共 ' + (urgentCount + g.soon30.length + g.normal.length) + ' 件</span></div>';
  html += reminderStatusHTML();
  html += '</div>';

  var groups = [
    { key: 'expired', title: '已过期', dot: 'red' },
    { key: 'soon7', title: '7 天内到期', dot: 'orange' },
    { key: 'soon30', title: '30 天内到期', dot: 'amber' },
    { key: 'normal', title: '正常（>30 天）', dot: 'green' }
  ];
  var total = g.expired.length + g.soon7.length + g.soon30.length + g.normal.length;
  if (total === 0) {
    html += '<div class="empty"><div class="ic">🎉</div><p>还没有食品/药品记录，点“扫描包装”拍一个吧</p></div>';
  } else {
    groups.forEach(function (gr) {
      var arr = g[gr.key];
      if (arr.length === 0) return;
      html += '<div class="group-title"><span class="dot ' + gr.dot + '"></span>' + gr.title + '<span class="cnt">' + arr.length + ' 件</span></div>';
      arr.forEach(function (i) {
        var d = daysUntil(i.expireDate);
        var isFood = i.kind !== 'medicine';
        var selected = !!expirySelected[i.id];
        html += '<div class="card expiry-card' + (expirySelectMode ? ' batch-mode' : '') + (selected ? ' selected' : '') + '"' + (expirySelectMode ? ' onclick="toggleExpirySelect(\'' + i.id + '\')"' : '') + '>';
        if (expirySelectMode) {
          html += '<button class="batch-check" aria-label="选择 ' + esc(i.name) + '" aria-pressed="' + (selected ? 'true' : 'false') + '" onclick="event.stopPropagation();toggleExpirySelect(\'' + i.id + '\')">' + (selected ? '✓' : '') + '</button>';
        }
        html += '<div class="expiry-row">';
        html += '<div class="pic">' + fallbackIcon(i) + '</div>';
        html += '<div class="meta"><div class="name">' + esc(i.name) + (i.count > 1 ? ' <span class="muted">×' + i.count + '</span>' : '') + '</div>';
        html += '<div class="sub">📍 ' + esc(i.location || '') + (i.storage ? ' · ' + esc(i.storage) : '') + '</div></div>';
        html += '<div class="right">' + daysChip(d) + '<div class="muted" style="margin-top:2px">' + esc(i.expireDate) + '</div></div>';
        html += '</div>';
        if (!expirySelectMode) {
          html += '<div class="actions">';
          html += '<button class="btn btn-sm btn-primary" onclick="expireAction(\'' + i.id + '\',\'' + (isFood ? 'eat' : 'use') + '\')">' + (isFood ? '✅ 已食用' : '✅ 已用完') + '</button>';
          html += '<button class="btn btn-sm btn-danger" onclick="expireAction(\'' + i.id + '\',\'discard\')">🗑 已丢弃</button>';
          html += '<button class="btn btn-sm btn-ghost" onclick="openItemDetail(\'' + i.id + '\')">✎ 编辑</button>';
          html += '<button class="btn btn-sm btn-ghost" onclick="downloadExpiryCalendar(\'all\',\'' + i.id + '\')">📅 日历</button>';
          if (isFood) html += '<button class="btn btn-sm btn-ghost" onclick="advisorRunAction(\'recipe\',\'' + i.id + '\')">🍳 食谱</button>';
          else html += '<button class="btn btn-sm btn-ghost" onclick="advisorRunAction(\'medicine\',\'' + i.id + '\')">💊 核对</button>';
          html += '</div>';
        }
        html += '</div>';
      });
    });
  }
  $('#view').innerHTML = html;
}

/* 处理临期：食用/用完/丢弃 -> 状态置 done */
function expireAction(id, act) {
  var item = null;
  DB.items.forEach(function (i) { if (i.id === id) item = i; });
  if (!item) return;
  if (act === 'eat' || act === 'use') {
    item.status = 'done';
    item.doneNote = act === 'eat' ? '已食用' : '已用完';
    recordMemoryEvent(item, act === 'eat' ? 'consumed' : 'used', act === 'eat' ? '标记为已食用' : '标记为已用完');
  } else {
    item.status = 'done';
    item.doneNote = '已丢弃';
    recordMemoryEvent(item, 'discarded', '标记为已丢弃');
  }
  saveDB();
  render();
  toast('已处理：' + item.name);
}

/* =========================================================
   第 3 部分：模态框 / Toast / 物品表单
   ========================================================= */
function openModal(html, center) {
  var mask = document.createElement('div');
  mask.className = 'modal-mask' + (center ? ' center' : '');
  mask.innerHTML = '<div class="modal">' + html + '</div>';
  mask.addEventListener('click', function (e) { if (e.target === mask) closeModal(); });
  var root = $('#modal-root');
  root.innerHTML = '';
  root.appendChild(mask);
}
function closeModal() {
  if (typeof window.__onModalClose === 'function') {
    var hook = window.__onModalClose;
    window.__onModalClose = null;
    try { hook(); } catch (e) { /* ignore */ }
  }
  $('#modal-root').innerHTML = '';
}
function modalHead(title) {
  return '<div class="modal-head"><h2>' + title + '</h2><button class="modal-close" onclick="closeModal()">×</button></div>';
}
function toast(msg) {
  var old = $('.toast'); if (old) old.remove();
  var t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(function () { t.remove(); }, 2200);
}

/* ---------- 物品 新建/编辑 表单 ---------- */
function openItemForm(item) {
  var isNew = !item;
  var it = item || { id: null, name: '', kind: 'object', category: '', count: 1, location: '', note: '', storage: '', expireDate: '' };
  var locs = listLocations();
  var opt = locs.map(function (l) { return '<option value="' + esc(l) + '"></option>'; }).join('');

  var html = modalHead(isNew ? '📦 物品入库' : '✎ 编辑物品');
  html += '<div class="field"><label>名称 *</label><input id="f_name" placeholder="例如：无线鼠标" value="' + esc(it.name) + '" /></div>';
  html += '<div class="form-grid">';
  html += '<div class="field"><label>类型</label><select id="f_kind" onchange="toggleKindFields()">';
  html += '<option value="object"' + (it.kind === 'object' ? ' selected' : '') + '>普通物品</option>';
  html += '<option value="food"' + (it.kind === 'food' ? ' selected' : '') + '>食品（需记保质期）</option>';
  html += '<option value="medicine"' + (it.kind === 'medicine' ? ' selected' : '') + '>药品（需记有效期）</option>';
  html += '</select></div>';
  html += '<div class="field"><label>分类</label>' + catSelect('f_cat', it.category) + '</div>';
  html += '<div class="field"><label>数量</label><input id="f_count" type="number" min="1" value="' + (it.count || 1) + '" /></div>';
  html += '<div class="field"><label>存放位置</label><input id="f_loc" list="locList" placeholder="如：书桌抽屉" value="' + esc(it.location || '') + '" /><datalist id="locList">' + opt + '</datalist></div>';
  html += '<div class="field full"><label>备注（品牌/颜色等）</label><input id="f_note" placeholder="可选" value="' + esc(it.note || '') + '" /></div>';
  html += '</div>';

  html += '<div id="expiryFields" style="display:none">';
  html += '<div class="form-grid">';
  html += '<div class="field"><label>保存条件</label><select id="f_storage">';
  var storages = ['常温避光', '冷藏 2-6℃', '冷冻', '阴凉干燥', '开封后冷藏'];
  storages.forEach(function (s) { html += '<option' + (s === it.storage ? ' selected' : '') + '>' + s + '</option>'; });
  html += '</select></div>';
  html += '<div class="field"><label>到期日</label><input id="f_expire" type="date" value="' + esc(it.expireDate || '') + '" /></div>';
  html += '</div>';
  html += '<label style="display:flex;gap:6px;align-items:center;font-size:13px;color:var(--muted)"><input type="checkbox" id="f_remind" checked /> 启用到期提醒</label>';
  html += '</div>';

  html += '<div style="display:flex;gap:10px;margin-top:6px">';
  html += '<button class="btn btn-primary" style="flex:1" onclick="saveItemForm()">保存</button>';
  if (!isNew) html += '<button class="btn btn-danger" onclick="deleteItem(\'' + it.id + '\')">删除</button>';
  html += '</div>';

  openModal(html, true);
  toggleKindFields();
}
function toggleKindFields() {
  var k = $('#f_kind') ? $('#f_kind').value : 'object';
  var box = $('#expiryFields');
  if (box) box.style.display = (k === 'food' || k === 'medicine') ? 'block' : 'none';
}

function saveItemForm() {
  var name = ($('#f_name').value || '').trim();
  if (!name) { toast('请填写名称'); return; }
  var kind = $('#f_kind').value;
  var isFood = (kind === 'food' || kind === 'medicine');
  var data = {
    name: name,
    kind: kind,
    category: $('#f_cat').value || '其他',
    count: Math.max(1, parseInt($('#f_count').value, 10) || 1),
    location: ($('#f_loc').value || '').trim() || '未设置位置',
    note: ($('#f_note').value || '').trim(),
    storage: isFood ? $('#f_storage').value : '',
    expireDate: isFood ? ($('#f_expire').value || '') : ''
  };
  var idInput = $('#f_id');
  var existingId = idInput ? idInput.value : null;

  // 判断当前是否为编辑（通过隐藏 input 或全局标记）
  var target = null;
  DB.items.forEach(function (i) { if (i.id === existingId) target = i; });
  if (target) {
    var oldLocation = target.location || '';
    Object.keys(data).forEach(function (k) { target[k] = data[k]; });
    if (oldLocation !== data.location) {
      recordMemoryEvent(target, 'moved', '从“' + (oldLocation || '未设置位置') + '”移至“' + data.location + '”');
    } else {
      recordMemoryEvent(target, 'updated', '物品资料已更新');
    }
    toast('已保存：' + name);
  } else {
    var item = {
      id: uid(), status: 'active', icon: '',
      createdAt: todayISO(), doneNote: ''
    };
    Object.keys(data).forEach(function (k) { item[k] = data[k]; });
    DB.items.push(item);
    recordMemoryEvent(item, 'created', '通过手动入库记录位置');
    toast('已入库：' + name);
  }
  saveDB(); closeModal(); render();
}

function deleteItem(id) {
  if (!window.confirm('确定删除该物品？此操作不可恢复。')) return;
  var removed = null;
  DB.items.forEach(function (i) { if (i.id === id) removed = i; });
  if (removed) recordMemoryEvent(removed, 'deleted', '从物品库中删除');
  DB.items = DB.items.filter(function (i) { return i.id !== id; });
  saveDB(); closeModal(); render();
  toast('已删除');
}

function openItemDetail(id) {
  var it = null;
  DB.items.forEach(function (i) { if (i.id === id) it = i; });
  if (!it) return;
  openItemForm(it);
  // 记录当前编辑 id
  var hid = document.createElement('input');
  hid.type = 'hidden'; hid.id = 'f_id'; hid.value = it.id;
  $('#modal-root .modal').appendChild(hid);
}




