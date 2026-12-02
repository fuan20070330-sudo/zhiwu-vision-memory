/* Icon system adapted for the visual language of 智物精管·视忆.
   Unslopping method: unslop by Damir Sokolovsky (@heydamir), CC BY 4.0. */
(function () {
  'use strict';
  var paths = {
    scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3"/>',
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9"/>',
    package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.2 7.6 7.8 4.5 7.8-4.5M12 12.1V21"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    utensils: '<path d="M7 3v7M4 3v4a3 3 0 0 0 6 0V3M7 10v11M16 3v18M16 3c3 2 3 7 0 9"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/>',
    users: '<path d="M16 20a5 5 0 0 0-10 0M11 11a3.5 3.5 0 1 0 0-7M17 11a3 3 0 1 0 0-6M18 15a4 4 0 0 1 3 5"/>',
    camera: '<path d="M14.5 5 16 7h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-2h5Z"/><circle cx="12" cy="13" r="3.5"/>',
    'list-checks': '<path d="m3 6 2 2 4-4M3 14l2 2 4-4M3 22l2 2 4-4M13 7h8M13 15h8M13 23h8"/>',
    alert: '<path d="M12 3 2.7 19a1.4 1.4 0 0 0 1.2 2h16.2a1.4 1.4 0 0 0 1.2-2L12 3Z"/><path d="M12 9v4M12 17h.01"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6-4.4-4.3 6.1-.9L12 3Z"/>',
    crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 11H5L3 7Z"/><path d="M6 21h12"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    'bell-off': '<path d="M18 8a6 6 0 0 0-9.3-5.2M6 6a6 6 0 0 0 0 2c0 7-3 7-3 9h13M10 21h4M3 3l18 18"/>',
    'cooking-pot': '<path d="M5 9h14l-1 11H6L5 9Z"/><path d="M3 12h18M9 5c0-2 2-2 2-4M14 5c0-2 2-2 2-4"/>',
    cup: '<path d="M6 5h12l-1 14H7L6 5Z"/><path d="M4 9h16M8 2h8"/>',
    egg: '<path d="M12 3c4 0 7 5 7 10a7 7 0 0 1-14 0c0-5 3-10 7-10Z"/>',
    salad: '<path d="M4 13h16c0 5-3 8-8 8s-8-3-8-8Z"/><path d="M7 13c0-4 2-7 5-8 3 1 5 4 5 8M9 7c2-2 4-3 7-2M9 4c-2 1-3 3-2 5"/>',
    soup: '<path d="M4 11h16c0 5-3 8-8 8s-8-3-8-8Z"/><path d="M3 20h18M8 7c-2-2 2-3 0-5M13 7c-2-2 2-3 0-5M18 7c-2-2 2-3 0-5"/>',
    apple: '<path d="M12 8c-4-3-8 0-8 5 0 5 4 8 8 8s8-3 8-8c0-5-4-8-8-5Z"/><path d="M12 8c0-3 2-5 5-5"/>',
    bottle: '<path d="M9 3h6v4l2 3v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9l2-3V3Z"/><path d="M8 11h8M9 7h6"/>',
    plug: '<path d="M9 3v6M15 3v6M7 9h10v2a5 5 0 0 1-5 5v5M12 16v5"/>',
    mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
    headphones: '<path d="M4 13v-2a8 8 0 0 1 16 0v2"/><path d="M4 13h3v7H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 1-2ZM20 13h-3v7h2a2 2 0 0 0 2-2v-3a2 2 0 0 0-1-2Z"/>',
    umbrella: '<path d="M3 12a9 9 0 0 1 18 0H3Z"/><path d="M12 12v6a3 3 0 0 0 6 0"/>',
    scissors: '<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="m8.5 8.5 12 9M8.5 15.5l12-9"/>',
    'id-card': '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M5.5 16a3 3 0 0 1 5 0M13 10h5M13 14h5"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M18 5l2 2"/>',
    notebook: '<path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 7h8M8 11h8M8 15h5M4 7h2M4 12h2M4 17h2"/>',
    pen: '<path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20ZM14 7l3 3"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0-5-5L12 4 7 9 4.5 6.5a4 4 0 0 0 5 5L19 21l2-2-9.5-9.5a4 4 0 0 0 3-3Z"/>',
    'circle-dot': '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>',
    shirt: '<path d="m8 4 4 2 4-2 4 4-3 3v10H7V11L4 8l4-4Z"/>',
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>',
    bowl: '<path d="M4 11h16c0 5-3 8-8 8s-8-3-8-8Z"/><path d="M3 20h18M8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>',
    leaf: '<path d="M20 4C9 4 4 9 4 16c0 2 1 4 3 4 7 0 13-5 13-16Z"/><path d="M4 20c3-6 7-10 13-13"/>',
    pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    'arrow-right': '<path d="M5 12h14M14 7l5 5-5 5"/>',
    'arrow-left': '<path d="M19 12H5M10 7l-5 5 5 5"/>',
    'arrow-up-right': '<path d="M7 17 17 7M8 7h9v9"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M18 12a6 6 0 0 0-10-4L4 12M6 12a6 6 0 0 0 10 4l4-4"/>',
    battery: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 10v4M6 10h5"/>',
    book: '<path d="M4 4h6a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H4V4ZM20 4h-4a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h4V4Z"/>',
    tag: '<path d="m20 13-7 7L3 10V3h7l10 10Z"/><circle cx="8" cy="8" r="1"/>',
    lightbulb: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14c-.9.7-1.5 1.6-1.5 2.5h-4c0-.9-.6-1.3-1.5-2Z"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15M15 6v15"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>',
    bread: '<path d="M5 11V8a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v3a3 3 0 0 0 0 6v1H5v-1a3 3 0 0 0 0-6Z"/><path d="M9 7v10M15 7v10"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/>',
    inbox: '<path d="M4 4h16l2 10h-5l-2 3H9l-2-3H2L4 4Z"/><path d="M2 14v6h20v-6"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    medical: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    folder: '<path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z"/>',
    circle: '<circle cx="12" cy="12" r="7"/>',
    pill: '<path d="M8.5 5.5 5.5 8.5a5 5 0 0 0 7 7l3-3a5 5 0 0 0-7-7Z"/><path d="m9 9 6 6"/>',
    'check-square': '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8 12 2.5 2.5L16 9"/>',
    upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
    'shopping-bag': '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
    smartphone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'
  };
  var aliases = {
    memory: 'scan', brain: 'scan', capture: 'camera', warning: 'alert', success: 'check-circle',
    nutrition: 'salad', diet: 'utensils', expiry: 'clock', item: 'package', profile: 'user',
    family: 'users', membership: 'crown', reminder: 'bell', location: 'pin', close: 'x',
    'pen-line': 'pen', lock: 'lock', money: 'shopping-bag', food: 'bowl'
  };
  var emojiMap = {
    '✅': 'check-circle', '💊': 'pill', '🍳': 'cooking-pot', '🏠': 'home', '📷': 'camera', '📸': 'camera',
    '📦': 'package', '⏰': 'clock', '🕰': 'clock', '🔒': 'lock', '🔐': 'lock', '⚠': 'alert', '🥛': 'cup',
    '📍': 'pin', '⭐': 'star', '🔔': 'bell', '🔕': 'bell-off', '🍱': 'utensils', '🍽': 'utensils',
    '📅': 'calendar', '🔍': 'search', '🔎': 'search', '🥗': 'salad', '👥': 'users', '👑': 'crown',
    '🧠': 'scan', '🍜': 'soup', '🔄': 'refresh', '👩': 'user', '👨': 'user', '👧': 'user', '👦': 'user',
    '🧑': 'user', '👤': 'user', '🔌': 'plug', '✎': 'pen', '✍': 'pen', '🔑': 'key', '🗑': 'trash',
    '🥤': 'cup', '🖱': 'mouse', '☂': 'umbrella', '🔋': 'battery', '🍅': 'apple', '📘': 'book',
    '🥫': 'package', '🥬': 'leaf', '🪛': 'wrench', '🪪': 'id-card', '🖊': 'pen', '💨': 'wind',
    '🍗': 'utensils', '🏷': 'tag', '💡': 'lightbulb', '🍚': 'bowl', '🎧': 'headphones', '✨': 'list-checks',
    '🏸': 'circle-dot', '🗺': 'map', '🍲': 'cooking-pot', '🥚': 'egg', '☀': 'sun', '🥣': 'bowl',
    '🌙': 'moon', '🟡': 'circle', '🌅': 'sun', '🍞': 'bread', '↗': 'arrow-up-right', '🧣': 'shirt',
    '🧴': 'bottle', '🌱': 'leaf', '🫧': 'circle', '🟠': 'circle', '🍪': 'circle', '🗂': 'folder',
    '🎉': 'check-circle', '⬇': 'download', '⬆': 'upload', '📈': 'chart', '✓': 'check', '📓': 'notebook',
    '👕': 'shirt', '✂': 'scissors', '📭': 'inbox', '⚪': 'circle', '🖼': 'image', '⚕': 'medical',
    '♻': 'refresh', '☑': 'check-square', '🔗': 'link', '✕': 'x', '🟢': 'circle', '→': 'arrow-right',
    '←': 'arrow-left', 'ℹ': 'info', '＋': 'plus', '+': 'plus', '×': 'x', '•': 'circle'
  };
  var emojiRe = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}]\uFE0F?/gu;

  function svg(name) {
    var key = aliases[name] || name;
    var body = paths[key] || paths.circle;
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  function iconSpan(name, label) {
    var span = document.createElement('span');
    span.className = 'icon-svg';
    span.setAttribute('aria-hidden', 'true');
    if (label) span.setAttribute('title', label);
    span.innerHTML = svg(name);
    return span;
  }
  function replaceTextNode(node) {
    if (!node || !node.nodeValue || !emojiRe.test(node.nodeValue)) return;
    emojiRe.lastIndex = 0;
    var text = node.nodeValue;
    var frag = document.createDocumentFragment();
    var last = 0;
    var m;
    while ((m = emojiRe.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var base = m[0].replace(/\uFE0F/g, '');
      frag.appendChild(iconSpan(emojiMap[base] || 'circle'));
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    if (node.parentNode) node.parentNode.replaceChild(frag, node);
  }
  function enhanceIcons(root) {
    if (!root) return;
    if (root.querySelectorAll) {
      root.querySelectorAll('[data-icon]').forEach(function (el) {
        if (el.dataset.iconized === 'true') return;
        el.classList.add('icon-svg');
        el.innerHTML = svg(el.getAttribute('data-icon'));
        el.dataset.iconized = 'true';
      });
    }
    if (!root.ownerDocument && root.nodeType === 9) root = root.body;
    if (!root || !root.ownerDocument) return;
    var walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var p = node.parentNode;
        if (!p) return NodeFilter.FILTER_REJECT;
        var tag = p.nodeName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'OPTION' || tag === 'INPUT') return NodeFilter.FILTER_REJECT;
        if (p.closest && p.closest('.icon-svg')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(replaceTextNode);
  }
  window.enhanceIcons = enhanceIcons;
  function boot() {
    enhanceIcons(document.body);
    if (window.MutationObserver) {
      var queued = false;
      new MutationObserver(function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () { queued = false; enhanceIcons(document.body); });
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
