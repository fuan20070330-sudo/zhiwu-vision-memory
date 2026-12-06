/* =========================================================
   智物精管·视忆 —— 连续语音对话
   打开后自动聆听；停顿后自动识别并回答，继续对话。
   ========================================================= */
var voiceChatState = {
  active: false,
  listening: false,
  processing: false,
  speaking: false,
  discardRecording: false,
  stream: null,
  recorder: null,
  chunks: [],
  audioContext: null,
  analyser: null,
  monitorFrame: null,
  startedAt: 0,
  lastVoiceAt: 0,
  heardVoice: false,
  pending: null,
  lastQuery: '',
  lastReply: '',
  lastError: ''
};

function voiceChatLayer() {
  return document.getElementById('voiceChatLayer');
}

function voiceChatSetStatus(text, mode) {
  var layer = voiceChatLayer();
  if (!layer) return;
  var status = document.getElementById('voiceChatStatus');
  var modeText = document.getElementById('voiceChatMode');
  var hint = document.getElementById('voiceChatHint');
  var labels = {
    idle: '点击开始',
    listening: '正在聆听',
    processing: '正在理解',
    speaking: '正在回答'
  };
  if (modeText) modeText.textContent = labels[mode] || labels.idle;
  if (status) status.textContent = text || '轻点麦克风，我们继续聊';
  if (hint) {
    hint.textContent = mode === 'listening'
      ? '说完停顿一下，我会自动识别'
      : (mode === 'processing' ? '正在把语音变成文字…' : '不用反复点停止，像聊天一样说就行');
  }
  layer.classList.toggle('is-listening', mode === 'listening');
  layer.classList.toggle('is-processing', mode === 'processing');
  layer.classList.toggle('is-speaking', mode === 'speaking');
  var orb = document.getElementById('voiceChatOrb');
  if (orb) {
    orb.setAttribute('aria-pressed', mode === 'listening' ? 'true' : 'false');
    orb.title = mode === 'listening' ? '结束本轮说话' : '开始说话';
  }
}

function voiceChatScrollBottom() {
  var box = document.getElementById('voiceChatMessages');
  if (!box) return;
  box.scrollTop = box.scrollHeight;
}

function voiceChatAddBubble(role, text) {
  var box = document.getElementById('voiceChatMessages');
  if (!box) return null;
  var row = document.createElement('div');
  row.className = 'voice-chat-row ' + (role === 'user' ? 'user' : 'assistant');
  var avatar = document.createElement('span');
  avatar.className = 'voice-chat-avatar';
  avatar.textContent = role === 'user' ? '我' : '忆';
  var bubble = document.createElement('div');
  bubble.className = 'voice-chat-bubble';
  bubble.textContent = String(text || '');
  row.appendChild(role === 'user' ? bubble : avatar);
  row.appendChild(role === 'user' ? avatar : bubble);
  box.appendChild(row);
  voiceChatScrollBottom();
  return row;
}

function voiceChatEnsureUI() {
  if (voiceChatLayer()) return;
  var layer = document.createElement('div');
  layer.id = 'voiceChatLayer';
  layer.className = 'voice-chat-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML =
    '<div class="voice-chat-backdrop" onclick="closeVoiceChat()"></div>' +
    '<section class="voice-chat-panel" role="dialog" aria-modal="true" aria-label="视忆语音对话">' +
      '<header class="voice-chat-head">' +
        '<div class="voice-chat-identity"><span class="voice-chat-brandmark">忆</span><div><b>视忆</b><small id="voiceChatMode">点击开始</small></div></div>' +
        '<button class="voice-chat-close" type="button" aria-label="关闭语音对话" onclick="closeVoiceChat()">×</button>' +
      '</header>' +
      '<div id="voiceChatMessages" class="voice-chat-messages" aria-live="polite"></div>' +
      '<div class="voice-chat-stage">' +
        '<button id="voiceChatOrb" class="voice-chat-orb" type="button" aria-label="开始或结束说话" aria-pressed="false" onclick="voiceChatToggleMic()">' +
          '<span class="voice-chat-ring"></span>' +
          '<span class="voice-chat-mic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"></path></svg></span>' +
          '<span class="voice-chat-bars"><i></i><i></i><i></i></span>' +
        '</button>' +
        '<div id="voiceChatStatus" class="voice-chat-status">轻点麦克风，我们继续聊</div>' +
        '<div id="voiceChatHint" class="voice-chat-hint">不用反复点停止，像聊天一样说就行</div>' +
      '</div>' +
      '<form class="voice-chat-compose" onsubmit="event.preventDefault();voiceChatSubmitTyped();">' +
        '<input id="voiceChatText" type="text" autocomplete="off" placeholder="也可以直接打字…" aria-label="输入对话内容" />' +
        '<button type="submit">发送</button>' +
      '</form>' +
    '</section>';
  document.body.appendChild(layer);
}

