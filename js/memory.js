/* =========================================================
   智物精管·视忆 —— 家庭视觉记忆图谱
   把物品、位置、时间与处理事件组织成可检索的生活记忆。
   ========================================================= */
var memoryQ = '';
var memoryComposing = false;

function memoryEventMeta(type) {
  var map = {
    created: { icon: '📸', label: '首次记录' },
    moved: { icon: '↗️', label: '位置变更' },
    updated: { icon: '✎', label: '资料更新' },
    consumed: { icon: '🍽️', label: '已食用' },
    used: { icon: '✅', label: '已用完' },
    discarded: { icon: '🗑️', label: '已丢弃' },
    deleted: { icon: '−', label: '已删除' }
  };
  return map[type] || { icon: '•', label: '记忆更新' };
}

function memoryEventsSorted() {
  ensureMemoryData();
  return DB.memoryEvents.slice().sort(function (a, b) {
    return String(b.at || '').localeCompare(String(a.at || ''));
  });
}

function memoryLastEvent(itemId) {
  var events = memoryEventsSorted();
  for (var i = 0; i < events.length; i++) if (events[i].itemId === itemId) return events[i];
  return null;
}

function memoryParseWindow(q) {
  var now = new Date();
  now.setHours(0, 0, 0, 0);
  var start = null, end = null, label = '';
  if (/上个月/.test(q)) {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 1);
    label = '上个月';
  } else if (/上周/.test(q)) {
    var dow = now.getDay() || 7;
    var thisMonday = new Date(now);
    thisMonday.setDate(now.getDate() - dow + 1);
    start = new Date(thisMonday);
    start.setDate(thisMonday.getDate() - 7);
    end = new Date(thisMonday);
    label = '上周';
  } else if (/昨天/.test(q)) {
    start = new Date(now);
    start.setDate(now.getDate() - 1);
    end = new Date(now);
    label = '昨天';
  } else if (/今天/.test(q)) {
    start = new Date(now);
    end = new Date(now);
    end.setDate(now.getDate() + 1);
    label = '今天';
  } else if (/最近|近期/.test(q)) {
    start = new Date(now);
    start.setDate(now.getDate() - 30);
    end = new Date(now);
    end.setDate(now.getDate() + 1);
    label = '最近 30 天';
  }
  return { start: start, end: end, label: label };
}

function memoryInWindow(at, win) {
  if (!win || (!win.start && !win.end)) return true;
  if (!at) return false;
  var t = new Date(at).getTime();
  if (isNaN(t)) return false;
  if (win.start && t < win.start.getTime()) return false;
  if (win.end && t >= win.end.getTime()) return false;
  return true;
}

function memoryQueryTerms(q) {
  var cleaned = String(q || '').toLowerCase()
    .replace(/帮我|请问|请|能不能|可以|找一下|查一下|看看|我的|我把|把|放在|放到|在哪儿|在哪里|在哪|哪里|哪儿|找|查|还记得|吗|呢|谁|什么|哪些|东西|动过|用过|有关|一下|家里|家中|里面|里边|里有|里|有|的|了/g, ' ')
    .replace(/上个月|上周|昨天|今天|最近|近期|快过期|临期|要过期|即将过期|有什么/g, ' ')
    .replace(/[?？,，。.!！、:：;；\s]+/g, ' ')
    .trim();
  return cleaned ? cleaned.split(/\s+/) : [];
}

function memoryUnique(arr) {
  var seen = {}, out = [];
  arr.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
  return out;
}

function runMemorySearch(q) {
  var terms = memoryQueryTerms(q);
  var win = memoryParseWindow(String(q || ''));
  var wantsExpiring = /快过期|临期|要过期|即将过期/.test(String(q || ''));
  var results = [];
  activeItems().forEach(function (item) {
    var last = memoryLastEvent(item.id);
    if (win.label && (!last || !memoryInWindow(last.at, win))) return;
    if (wantsExpiring) {
      var days = daysUntil(item.expireDate);
      if (days === null || days > 7) return;
    }
    var score = 0, direct = 0, hits = [];
    terms.forEach(function (term) {
      var matched = false;
      if (String(item.name || '').toLowerCase().indexOf(term) >= 0) { score += 5; hits.push('名称'); matched = true; }
      if (String(item.location || '').toLowerCase().indexOf(term) >= 0) { score += 4; hits.push('位置'); matched = true; }
      if (String(item.category || '').toLowerCase().indexOf(term) >= 0) { score += 3; hits.push('分类'); matched = true; }
      if (String(item.note || '').toLowerCase().indexOf(term) >= 0) { score += 2; hits.push('备注'); matched = true; }
      if (matched) direct++;
      if (!matched && term.length > 1) {
        var fields = [item.name, item.location, item.category, item.note, item.storage].join(' ').toLowerCase();
        var same = term.split('').filter(function (ch) { return fields.indexOf(ch) >= 0; }).length;
        if (same >= Math.min(2, term.length)) { score += 1; hits.push('近似匹配'); }
      }
    });
    if (!terms.length && !wantsExpiring) score = win.label ? 1 : 0;
    if (score > 0 || (!terms.length && !wantsExpiring)) {
      if (wantsExpiring) hits.push('临期状态');
      if (win.label) hits.push(win.label);
      results.push({ item: item, score: score, direct: direct, hits: memoryUnique(hits), last: last });
    }
  });
  var hasDirect = results.some(function (r) { return r.direct > 0; });
  if (terms.length && hasDirect) results = results.filter(function (r) { return r.direct > 0; });
  results.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return String((b.last && b.last.at) || '').localeCompare(String((a.last && a.last.at) || ''));
  });
  return { results: results, terms: terms, window: win, wantsExpiring: wantsExpiring };
}