function voiceChatDetachAudio() {
  if (voiceChatState.monitorFrame) {
    try { cancelAnimationFrame(voiceChatState.monitorFrame); } catch (e) { /* ignore */ }
    voiceChatState.monitorFrame = null;
  }
  if (voiceChatState.stream) {
    voiceChatState.stream.getTracks().forEach(function (track) { try { track.stop(); } catch (e) { /* ignore */ } });
    voiceChatState.stream = null;
  }
  if (voiceChatState.audioContext) {
    try { voiceChatState.audioContext.close(); } catch (e) { /* ignore */ }
    voiceChatState.audioContext = null;
  }
  voiceChatState.analyser = null;
  voiceChatState.recorder = null;
}

function voiceChatStopSpeaking() {
  if (window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }
  voiceChatState.speaking = false;
}

function voiceChatSpeak(text, done) {
  var finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    voiceChatState.speaking = false;
    if (typeof done === 'function') done();
  }
  if (!voiceChatState.active || !text) { finish(); return; }
  var synth = window.speechSynthesis;
  var Utterance = window.SpeechSynthesisUtterance;
  if (!synth || !Utterance) { finish(); return; }
  voiceChatState.speaking = true;
  voiceChatSetStatus('我在回答你', 'speaking');
  try { synth.cancel(); } catch (e) { /* ignore */ }
  var utter = new Utterance(String(text));
  utter.lang = 'zh-CN';
  utter.rate = 1.03;
  utter.pitch = 1.02;
  utter.onend = finish;
  utter.onerror = finish;
  try { synth.speak(utter); } catch (e) { finish(); return; }
  setTimeout(finish, Math.min(15000, 2800 + String(text).length * 150));
}

function voiceChatReply(text, options) {
  var opts = options || {};
  voiceChatState.lastReply = String(text || '');
  voiceChatState.processing = false;
  voiceChatAddBubble('assistant', text);
  voiceChatState.pending = Object.prototype.hasOwnProperty.call(opts, 'pending') ? opts.pending : null;
  if (!voiceChatState.active) return;
  var resume = opts.resume !== false;
  voiceChatSpeak(text, function () {
    if (!voiceChatState.active) return;
    if (resume) {
      setTimeout(function () { if (voiceChatState.active && !voiceChatState.listening) voiceChatBeginListening(); }, 260);
    } else {
      voiceChatSetStatus('对话已暂停，点麦克风继续', 'idle');
    }
  });
}

function voiceChatSetupAnalyser(stream) {
  if (voiceChatState.audioContext) return;
  var AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  try {
    var ctx = new AudioCtor();
    var source = ctx.createMediaStreamSource(stream);
    var analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.75;
    source.connect(analyser);
    voiceChatState.audioContext = ctx;
    voiceChatState.analyser = analyser;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
  } catch (e) {
    voiceChatState.audioContext = null;
    voiceChatState.analyser = null;
  }
}

function voiceChatMonitorVoice() {
  if (!voiceChatState.listening || !voiceChatState.analyser) return;
  var data = new Uint8Array(voiceChatState.analyser.fftSize);
  function tick() {
    if (!voiceChatState.listening || !voiceChatState.analyser) return;
    voiceChatState.analyser.getByteTimeDomainData(data);
    var sum = 0;
    for (var i = 0; i < data.length; i++) {
      var v = (data[i] - 128) / 128;
      sum += v * v;
    }
    var rms = Math.sqrt(sum / data.length);
    var now = Date.now();
    if (rms > 0.018) {
      voiceChatState.heardVoice = true;
      voiceChatState.lastVoiceAt = now;
    }
    if (voiceChatState.heardVoice && now - voiceChatState.lastVoiceAt > 900) {
      voiceChatStopListening(false);
      return;
    }
    if (!voiceChatState.heardVoice && now - voiceChatState.startedAt > 7000) {
      voiceChatStopListening(false);
      return;
    }
    if (now - voiceChatState.startedAt > 22000) {
      voiceChatStopListening(false);
      return;
    }
    voiceChatState.monitorFrame = requestAnimationFrame(tick);
  }
  voiceChatState.monitorFrame = requestAnimationFrame(tick);
}

function voiceChatBeginListening() {
  if (!voiceChatState.active) return;
  if (voiceChatState.listening) return;
  if (voiceChatState.processing) return;
  if (voiceChatState.speaking) voiceChatStopSpeaking();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    voiceChatAddBubble('assistant', '这个浏览器暂时不能直接录音，请在下方输入框继续说，或者换用系统浏览器打开。');
    voiceChatSetStatus('可以打字继续对话', 'idle');
    return;
  }
  voiceChatState.discardRecording = false;
  voiceChatState.chunks = [];
  voiceChatState.heardVoice = false;
  voiceChatSetStatus('我在听，请直接说…', 'listening');
  navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  }).then(function (stream) {
    if (!voiceChatState.active) {
      stream.getTracks().forEach(function (track) { try { track.stop(); } catch (e) { /* ignore */ } });
      return;
    }
    voiceChatState.stream = stream;
    var mimeType = typeof voicePickRecorderMime === 'function' ? voicePickRecorderMime() : '';
    var recorder;
    try { recorder = mimeType ? new MediaRecorder(stream, { mimeType: mimeType }) : new MediaRecorder(stream); }
    catch (e) {
      voiceChatDetachAudio();
      voiceChatAddBubble('assistant', '麦克风没有准备好，请检查权限后再试一次。');
      voiceChatSetStatus('轻点麦克风重试', 'idle');
      return;
    }
    voiceChatState.recorder = recorder;
    recorder.ondataavailable = function (event) {
      if (event.data && event.data.size > 0) voiceChatState.chunks.push(event.data);
    };
    recorder.onerror = function () {
      voiceChatState.listening = false;
      voiceChatDetachAudio();
      voiceChatAddBubble('assistant', '录音中断了，请轻点麦克风重新说。');
      voiceChatSetStatus('轻点麦克风重试', 'idle');
    };
    recorder.onstop = voiceChatFinishRecording;
    try { recorder.start(200); }
    catch (e) { recorder.start(); }
    voiceChatState.listening = true;
    voiceChatState.startedAt = Date.now();
    voiceChatState.lastVoiceAt = 0;
    voiceChatSetupAnalyser(stream);
    voiceChatMonitorVoice();
  }).catch(function (error) {
    voiceChatDetachAudio();
    var denied = error && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError');
    voiceChatAddBubble('assistant', denied ? '需要麦克风权限才能聊天。请在浏览器设置里允许后，再点麦克风。' : '麦克风没有打开，请轻点麦克风重试。');
    voiceChatSetStatus(denied ? '请允许麦克风权限' : '轻点麦克风重试', 'idle');
  });
}

function voiceChatStopListening(discard) {
  voiceChatState.discardRecording = !!discard;
  voiceChatState.listening = false;
  if (voiceChatState.monitorFrame) {
    try { cancelAnimationFrame(voiceChatState.monitorFrame); } catch (e) { /* ignore */ }
    voiceChatState.monitorFrame = null;
  }
  var recorder = voiceChatState.recorder;
  if (recorder && recorder.state !== 'inactive') {
    try { recorder.stop(); } catch (e) { voiceChatFinishRecording(); }
  } else if (!voiceChatState.processing) {
    voiceChatSetStatus('轻点麦克风重新说', 'idle');
  }
}

function voiceChatFinishRecording() {
  var chunks = voiceChatState.chunks.slice();
  var recorder = voiceChatState.recorder;
  var rawType = (recorder && recorder.mimeType) || 'audio/webm';
  var baseType = String(rawType).split(';')[0] || 'audio/webm';
  var heard = voiceChatState.heardVoice;
  var discarded = voiceChatState.discardRecording;
  voiceChatDetachAudio();
  voiceChatState.chunks = [];
  if (discarded || !voiceChatState.active) return;
  if (!chunks.length || !heard) {
    voiceChatAddBubble('assistant', '刚才没有听到声音。你直接说就行，我会自动识别。');
    voiceChatSetStatus('轻点麦克风再说一次', 'idle');
    return;
  }
  var blob = new Blob(chunks, { type: baseType });
  if (blob.size < 800) {
    voiceChatAddBubble('assistant', '这次录音太短了，再说完整一点就好。');
    voiceChatSetStatus('轻点麦克风再说一次', 'idle');
    return;
  }
  voiceChatState.processing = true;
  voiceChatSetStatus('让我想一想…', 'processing');
  voiceTranscribeBlob(blob).then(function (text) {
    if (!voiceChatState.active) return;
    voiceChatAddBubble('user', text);
    voiceChatProcessText(text);
  }).catch(function (error) {
    voiceChatState.processing = false;
    if (!voiceChatState.active) return;
    voiceChatAddBubble('assistant', '这次没有听清，再轻点麦克风说一遍吧。');
    voiceChatSetStatus('轻点麦克风重新说', 'idle');
    voiceChatState.lastError = String((error && error.message) || '');
  });
}