function memorySearchMeta(parsed) {
  var parts = [];
  if (parsed.terms.length) parts.push('关键词：' + parsed.terms.join(' / '));
  if (parsed.window.label) parts.push('时间：' + parsed.window.label);
  if (parsed.wantsExpiring) parts.push('状态：7 天内到期');
  return parts.length ? parts.join(' · ') : '正在理解你的生活记忆';
}

function memoryDateText(at) {
  if (!at) return '时间未知';
  var d = new Date(at);
  if (isNaN(d.getTime())) return String(at);
  var now = new Date();
  var sameYear = d.getFullYear() === now.getFullYear();
  var date = (sameYear ? '' : d.getFullYear() + '年') + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  var hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return date + ' ' + hm;
}

function memoryResultCard(result) {
  var item = result.item;
  var last = result.last;
  var meta = last ? memoryEventMeta(last.type) : { icon: '•', label: '暂无事件' };
  var days = item.expireDate ? daysUntil(item.expireDate) : null;
  var h = '<div class="memory-result-card" onclick="openItemDetail(\'' + item.id + '\')">';
  h += '<div class="memory-result-icon">' + fallbackIcon(item) + '</div>';
  h += '<div class="memory-result-main">';
  h += '<div class="memory-result-title">' + esc(item.name);
  if (days !== null) h += ' ' + daysChip(days);
  h += '</div>';
  h += '<div class="memory-result-location">📍 ' + esc(item.location || '未设置位置') + (item.count > 1 ? ' · ×' + item.count : '') + '</div>';
  h += '<div class="memory-result-proof">' + meta.icon + ' ' + esc(meta.label) + ' · ' + memoryDateText(last && last.at) + ' · 命中 ' + esc(result.hits.join(' / ') || '综合记忆') + '</div>';
  h += '</div><div class="memory-result-arrow">›</div></div>';
  return h;
}

function memoryResultsHTML() {
  var q = memoryQ.trim();
  if (!q) {
    return '<div class="memory-empty-state"><div class="ic">🔎</div><b>从一个问题开始</b><p>不用记文件名，也不用翻列表。直接描述你记得的线索。</p></div>';
  }
  var parsed = runMemorySearch(q);
  var html = '<div class="memory-search-meta"><span>' + esc(memorySearchMeta(parsed)) + '</span><b>' + parsed.results.length + ' 条相关记忆</b></div>';
  if (parsed.results.length === 0) {
    html += '<div class="memory-empty-state"><div class="ic">🫧</div><b>这次没有找到</b><p>可以换成物品名称、房间位置或大致时间再试一次。</p></div>';
    return html;
  }
  parsed.results.slice(0, 12).forEach(function (result) { html += memoryResultCard(result); });
  return html;
}

function memorySearch(v) {
  memoryQ = v;
  if (memoryComposing) return;
  var box = document.getElementById('memorySearchResults');
  if (box) box.innerHTML = memoryResultsHTML();
}
function memorySearchComposition(active, v) {
  memoryComposing = !!active;
  if (!memoryComposing && typeof v === 'string') {
    memoryQ = v;
    var box = document.getElementById('memorySearchResults');
    if (box) box.innerHTML = memoryResultsHTML();
  }
}
function memoryUseExample(q) {
  memoryQ = q;
  renderMemory();
  var input = document.getElementById('memorySearchInput');
  if (input) {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

function memoryLocationClusters() {
  var groups = {};
  activeItems().forEach(function (item) {
    var key = item.location || '未设置位置';
    if (!groups[key]) groups[key] = { location: key, count: 0, items: [] };
    groups[key].count += Number(item.count) || 1;
    if (groups[key].items.length < 3) groups[key].items.push(item.name);
  });
  return Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.count - a.count; });
}