function voiceChatToggleMic() {
  if (!voiceChatState.active) return;
  if (voiceChatState.speaking) {
    voiceChatStopSpeaking();
    voiceChatBeginListening();
    return;
  }
  if (voiceChatState.listening) {
    voiceChatStopListening(false);
    return;
  }
  if (voiceChatState.processing) return;
  voiceChatBeginListening();
}

function openVoiceChat() {
  voiceChatEnsureUI();
  var layer = voiceChatLayer();
  layer.classList.add('is-open');
  layer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('voice-chat-open');
  voiceChatState.active = true;
  voiceChatState.pending = null;
  voiceChatState.processing = false;
  var box = document.getElementById('voiceChatMessages');
  if (box) box.innerHTML = '';
  voiceChatAddBubble('assistant', '你好，我是视忆。找东西、记东西、删东西，直接说就行。');
  voiceChatSetStatus('我在听，请直接说…', 'listening');
  voiceChatBeginListening();
  setTimeout(function () {
    var input = document.getElementById('voiceChatText');
    if (input) input.blur();
  }, 0);
}

function closeVoiceChat() {
  voiceChatStopSpeaking();
  voiceChatState.discardRecording = true;
  voiceChatStopListening(true);
  voiceChatDetachAudio();
  voiceChatState.active = false;
  voiceChatState.processing = false;
  var layer = voiceChatLayer();
  if (layer) {
    layer.classList.remove('is-open', 'is-listening', 'is-processing', 'is-speaking');
    layer.setAttribute('aria-hidden', 'true');
  }
  document.body.classList.remove('voice-chat-open');
}

function voiceChatLocationText(text) {
  return voiceNormalize(text)
    .replace(/^(放在|放到|存在|存到|在|位于)/, '')
    .replace(/^(这里|那里)/, '')
    .trim();
}

function voiceChatCreateItem(name, location, count) {
  var item = {
    id: uid(), name: name, kind: 'object', status: 'active', icon: '',
    category: voiceInferCategory(name), count: count || 1,
    location: location || '未设置位置', note: '语音对话添加',
    createdAt: todayISO(), expireDate: '', storage: '', doneNote: ''
  };
  DB.items.push(item);
  recordMemoryEvent(item, 'created', '通过语音对话添加');
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
  return item;
}

function voiceChatFindItems(query) {
  var q = voiceNormalize(query).toLowerCase();
  if (!q) return [];
  return activeItems().filter(function (item) {
    var name = String(item.name || '').toLowerCase();
    var location = String(item.location || '').toLowerCase();
    var category = String(item.category || '').toLowerCase();
    return name.indexOf(q) >= 0 || q.indexOf(name) >= 0 || location.indexOf(q) >= 0 || category.indexOf(q) >= 0;
  });
}

function voiceChatDeleteItem(item) {
  recordMemoryEvent(item, 'deleted', '通过语音对话删除');
  DB.items = DB.items.filter(function (x) { return x.id !== item.id; });
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
}

function voiceChatSearchReply(query) {
  var parsed = runMemorySearch(query);
  if (!parsed.results.length) return '我没有找到“' + query + '”。你可以换个名称，或者先告诉我它放在哪里。';
  var first = parsed.results[0].item;
  if (parsed.results.length === 1) {
    return first.name + '在' + (first.location || '一个还没有记录的位置') + '。';
  }
  var more = parsed.results.slice(1, 3).map(function (r) { return r.item.name; }).join('、');
  return '找到 ' + parsed.results.length + ' 条相关记忆。' + first.name + '在' + (first.location || '未记录位置') + (more ? '，另外还有' + more : '') + '。';
}