function memoryLocationsHTML() {
  var clusters = memoryLocationClusters().slice(0, 8);
  var html = '<div class="memory-location-grid">';
  clusters.forEach(function (g) {
    html += '<div class="memory-location-node" onclick="memoryFindLocation(\'' + esc(g.location).replace(/'/g, "\\'") + '\')">';
    html += '<div class="memory-location-count">' + g.count + '</div>';
    html += '<div class="memory-location-name">📍 ' + esc(g.location) + '</div>';
    html += '<div class="memory-location-items">' + esc(g.items.join('、')) + (g.items.length < g.count ? '…' : '') + '</div>';
    html += '</div>';
  });
  html += '</div>';
  return html;
}
function memoryFindLocation(location) {
  memoryQ = location;
  renderMemory();
  var input = document.getElementById('memorySearchInput');
  if (input) input.focus();
}

function memoryTimelineHTML(limit) {
  var events = memoryEventsSorted().slice(0, limit || 8);
  if (!events.length) return '<div class="muted">还没有记忆事件。</div>';
  var html = '<div class="memory-timeline">';
  events.forEach(function (e) {
    var meta = memoryEventMeta(e.type);
    html += '<div class="memory-event">';
    html += '<div class="memory-event-dot">' + meta.icon + '</div>';
    html += '<div class="memory-event-body"><div class="memory-event-title">' + esc(e.itemName || '未知物品') + ' <span class="tag">' + esc(meta.label) + '</span></div>';
    html += '<div class="memory-event-detail">' + esc(e.detail || '记录了新的生活线索') + '</div>';
    html += '<div class="memory-event-meta">' + (e.location ? '📍 ' + esc(e.location) + ' · ' : '') + memoryDateText(e.at) + '</div></div>';
    html += '</div>';
  });
  html += '</div>';
  return html;
}

function memoryStats() {
  var events = memoryEventsSorted();
  var locations = memoryLocationClusters();
  var expiring = expiringItems().filter(function (i) { return daysUntil(i.expireDate) <= 7; });
  return {
    items: activeItems().length,
    locations: locations.length,
    events: events.length,
    expiring: expiring.length,
    topLocation: locations[0] ? locations[0].location : '暂无'
  };
}

function renderMemory() {
  ensureMemoryData();
  var st = memoryStats();
  var html = '<div class="memory-hero">';
  html += '<div class="memory-kicker">🧠 FAMILY VISUAL MEMORY</div>';
  html += '<h2>用一句话，找回生活里的每件东西</h2>';
  html += '<p>把“物品—位置—时间—事件”连成可检索的记忆，不再只靠翻列表。</p>';
  html += '<div class="memory-searchbar"><input id="memorySearchInput" placeholder="例如：卧室的充电线在哪？" value="' + esc(memoryQ) + '" oncompositionstart="memorySearchComposition(true)" oncompositionend="memorySearchComposition(false, this.value)" oninput="memorySearch(this.value)" onkeydown="if(event.key===\'Enter\'){memoryQ=this.value;document.getElementById(\'memorySearchResults\').innerHTML=memoryResultsHTML();}" /><button onclick="memoryQ=(document.getElementById(\'memorySearchInput\').value||\'\');renderMemory();">寻找</button></div>';
  html += '<div class="memory-examples"><button onclick="memoryUseExample(\'卧室的充电线在哪？\')">卧室的充电线在哪？</button><button onclick="memoryUseExample(\'上周动过哪些东西？\')">上周动过哪些东西？</button><button onclick="memoryUseExample(\'冰箱里有什么快过期？\')">冰箱里有什么快过期？</button></div>';
  html += '</div>';

  html += '<div class="memory-stat-grid">';
  html += '<div class="memory-stat"><b>' + st.items + '</b><span>物品记忆</span></div>';
  html += '<div class="memory-stat"><b>' + st.locations + '</b><span>位置节点</span></div>';
  html += '<div class="memory-stat"><b>' + st.events + '</b><span>事件记录</span></div>';
  html += '</div>';

  html += '<div id="memorySearchResults">' + memoryResultsHTML() + '</div>';

  html += '<div class="memory-insight"><div><span>最常记录位置</span><b>' + esc(st.topLocation) + '</b></div><div><span>7 天内到期</span><b class="' + (st.expiring ? 'warn' : '') + '">' + st.expiring + ' 件</b></div><div><span>记忆引擎</span><b>本地可解释检索</b></div></div>';

  html += '<div class="card"><h3>🗺 位置记忆簇 <span class="link" onclick="go(\'items\')">全部物品 →</span></h3><div class="muted" style="margin-bottom:10px">同一位置里的物品会聚成一个记忆节点，点击即可回查。</div>' + memoryLocationsHTML() + '</div>';
  html += '<div class="card"><h3>🕰 最近发生的记忆</h3>' + memoryTimelineHTML(10) + '</div>';
  html += '<div class="card"><h3>💡 视忆使用提示</h3><div class="about-line">• 问题里带“房间/柜子/物品名”更容易命中。</div><div class="about-line">• 加入“今天、上周、上个月”可以按时间回溯。</div><div class="about-line">• 移动物品时修改位置，系统会自动留下位置变更事件。</div></div>';
  document.getElementById('view').innerHTML = html;
}