function voiceChatResolvePending(text) {
  var pending = voiceChatState.pending;
  if (!pending) return false;
  var norm = voiceNormalize(text);
  if (pending.type === 'add-location') {
    var location = voiceChatLocationText(norm);
    if (!location) {
      voiceChatReply('告诉我把它放在哪里就好，比如“玄关柜”。', { pending: pending });
      return true;
    }
    var added = voiceChatCreateItem(pending.name, location, pending.count);
    voiceChatReply('好，已经把' + added.name + '记在' + added.location + '。');
    return true;
  }
  if (pending.type === 'delete-confirm') {
    if (/^(确认|确定|是的|是|对|删除|删掉|可以|好|嗯)/.test(norm)) {
      voiceChatDeleteItem(pending.item);
      voiceChatReply('好，已经删除' + pending.item.name + '。');
    } else if (/^(取消|不要|不删|算了|不是|不用)/.test(norm)) {
      voiceChatReply('好，这次不删除。');
    } else {
      voiceChatReply('你回复“确认”或“取消”就可以。', { pending: pending });
    }
    return true;
  }
  if (pending.type === 'delete-choice') {
    var picked = pending.items.filter(function (item) {
      return norm.indexOf(String(item.name || '').toLowerCase()) >= 0;
    });
    if (picked.length === 1) {
      voiceChatReply('找到' + picked[0].name + '，在' + (picked[0].location || '未记录位置') + '。确定删除吗？', {
        pending: { type: 'delete-confirm', item: picked[0] }
      });
      return true;
    }
    if (/第一个|第一件|一/.test(norm) && pending.items[0]) {
      voiceChatReply('确定删除' + pending.items[0].name + '吗？', { pending: { type: 'delete-confirm', item: pending.items[0] } });
      return true;
    }
    voiceChatReply('我还没有确定是哪一件。请说出物品名称，比如“雨伞”。', { pending: pending });
    return true;
  }
  return false;
}

function voiceChatProcessText(raw) {
  var text = voiceNormalize(raw);
  if (!text) {
    voiceChatReply('我没有听清，再说一遍就好。');
    return;
  }
  if (voiceChatResolvePending(text)) return;
  if (/^(你好|嗨|在吗|早上好|晚上好)/.test(text)) {
    voiceChatReply('我在。想找东西、记物品，或者删除物品，直接告诉我就行。');
    return;
  }
  if (/你能做什么|怎么用|会什么/.test(text)) {
    voiceChatReply('我可以陪你把家里的东西聊明白：比如“雨伞在哪里”“添加两瓶牛奶放在冰箱”“删除体温计”。');
    return;
  }
  if (/^(谢谢|好的|知道了)/.test(text)) {
    voiceChatReply('不客气，需要我继续帮你找什么吗？');
    return;
  }
  var command = parseVoiceCommand(text);
  if (command.intent === 'add') {
    if (!command.name) {
      voiceChatReply('你想新增什么物品？比如“添加雨伞放在玄关柜”。');
      return;
    }
    if (!command.location || command.location === '未设置位置') {
      voiceChatReply('好，' + command.name + '要放在哪里？', {
        pending: { type: 'add-location', name: command.name, count: command.count || 1 }
      });
      return;
    }
    var item = voiceChatCreateItem(command.name, command.location, command.count || 1);
    voiceChatReply('已经记住：' + item.count + '件' + item.name + '，放在' + item.location + '。');
    return;
  }
  if (command.intent === 'delete') {
    if (!command.query) {
      voiceChatReply('你想删除哪件物品？直接说物品名称就行。');
      return;
    }
    var matches = voiceChatFindItems(command.query);
    if (!matches.length) {
      voiceChatReply('我没有找到“' + command.query + '”，所以先不删除。可以换个名称再试。');
      return;
    }
    if (matches.length === 1) {
      voiceChatReply('找到' + matches[0].name + '，在' + (matches[0].location || '未记录位置') + '。确定删除吗？', {
        pending: { type: 'delete-confirm', item: matches[0] }
      });
      return;
    }
    var names = matches.slice(0, 4).map(function (x) { return x.name + '（' + (x.location || '未记录位置') + '）'; }).join('、');
    voiceChatReply('找到 ' + matches.length + ' 件相关的：' + names + '。你要删除哪一件？', {
      pending: { type: 'delete-choice', items: matches.slice(0, 8) }
    });
    return;
  }
  var query = command.query || text;
  voiceChatState.lastQuery = query;
  memoryQ = query;
  if (typeof renderMemory === 'function') renderMemory();
  var input = document.getElementById('memorySearchInput');
  if (input) input.value = query;
  voiceChatReply(voiceChatSearchReply(query));
}

function voiceChatSubmitTyped() {
  var input = document.getElementById('voiceChatText');
  var text = input ? String(input.value || '').trim() : '';
  if (!text) return;
  if (input) input.value = '';
  if (voiceChatState.listening) voiceChatStopListening(true);
  if (voiceChatState.speaking) voiceChatStopSpeaking();
  voiceChatAddBubble('user', text);
  voiceChatProcessText(text);
}

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && voiceChatState.active) closeVoiceChat();
  });
}
