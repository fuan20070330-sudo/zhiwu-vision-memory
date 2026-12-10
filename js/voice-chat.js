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
  sourceNode: null,
  processor: null,
  gainNode: null,
  monitorFrame: null,
  bargeFrame: null,
  pcmChunks: [],
  pcmSamples: 0,
  pcmSampleRate: 0,
  partialBusy: false,
  partialCount: 0,
  partialText: '',
  partialTurn: 0,
  lastPartialAt: 0,
  noiseFloor: 0.01,
  loudFrames: 0,
  bargeLoudSince: 0,
  bargeBlockUntil: 0,
  startedAt: 0,
  lastVoiceAt: 0,
  heardVoice: false,
  pending: null,
  lastQuery: '',
  lastReply: '',
  lastError: '',
  lastFailure: null,
  lastSearchItems: [],
  lastTargetItemId: '',
  lastUndo: null,
  suppressUndo: false,
  idleTimer: null,
  paused: false,
  ttsEnabled: true,
  ttsRate: 1.0,
  ttsVoiceName: '',
  nativeRecognition: null,
  nativeStreaming: false,
  nativeInterimDisabled: false,
  retryMode: ''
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
      ? '说完停顿一下，我会自动识别；也可以直接开口打断播报'
      : (mode === 'processing'
        ? '正在把语音变成文字…'
        : (mode === 'speaking' ? '直接说话可打断播报' : '不用反复点停止，像聊天一样说就行'));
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

function voiceChatSetLiveTranscript(text) {
  var el = document.getElementById('voiceChatLiveTranscript');
  if (!el) return;
  var value = String(text || '').trim();
  el.textContent = value;
  el.classList.toggle('has-text', !!value);
}

function voiceChatLoadPrefs() {
  try {
    var saved = JSON.parse(localStorage.getItem('zhiwu_voice_prefs') || '{}');
    if (saved && typeof saved === 'object') {
      if (saved.ttsEnabled !== undefined) voiceChatState.ttsEnabled = !!saved.ttsEnabled;
      if (saved.ttsRate) voiceChatState.ttsRate = Number(saved.ttsRate) || 1.0;
      if (saved.ttsVoiceName) voiceChatState.ttsVoiceName = String(saved.ttsVoiceName);
    }
  } catch (e) { /* ignore */ }
  voiceChatApplyPrefs();
}

function voiceChatSavePrefs() {
  try {
    localStorage.setItem('zhiwu_voice_prefs', JSON.stringify({
      ttsEnabled: voiceChatState.ttsEnabled,
      ttsRate: voiceChatState.ttsRate,
      ttsVoiceName: voiceChatState.ttsVoiceName
    }));
  } catch (e) { /* ignore */ }
}

function voiceChatApplyPrefs() {
  var mute = document.getElementById('voiceChatMuteBtn');
  var rate = document.getElementById('voiceChatRateBtn');
  var voice = document.getElementById('voiceChatVoiceBtn');
  if (mute) {
    mute.textContent = voiceChatState.ttsEnabled ? '播报开' : '已静音';
    mute.classList.toggle('is-off', !voiceChatState.ttsEnabled);
    mute.setAttribute('aria-pressed', voiceChatState.ttsEnabled ? 'true' : 'false');
  }
  if (rate) rate.textContent = '语速 ' + Number(voiceChatState.ttsRate).toFixed(1) + '×';
  if (voice) voice.textContent = voiceChatState.ttsVoiceName ? '音色：' + voiceChatState.ttsVoiceName.split(' ')[0] : '中文音色';
}

function voiceChatToggleMute() {
  voiceChatState.ttsEnabled = !voiceChatState.ttsEnabled;
  if (!voiceChatState.ttsEnabled) voiceChatStopSpeaking();
  voiceChatApplyPrefs();
  voiceChatSavePrefs();
  voiceChatScheduleIdle();
}

function voiceChatCycleRate() {
  var rates = [0.8, 1.0, 1.2, 1.4];
  var index = rates.indexOf(Number(voiceChatState.ttsRate));
  voiceChatState.ttsRate = rates[(index + 1) % rates.length];
  voiceChatApplyPrefs();
  voiceChatSavePrefs();
  voiceChatScheduleIdle();
}

function voiceChatChineseVoices() {
  if (!window.speechSynthesis || !window.speechSynthesis.getVoices) return [];
  return window.speechSynthesis.getVoices().filter(function (voice) {
    return /^zh(-|_)/i.test(String(voice.lang || '')) || /Chinese|中文|普通话|Huihui|Yaoyao|Xiaoxiao|Yunxi/i.test(String(voice.name || ''));
  });
}

function voiceChatCycleVoice() {
  var voices = voiceChatChineseVoices();
  if (!voices.length) {
    voiceChatAddBubble('assistant', '当前设备还没有可切换的中文音色，系统会继续使用默认音色。');
    return;
  }
  var current = -1;
  for (var i = 0; i < voices.length; i++) if (voices[i].name === voiceChatState.ttsVoiceName) current = i;
  var next = voices[(current + 1) % voices.length];
  voiceChatState.ttsVoiceName = next.name;
  voiceChatApplyPrefs();
  voiceChatSavePrefs();
  voiceChatSpeak('这是新的语音音色。');
  voiceChatScheduleIdle();
}

function voiceChatSelectedVoice() {
  var voices = voiceChatChineseVoices();
  for (var i = 0; i < voices.length; i++) if (voices[i].name === voiceChatState.ttsVoiceName) return voices[i];
  return null;
}

function voiceChatClearIdle() {
  if (voiceChatState.idleTimer) {
    clearTimeout(voiceChatState.idleTimer);
    voiceChatState.idleTimer = null;
  }
}

function voiceChatScheduleIdle(delay) {
  voiceChatClearIdle();
  if (!voiceChatState.active) return;
  voiceChatState.idleTimer = setTimeout(function () {
    voiceChatState.idleTimer = null;
    if (!voiceChatState.active) return;
    if (voiceChatState.listening || voiceChatState.processing || voiceChatState.speaking) {
      voiceChatScheduleIdle(10000);
      return;
    }
    voiceChatPauseMicrophone();
  }, delay || 30000);
}

function voiceChatPauseMicrophone() {
  voiceChatStopSpeaking();
  voiceChatState.discardRecording = true;
  voiceChatStopListening(true);
  voiceChatDetachAudio();
  voiceChatState.paused = true;
  voiceChatSetLiveTranscript('');
  voiceChatSetStatus('麦克风已暂停，点麦克风继续', 'idle');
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

function voiceChatClassifyFailure(error) {
  var message = String((error && error.message) || error || '语音识别失败');
  var status = Number(error && error.status) || 0;
  if (status === 429 || /次数过多|额度/.test(message)) {
    return { kind: 'quota', message: '今天的语音体验次数比较多，可以登录后再继续，或者稍后重试。' };
  }
  if (/网络|fetch|Failed to fetch|NetworkError|连接/.test(message)) {
    return { kind: 'network', message: '网络连接中断了，请检查网络后重试。' };
  }
  if (/没有识别到|没有听清|empty|无语音/.test(message)) {
    return { kind: 'empty', message: '这次没有听清，靠近麦克风再说一遍吧。' };
  }
  if (/音频|格式|录音/.test(message)) {
    return { kind: 'audio', message: '录音没有处理好，请重新说一遍。' };
  }
  return { kind: 'unknown', message: '语音识别没有成功，请再试一次。' };
}

function voiceChatAddFailureBubble(message, retryMode) {
  var box = document.getElementById('voiceChatMessages');
  if (!box) return;
  var row = document.createElement('div');
  row.className = 'voice-chat-row assistant';
  var avatar = document.createElement('span');
  avatar.className = 'voice-chat-avatar';
  avatar.textContent = '忆';
  var wrap = document.createElement('div');
  var bubble = document.createElement('div');
  bubble.className = 'voice-chat-bubble';
  bubble.textContent = message;
  var retry = document.createElement('button');
  retry.className = 'voice-chat-retry';
  retry.type = 'button';
  retry.textContent = '重试';
  retry.onclick = function () { voiceChatRetry(retryMode || 'voice'); };
  wrap.appendChild(bubble);
  wrap.appendChild(retry);
  row.appendChild(avatar);
  row.appendChild(wrap);
  box.appendChild(row);
  voiceChatScrollBottom();
}

function voiceChatRetry(mode) {
  voiceChatState.retryMode = mode || 'voice';
  voiceChatClearIdle();
  if (mode === 'typed') {
    var input = document.getElementById('voiceChatText');
    if (input) input.focus();
    return;
  }
  if (!voiceChatState.listening) {
    voiceChatState.paused = false;
    voiceChatBeginListening();
  }
}

function voiceChatAddResultCard(title, rows) {
  var box = document.getElementById('voiceChatMessages');
  if (!box) return null;
  var row = document.createElement('div');
  row.className = 'voice-chat-row assistant voice-chat-card-row';
  var avatar = document.createElement('span');
  avatar.className = 'voice-chat-avatar';
  avatar.textContent = '忆';
  var card = document.createElement('div');
  card.className = 'voice-chat-result-card';
  var heading = document.createElement('b');
  heading.textContent = String(title || '操作结果');
  card.appendChild(heading);
  (rows || []).forEach(function (entry) {
    if (!entry || !entry.value) return;
    var line = document.createElement('div');
    line.className = 'voice-chat-result-line';
    var label = document.createElement('span');
    label.textContent = String(entry.label || '');
    var value = document.createElement('strong');
    value.textContent = String(entry.value || '');
    line.appendChild(label);
    line.appendChild(value);
    card.appendChild(line);
  });
  row.appendChild(avatar);
  row.appendChild(card);
  box.appendChild(row);
  voiceChatScrollBottom();
  return card;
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
      '<div class="voice-chat-controls">' +
        '<button id="voiceChatMuteBtn" type="button" onclick="voiceChatToggleMute()">播报开</button>' +
        '<button id="voiceChatRateBtn" type="button" onclick="voiceChatCycleRate()">语速 1.0×</button>' +
        '<button id="voiceChatVoiceBtn" type="button" onclick="voiceChatCycleVoice()">中文音色</button>' +
      '</div>' +
      '<div id="voiceChatMessages" class="voice-chat-messages" aria-live="polite"></div>' +
      '<div class="voice-chat-stage">' +
        '<button id="voiceChatOrb" class="voice-chat-orb" type="button" aria-label="开始或结束说话" aria-pressed="false" onclick="voiceChatToggleMic()">' +
          '<span class="voice-chat-ring"></span>' +
          '<span class="voice-chat-mic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"></path></svg></span>' +
          '<span class="voice-chat-bars"><i></i><i></i><i></i></span>' +
        '</button>' +
        '<div id="voiceChatStatus" class="voice-chat-status">轻点麦克风，我们继续聊</div>' +
        '<div id="voiceChatLiveTranscript" class="voice-chat-live-transcript" aria-live="polite"></div>' +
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
  if (voiceChatState.bargeFrame) {
    try { cancelAnimationFrame(voiceChatState.bargeFrame); } catch (e) { /* ignore */ }
    voiceChatState.bargeFrame = null;
  }
  if (voiceChatState.stream) {
    voiceChatState.stream.getTracks().forEach(function (track) { try { track.stop(); } catch (e) { /* ignore */ } });
    voiceChatState.stream = null;
  }
  if (voiceChatState.processor) {
    try { voiceChatState.processor.disconnect(); } catch (e) { /* ignore */ }
    voiceChatState.processor.onaudioprocess = null;
    voiceChatState.processor = null;
  }
  if (voiceChatState.sourceNode) {
    try { voiceChatState.sourceNode.disconnect(); } catch (e) { /* ignore */ }
    voiceChatState.sourceNode = null;
  }
  if (voiceChatState.gainNode) {
    try { voiceChatState.gainNode.disconnect(); } catch (e) { /* ignore */ }
    voiceChatState.gainNode = null;
  }
  if (voiceChatState.audioContext) {
    try { voiceChatState.audioContext.close(); } catch (e) { /* ignore */ }
    voiceChatState.audioContext = null;
  }
  voiceChatState.analyser = null;
  voiceChatState.recorder = null;
  voiceChatState.chunks = [];
  voiceChatState.pcmChunks = [];
  voiceChatState.pcmSamples = 0;
  voiceChatState.partialText = '';
  voiceChatState.partialBusy = false;
  voiceChatState.partialCount = 0;
  voiceChatState.loudFrames = 0;
  voiceChatState.bargeLoudSince = 0;
}

function voiceChatStopSpeaking() {
  if (voiceChatState.bargeFrame) {
    try { cancelAnimationFrame(voiceChatState.bargeFrame); } catch (e) { /* ignore */ }
    voiceChatState.bargeFrame = null;
  }
  if (window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }
  voiceChatState.speaking = false;
  voiceChatState.bargeLoudSince = 0;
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
  if (!synth || !Utterance || !voiceChatState.ttsEnabled) { finish(); return; }
  voiceChatState.speaking = true;
  voiceChatState.bargeLoudSince = 0;
  voiceChatState.bargeBlockUntil = Date.now() + 520;
  voiceChatSetStatus('我在回答你', 'speaking');
  try { synth.cancel(); } catch (e) { /* ignore */ }
  var utter = new Utterance(String(text));
  utter.lang = 'zh-CN';
  utter.rate = Number(voiceChatState.ttsRate) || 1.0;
  utter.pitch = 1.02;
  var selectedVoice = voiceChatSelectedVoice();
  if (selectedVoice) utter.voice = selectedVoice;
  utter.onend = finish;
  utter.onerror = finish;
  try { synth.speak(utter); } catch (e) { finish(); return; }
  voiceChatMonitorBargeIn();
  setTimeout(finish, Math.min(15000, 2800 + String(text).length * 150));
}

function voiceChatReply(text, options) {
  var opts = options || {};
  voiceChatState.lastReply = String(text || '');
  voiceChatState.processing = false;
  voiceChatAddBubble('assistant', text);
  if (opts.card) voiceChatAddResultCard(opts.card.title, opts.card.rows);
  voiceChatState.pending = Object.prototype.hasOwnProperty.call(opts, 'pending') ? opts.pending : null;
  if (!voiceChatState.active) return;
  var resume = opts.resume !== false;
  voiceChatSpeak(text, function () {
    if (!voiceChatState.active) return;
    if (resume) {
      setTimeout(function () { if (voiceChatState.active && !voiceChatState.listening) voiceChatBeginListening(); }, 260);
    } else {
      voiceChatSetStatus('对话已暂停，点麦克风继续', 'idle');
      voiceChatScheduleIdle();
    }
  });
}

function voiceChatSetupAnalyser(stream) {
  if (voiceChatState.audioContext && voiceChatState.analyser) return;
  var AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  try {
    var ctx = new AudioCtor();
    var source = ctx.createMediaStreamSource(stream);
    var analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.72;
    source.connect(analyser);
    var processor = null;
    var gain = null;
    if (ctx.createScriptProcessor) {
      try {
        processor = ctx.createScriptProcessor(4096, 1, 1);
        gain = ctx.createGain();
        gain.gain.value = 0;
        processor.onaudioprocess = function (event) {
          if (!voiceChatState.listening) return;
          var input = event.inputBuffer.getChannelData(0);
          voiceChatState.pcmChunks.push(new Float32Array(input));
          voiceChatState.pcmSamples += input.length;
          voiceChatMaybeRequestPartial(Date.now());
        };
        source.connect(processor);
        processor.connect(gain);
        gain.connect(ctx.destination);
      } catch (e) {
        processor = null;
        gain = null;
      }
    }
    voiceChatState.audioContext = ctx;
    voiceChatState.analyser = analyser;
    voiceChatState.sourceNode = source;
    voiceChatState.processor = processor;
    voiceChatState.gainNode = gain;
    voiceChatState.pcmSampleRate = ctx.sampleRate || 16000;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
  } catch (e) {
    voiceChatState.audioContext = null;
    voiceChatState.analyser = null;
  }
}

function voiceChatRms(data) {
  var sum = 0;
  for (var i = 0; i < data.length; i++) {
    var v = (data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / data.length);
}

function voiceChatSpeechThreshold() {
  return Math.max(0.016, Math.min(0.045, voiceChatState.noiseFloor * 1.9 + 0.006));
}

function voiceChatMonitorVoice() {
  if (!voiceChatState.listening || !voiceChatState.analyser) return;
  var data = new Uint8Array(voiceChatState.analyser.fftSize);
  function tick() {
    if (!voiceChatState.listening || !voiceChatState.analyser) return;
    voiceChatState.analyser.getByteTimeDomainData(data);
    var rms = voiceChatRms(data);
    var now = Date.now();
    var elapsed = now - voiceChatState.startedAt;
    var threshold = voiceChatSpeechThreshold();
    if (!voiceChatState.heardVoice) {
      voiceChatState.noiseFloor = voiceChatState.noiseFloor * 0.9 + Math.min(rms, 0.03) * 0.1;
    }
    if (rms > threshold) {
      voiceChatState.loudFrames += 1;
      if (voiceChatState.loudFrames >= 3) {
        voiceChatState.heardVoice = true;
        voiceChatState.lastVoiceAt = now;
      }
    } else if (voiceChatState.loudFrames > 0) {
      voiceChatState.loudFrames -= 1;
    }
    if (voiceChatState.heardVoice && now - voiceChatState.lastVoiceAt > 900) {
      voiceChatStopListening(false);
      return;
    }
    if (!voiceChatState.heardVoice && elapsed > 7000) {
      voiceChatStopListening(false);
      return;
    }
    if (elapsed > 22000) {
      voiceChatStopListening(false);
      return;
    }
    voiceChatState.monitorFrame = requestAnimationFrame(tick);
  }
  voiceChatState.monitorFrame = requestAnimationFrame(tick);
}

function voiceChatMonitorBargeIn() {
  if (!voiceChatState.speaking || !voiceChatState.analyser) return;
  if (voiceChatState.bargeFrame) {
    try { cancelAnimationFrame(voiceChatState.bargeFrame); } catch (e) { /* ignore */ }
  }
  var data = new Uint8Array(voiceChatState.analyser.fftSize);
  function tick() {
    if (!voiceChatState.speaking || !voiceChatState.analyser || !voiceChatState.active) {
      voiceChatState.bargeFrame = null;
      return;
    }
    voiceChatState.analyser.getByteTimeDomainData(data);
    var rms = voiceChatRms(data);
    var now = Date.now();
    var threshold = Math.max(0.032, Math.min(0.09, voiceChatState.noiseFloor * 4.6 + 0.015));
    if (rms < threshold) {
      voiceChatState.noiseFloor = voiceChatState.noiseFloor * 0.985 + Math.min(rms, 0.05) * 0.015;
    }
    if (now >= voiceChatState.bargeBlockUntil && rms > threshold) {
      if (!voiceChatState.bargeLoudSince) voiceChatState.bargeLoudSince = now;
      if (now - voiceChatState.bargeLoudSince > 220) {
        voiceChatState.bargeLoudSince = 0;
        voiceChatStopSpeaking();
        voiceChatSetStatus('我在听，请直接说…', 'listening');
        voiceChatBeginListening();
        return;
      }
    } else {
      voiceChatState.bargeLoudSince = 0;
    }
    voiceChatState.bargeFrame = requestAnimationFrame(tick);
  }
  voiceChatState.bargeFrame = requestAnimationFrame(tick);
}

function voiceChatEncodeWav() {
  var chunks = voiceChatState.pcmChunks;
  if (!chunks.length) return null;
  var sourceRate = voiceChatState.pcmSampleRate || 16000;
  var targetRate = 16000;
  var total = 0;
  chunks.forEach(function (chunk) { total += chunk.length; });
  if (!total) return null;
  var merged = new Float32Array(total);
  var offset = 0;
  chunks.forEach(function (chunk) { merged.set(chunk, offset); offset += chunk.length; });
  var ratio = sourceRate / targetRate;
  var outLength = Math.max(1, Math.floor(merged.length / ratio));
  var samples = new Int16Array(outLength);
  for (var i = 0; i < outLength; i++) {
    var start = Math.floor(i * ratio);
    var end = Math.min(merged.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    var sum = 0;
    for (var j = start; j < end; j++) sum += merged[j];
    var value = Math.max(-1, Math.min(1, sum / (end - start)));
    samples[i] = value < 0 ? value * 0x8000 : value * 0x7fff;
  }
  var buffer = new ArrayBuffer(44 + samples.length * 2);
  var view = new DataView(buffer);
  function writeString(pointer, value) {
    for (var k = 0; k < value.length; k++) view.setUint8(pointer + k, value.charCodeAt(k));
  }
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  var pointer = 44;
  for (var n = 0; n < samples.length; n++) {
    view.setInt16(pointer, samples[n], true);
    pointer += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function voiceChatMaybeRequestPartial(now) {
  if (voiceChatState.nativeStreaming) return;
  if (!voiceChatState.listening || !voiceChatState.heardVoice || voiceChatState.partialBusy) return;
  if (voiceChatState.partialCount >= 2) return;
  var minSamples = (voiceChatState.pcmSampleRate || 16000) * 0.55;
  if (voiceChatState.pcmSamples < minSamples) return;
  if (now - voiceChatState.lastPartialAt < 2200) return;
  var turn = voiceChatState.partialTurn;
  var blob = voiceChatEncodeWav();
  if (!blob || blob.size < 1200) return;
  voiceChatState.lastPartialAt = now;
  voiceChatState.partialCount += 1;
  voiceChatState.partialBusy = true;
  voiceTranscribeBlob(blob).then(function (text) {
    if (!voiceChatState.active || !voiceChatState.listening || voiceChatState.partialTurn !== turn) return;
    voiceChatState.partialText = String(text || '').trim();
    if (voiceChatState.partialText) voiceChatSetLiveTranscript(voiceChatState.partialText);
  }).catch(function () {
    /* 实时字幕失败不影响最终整段识别 */
  }).then(function () {
    voiceChatState.partialBusy = false;
  });
}

function voiceChatStartNativeInterim() {
  if (voiceChatState.nativeRecognition || voiceChatState.nativeInterimDisabled) return;
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return;
  try {
    var recognition = new Recognition();
    voiceChatState.nativeRecognition = recognition;
    recognition.lang = 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onstart = function () { voiceChatState.nativeStreaming = true; };
    recognition.onresult = function (event) {
      var transcript = '';
      for (var i = 0; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      transcript = String(transcript || '').trim();
      if (transcript) voiceChatSetLiveTranscript(transcript);
    };
    recognition.onerror = function () {
      voiceChatState.nativeStreaming = false;
      voiceChatState.nativeInterimDisabled = true;
    };
    recognition.onend = function () {
      voiceChatState.nativeRecognition = null;
      voiceChatState.nativeStreaming = false;
      if (voiceChatState.listening && voiceChatState.active && !voiceChatState.nativeInterimDisabled) {
        setTimeout(function () { if (voiceChatState.listening) voiceChatStartNativeInterim(); }, 180);
      }
    };
    recognition.start();
  } catch (e) {
    voiceChatState.nativeRecognition = null;
    voiceChatState.nativeStreaming = false;
  }
}

function voiceChatStopNativeInterim() {
  var recognition = voiceChatState.nativeRecognition;
  voiceChatState.nativeRecognition = null;
  voiceChatState.nativeStreaming = false;
  if (recognition) {
    try { recognition.onend = null; recognition.abort(); } catch (e) { /* ignore */ }
  }
}

function voiceChatStreamLive() {
  if (!voiceChatState.stream) return false;
  var tracks = voiceChatState.stream.getTracks ? voiceChatState.stream.getTracks() : [];
  return tracks.some(function (track) { return track.readyState === 'live'; });
}

function voiceChatStartRecorder(stream) {
  voiceChatClearIdle();
  voiceChatSetupAnalyser(stream);
  var mimeType = typeof voicePickRecorderMime === 'function' ? voicePickRecorderMime() : '';
  var recorder;
  try { recorder = mimeType ? new MediaRecorder(stream, { mimeType: mimeType }) : new MediaRecorder(stream); }
  catch (e) {
    voiceChatAddBubble('assistant', '麦克风没有准备好，请检查权限后再试一次。');
    voiceChatSetStatus('轻点麦克风重试', 'idle');
    return;
  }
  voiceChatState.recorder = recorder;
  voiceChatState.chunks = [];
  voiceChatState.pcmChunks = [];
  voiceChatState.pcmSamples = 0;
  voiceChatState.partialBusy = false;
  voiceChatState.partialCount = 0;
  voiceChatState.partialText = '';
  voiceChatState.partialTurn += 1;
  voiceChatState.lastPartialAt = 0;
  voiceChatState.heardVoice = false;
  voiceChatState.loudFrames = 0;
  voiceChatState.lastVoiceAt = 0;
  voiceChatSetLiveTranscript('');
  recorder.ondataavailable = function (event) {
    if (event.data && event.data.size > 0) voiceChatState.chunks.push(event.data);
  };
  recorder.onerror = function () {
    voiceChatState.listening = false;
    voiceChatState.recorder = null;
    voiceChatAddBubble('assistant', '录音中断了，请轻点麦克风重新说。');
    voiceChatSetStatus('轻点麦克风重试', 'idle');
  };
  recorder.onstop = voiceChatFinishRecording;
  try { recorder.start(200); }
  catch (e) { recorder.start(); }
  voiceChatState.listening = true;
  voiceChatState.startedAt = Date.now();
  voiceChatMonitorVoice();
  voiceChatStartNativeInterim();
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
  voiceChatSetStatus('我在听，请直接说…', 'listening');
  if (voiceChatStreamLive()) {
    voiceChatStartRecorder(voiceChatState.stream);
    return;
  }
  voiceChatDetachAudio();
  navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  }).then(function (stream) {
    if (!voiceChatState.active) {
      stream.getTracks().forEach(function (track) { try { track.stop(); } catch (e) { /* ignore */ } });
      return;
    }
    voiceChatState.stream = stream;
    voiceChatStartRecorder(stream);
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
  voiceChatStopNativeInterim();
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
  voiceChatState.listening = false;
  voiceChatState.recorder = null;
  voiceChatState.chunks = [];
  voiceChatState.loudFrames = 0;
  if (discarded || !voiceChatState.active) { voiceChatSetLiveTranscript(''); return; }
  if (!chunks.length || !heard) {
    voiceChatScheduleIdle();
    voiceChatSetLiveTranscript('');
    voiceChatAddBubble('assistant', '刚才没有听到声音。你直接说就行，我会自动识别。');
    voiceChatSetStatus('轻点麦克风再说一次', 'idle');
    return;
  }
  var blob = new Blob(chunks, { type: baseType });
  if (blob.size < 800) {
    voiceChatScheduleIdle();
    voiceChatSetLiveTranscript('');
    voiceChatAddBubble('assistant', '这次录音太短了，再说完整一点就好。');
    voiceChatSetStatus('轻点麦克风再说一次', 'idle');
    return;
  }
  voiceChatState.processing = true;
  voiceChatSetStatus('让我想一想…', 'processing');
  voiceTranscribeBlob(blob).then(function (text) {
    voiceChatSetLiveTranscript('');
    if (!voiceChatState.active) return;
    voiceChatAddBubble('user', text);
    voiceChatProcessText(text);
  }).catch(function (error) {
    voiceChatState.processing = false;
    voiceChatSetLiveTranscript('');
    if (!voiceChatState.active) return;
    var failure = voiceChatClassifyFailure(error);
    voiceChatState.lastFailure = failure;
    voiceChatState.lastError = String((error && error.message) || '');
    voiceChatAddFailureBubble(failure.message, 'voice');
    voiceChatSetStatus(failure.kind === 'network' ? '网络异常，可点重试' : '轻点重试或重新说', 'idle');
    voiceChatScheduleIdle();
  });
}

function voiceChatToggleMic() {
  if (!voiceChatState.active) return;
  voiceChatClearIdle();
  if (voiceChatState.paused) {
    voiceChatState.paused = false;
    voiceChatBeginListening();
    return;
  }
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
  voiceChatState.paused = false;
  voiceChatState.nativeInterimDisabled = false;
  voiceChatLoadPrefs();
  voiceChatState.pending = null;
  voiceChatState.processing = false;
  voiceChatState.lastSearchItems = [];
  voiceChatState.lastTargetItemId = '';
  voiceChatState.noiseFloor = 0.01;
  var box = document.getElementById('voiceChatMessages');
  if (box) box.innerHTML = '';
  voiceChatSetLiveTranscript('');
  voiceChatAddBubble('assistant', '你好，我是视忆。找东西、记东西、删东西，直接说就行。');
  voiceChatSetStatus('我在听，请直接说…', 'listening');
  voiceChatBeginListening();
  voiceChatScheduleIdle();
  setTimeout(function () {
    var input = document.getElementById('voiceChatText');
    if (input) input.blur();
  }, 0);
}

function closeVoiceChat() {
  voiceChatClearIdle();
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
  voiceChatSetLiveTranscript('');
}

function voiceChatLocationText(text) {
  return voiceNormalize(text)
    .replace(/^(放在|放到|存在|存到|在|位于)/, '')
    .replace(/^(这里|那里)/, '')
    .trim();
}

function voiceChatClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function voiceChatRememberUndo(label) {
  if (voiceChatState.suppressUndo) return;
  voiceChatState.lastUndo = {
    label: String(label || '刚才的操作'),
    items: voiceChatClone(DB.items),
    memoryEvents: voiceChatClone(DB.memoryEvents || [])
  };
}

function voiceChatRestoreUndo() {
  if (!voiceChatState.lastUndo) return false;
  DB.items = voiceChatClone(voiceChatState.lastUndo.items);
  DB.memoryEvents = voiceChatClone(voiceChatState.lastUndo.memoryEvents);
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
  voiceChatState.lastUndo = null;
  return true;
}

function voiceChatCreateItem(name, location, count) {
  voiceChatRememberUndo('添加' + name);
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
  voiceChatState.lastTargetItemId = item.id;
  voiceChatState.lastSearchItems = [item];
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
  voiceChatRememberUndo('删除' + item.name);
  recordMemoryEvent(item, 'deleted', '通过语音对话删除');
  DB.items = DB.items.filter(function (x) { return x.id !== item.id; });
  voiceChatState.lastSearchItems = voiceChatState.lastSearchItems.filter(function (x) { return x.id !== item.id; });
  if (voiceChatState.lastTargetItemId === item.id) {
    voiceChatState.lastTargetItemId = voiceChatState.lastSearchItems[0] ? voiceChatState.lastSearchItems[0].id : '';
  }
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
}

function voiceChatSearchReply(query) {
  var parsed = runMemorySearch(query);
  voiceChatState.lastSearchItems = parsed.results.map(function (result) { return result.item; });
  if (!parsed.results.length) return '我没有找到“' + query + '”。你可以换个名称，或者先告诉我它放在哪里。';
  var first = parsed.results[0].item;
  voiceChatState.lastTargetItemId = first.id;
  if (parsed.results.length === 1) {
    return first.name + '在' + (first.location || '一个还没有记录的位置') + '。';
  }
  var more = parsed.results.slice(1, 3).map(function (r) { return r.item.name; }).join('、');
  return '找到 ' + parsed.results.length + ' 条相关记忆。' + first.name + '在' + (first.location || '未记录位置') + (more ? '，另外还有' + more : '') + '。';
}

function voiceChatCurrentTargetItem() {
  if (!voiceChatState.lastTargetItemId) return null;
  var items = activeItems();
  for (var i = 0; i < items.length; i++) {
    if (items[i].id === voiceChatState.lastTargetItemId) return items[i];
  }
  return null;
}

function voiceChatItemLocationReply(item) {
  voiceChatState.lastTargetItemId = item.id;
  return item.name + '在' + (item.location || '一个还没有记录的位置') + '。';
}

function voiceChatItemExpiryReply(item) {
  voiceChatState.lastTargetItemId = item.id;
  if (!item.expireDate || typeof daysUntil !== 'function') return item.name + '还没有记录保质期。';
  var days = daysUntil(item.expireDate);
  if (days === null) return item.name + '还没有记录保质期。';
  if (days < 0) return item.name + '已经过期 ' + Math.abs(days) + ' 天，请不要再使用。';
  if (days === 0) return item.name + '今天到期，建议尽快处理。';
  return item.name + '还有 ' + days + ' 天到期。';
}

function voiceChatMoveItem(item, location) {
  voiceChatRememberUndo('移动' + item.name);
  item.location = location || '未设置位置';
  if (typeof recordMemoryEvent === 'function') recordMemoryEvent(item, 'moved', '通过语音对话移动到' + item.location, item.location);
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
  voiceChatState.lastTargetItemId = item.id;
  voiceChatState.lastSearchItems = [item];
  return item;
}

function voiceChatFormatISO(date) {
  function pad(n) { return String(n).padStart(2, '0'); }
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function voiceChatParseExpiryDate(text) {
  var value = String(text || '').trim();
  var now = new Date();
  if (/后天/.test(value)) {
    now.setDate(now.getDate() + 2);
    return voiceChatFormatISO(now);
  }
  if (/明天/.test(value)) {
    now.setDate(now.getDate() + 1);
    return voiceChatFormatISO(now);
  }
  if (/今天/.test(value)) return voiceChatFormatISO(now);
  var full = value.match(/(\d{4})[年\/.\-](\d{1,2})[月\/.\-](\d{1,2})/);
  if (full) {
    var d1 = new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]));
    return isNaN(d1.getTime()) ? '' : voiceChatFormatISO(d1);
  }
  var short = value.match(/(\d{1,2})月(\d{1,2})日?/);
  if (short) {
    var d2 = new Date(now.getFullYear(), Number(short[1]) - 1, Number(short[2]));
    return isNaN(d2.getTime()) ? '' : voiceChatFormatISO(d2);
  }
  var iso = value.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return voiceChatFormatISO(new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
  return '';
}

function voiceChatSetItemExpiry(item, date) {
  voiceChatRememberUndo('修改' + item.name + '保质期');
  item.expireDate = date;
  recordMemoryEvent(item, 'updated', '通过语音对话修改保质期');
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
  voiceChatState.lastTargetItemId = item.id;
  return item;
}

function voiceChatConsumeItem(item, amount) {
  voiceChatRememberUndo('消耗' + item.name);
  var count = Math.max(1, Number(item.count) || 1);
  var used = Math.max(1, Number(amount) || 1);
  item.count = Math.max(0, count - used);
  if (item.count === 0) {
    item.status = 'done';
    item.doneNote = '通过语音对话用完';
    recordMemoryEvent(item, 'consumed', '通过语音对话用完');
  } else {
    recordMemoryEvent(item, 'updated', '通过语音对话消耗 ' + Math.min(used, count) + ' 件');
  }
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
  voiceChatState.lastTargetItemId = item.id;
  return item;
}

function voiceChatHandleItemCommand(raw) {
  var text = voiceNormalize(raw);
  var targetQuery = '';
  var item = null;
  var expiry = text.match(/^(?:把)?(.+?)(?:改成|改为|修改为)(.+?)(?:过期|到期)?$/);
  if (!expiry) expiry = text.match(/^(?:把)?(.+?)(?:的)?(?:保质期|到期日|过期时间)(?:改到|改成|改为|是|为|到)?(.+)$/);
  if (expiry) {
    targetQuery = expiry[1].replace(/^把/, '').trim();
    var date = voiceChatParseExpiryDate(expiry[2]);
    item = /^(它|这个|那个)$/.test(targetQuery) ? voiceChatCurrentTargetItem() : (voiceChatFindItems(targetQuery)[0] || null);
    if (!item) return { ok: false, handled: true, text: '没有找到“' + targetQuery + '”。' };
    if (!date) return { ok: false, handled: true, text: '我没有听清日期，请说“改成 12 月 20 日过期”。' };
    voiceChatSetItemExpiry(item, date);
    return { ok: true, handled: true, text: '已经把' + item.name + '的保质期改为' + date + '。', card: { title: '已修改保质期', rows: [{ label: '物品', value: item.name }, { label: '到期日', value: date }] } };
  }

  var consume = text.match(/^(?:把)?(.+?)(?:用掉|吃掉|喝掉|消耗|减少)([0-9一二两三四五六七八九十]+)?(瓶|盒|个|件|袋|包)?$/);
  if (consume) {
    targetQuery = consume[1].replace(/^把/, '').trim();
    item = /^(它|这个|那个)$/.test(targetQuery) ? voiceChatCurrentTargetItem() : (voiceChatFindItems(targetQuery)[0] || null);
    if (!item) return { ok: false, handled: true, text: '没有找到“' + targetQuery + '”。' };
    var amount = consume[2] ? voiceParseNumber(consume[2]) : 1;
    voiceChatConsumeItem(item, amount);
    return { ok: true, handled: true, text: item.count > 0 ? ('已记录：' + item.name + '还剩 ' + item.count + ' 件。') : ('已经记录' + item.name + '用完。'), card: { title: '数量已更新', rows: [{ label: '物品', value: item.name }, { label: '剩余', value: item.count + ' 件' }] } };
  }

  if (/(?:放进|放到|加入|共享到).*(?:家庭|共享)|家庭空间.*(?:共享|物品)/.test(text)) {
    return { ok: true, handled: true, text: '家庭空间里的物品本来就会由家庭成员共同管理，不需要单独移动。' };
  }
  return null;
}

function voiceChatResolveFollowUp(text) {
  var norm = voiceNormalize(text);
  var move = /^(添加|新增|增加|记录|加|删除|删掉|移除|去掉)/.test(norm) ? null : norm.match(/^(?:我)?(?:把)?(.+?)(?:移到|移动到|挪到|改放到|放到|放进|放入|放在)(.+)$/);
  if (move) {
    var moveQuery = move[1].replace(/^把/, '').trim();
    var moveLocation = voiceChatLocationText(move[2]).replace(/[吧呢啊]$/,'');
    var moveItems = voiceChatFindItems(moveQuery);
    if (!moveItems.length) {
      voiceChatReply('我没有找到要移动的“' + moveQuery + '”。');
      return true;
    }
    if (moveItems.length > 1) {
      voiceChatReply('找到多件相关物品，请说清楚要移动哪一件，例如“把雨伞放到门口”。');
      return true;
    }
    var moved = voiceChatMoveItem(moveItems[0], moveLocation);
    voiceChatReply('已经把' + moved.name + '移到' + moved.location + '。', { card: { title: '已更新位置', rows: [{ label: '物品', value: moved.name }, { label: '新位置', value: moved.location }] } });
    return true;
  }

  var expiry = norm.match(/^(?:那)?(.+?)(?:还有几天到期|还有几天过期|多久到期|什么时候过期|保质期还有多久)$/);
  if (expiry) {
    var expiryQuery = expiry[1].replace(/^把/, '').trim();
    var expiryItem = /^(它|这个|那个)$/.test(expiryQuery) ? voiceChatCurrentTargetItem() : (voiceChatFindItems(expiryQuery)[0] || null);
    if (expiryItem) {
      voiceChatReply(voiceChatItemExpiryReply(expiryItem), { card: { title: '保质期信息', rows: [{ label: '物品', value: expiryItem.name }, { label: '到期日', value: expiryItem.expireDate || '未记录' }] } });
      return true;
    }
  }

  if (/^(它|这个|那个)(?:呢|在哪里|在哪儿|放哪里|放哪儿|在哪|放哪)?$/.test(norm)) {
    var target = voiceChatCurrentTargetItem();
    if (target) {
      voiceChatReply(voiceChatItemLocationReply(target), { card: { title: '物品位置', rows: [{ label: '物品', value: target.name }, { label: '位置', value: target.location || '未记录位置' }] } });
    } else {
      voiceChatReply('你说的是哪件物品？告诉我名称，比如“雨伞”。');
    }
    return true;
  }

  var locate = norm.match(/^(?:那|那么)?(.+?)(?:呢|在哪里|在哪儿|放在哪里|放在哪儿|放哪里|放哪儿|在哪|放哪)$/);
  if (locate) {
    var ref = locate[1].replace(/^把/, '').trim();
    var located = /^(它|这个|那个)$/.test(ref) ? (voiceChatCurrentTargetItem() ? [voiceChatCurrentTargetItem()] : []) : voiceChatFindItems(ref);
    if (located.length) {
      voiceChatState.lastTargetItemId = located[0].id;
      voiceChatState.lastSearchItems = located;
      if (located.length === 1) {
        voiceChatReply(voiceChatItemLocationReply(located[0]), { card: { title: '物品位置', rows: [{ label: '物品', value: located[0].name }, { label: '位置', value: located[0].location || '未记录位置' }] } });
      } else {
        var locs = located.slice(0, 3).map(function (item) { return item.name + '在' + (item.location || '未记录位置'); }).join('、');
        voiceChatReply('找到 ' + located.length + ' 件相关的：' + locs + '。');
      }
      return true;
    }
  }
  return false;
}

function voiceChatResolvePending(text) {
  var pending = voiceChatState.pending;
  if (!pending) return false;
  var norm = voiceNormalize(text);
  if (pending.type === 'multi-confirm') {
    if (/^(确认|确定|执行|开始|是的|是|可以|好|嗯)/.test(norm)) {
      var parts = pending.parts.slice();
      voiceChatState.pending = null;
      voiceChatRunMultiActions(parts);
    } else if (/^(取消|不要|算了|不执行|不用)/.test(norm)) {
      voiceChatReply('好，多动作指令已取消。');
    } else {
      voiceChatReply('回复“确认”执行，或说“取消”。', { pending: pending });
    }
    return true;
  }
  if (pending.type === 'add-location') {
    var location = voiceChatLocationText(norm);
    if (!location) {
      voiceChatReply('告诉我把它放在哪里就好，比如“玄关柜”。', { pending: pending });
      return true;
    }
    var added = voiceChatCreateItem(pending.name, location, pending.count);
    voiceChatReply('好，已经把' + added.name + '记在' + added.location + '。', { card: { title: '已新增物品', rows: [{ label: '物品', value: added.name }, { label: '数量', value: added.count + ' 件' }, { label: '位置', value: added.location }] } });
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

function voiceChatSplitActions(text) {
  var parts = String(text || '').split(/\s*(?:然后|接着|再|并且|同时|顺便|，|,|；|;)\s*/)
    .map(function (part) { return part.trim(); })
    .filter(function (part) { return !!part; });
  return parts.length > 1 ? parts : [String(text || '').trim()];
}

function voiceChatExecuteMultiAction(raw, confirmed) {
  var text = voiceNormalize(raw);
  if (!text) return { ok: false, text: '有一项指令为空。' };
  var special = voiceChatHandleItemCommand(text);
  if (special && special.handled) return special;
  var move = /^(添加|新增|增加|记录|加|删除|删掉|移除|去掉)/.test(text) ? null : text.match(/^(?:我)?(?:把)?(.+?)(?:移到|移动到|挪到|改放到|放到|放进|放入|放在)(.+)$/);
  if (move) {
    var moveQuery = move[1].replace(/^把/, '').trim();
    var moveLocation = voiceChatLocationText(move[2]).replace(/[吧呢啊]$/,'');
    var moveItems = voiceChatFindItems(moveQuery);
    if (!moveItems.length) return { ok: false, text: '没有找到“' + moveQuery + '”。' };
    if (moveItems.length > 1) return { ok: false, text: '有多件“' + moveQuery + '”，无法确定要移动哪一件。' };
    voiceChatMoveItem(moveItems[0], moveLocation);
    return { ok: true, text: '已把' + moveItems[0].name + '移到' + moveItems[0].location + '。' };
  }

  var expiry = text.match(/^(?:那)?(.+?)(?:还有几天到期|还有几天过期|多久到期|什么时候过期|保质期还有多久)$/);
  if (expiry) {
    var expiryQuery = expiry[1].replace(/^把/, '').trim();
    var expiryItem = /^(它|这个|那个)$/.test(expiryQuery) ? voiceChatCurrentTargetItem() : (voiceChatFindItems(expiryQuery)[0] || null);
    if (expiryItem) return { ok: true, text: voiceChatItemExpiryReply(expiryItem) };
  }

  var command = parseVoiceCommand(text);
  if (command.intent === 'add') {
    if (!command.name) return { ok: false, text: '有一项没有听清物品名称。' };
    if (!command.location || command.location === '未设置位置') {
      return {
        ok: false,
        text: command.name + '缺少存放位置。',
        pending: { type: 'add-location', name: command.name, count: command.count || 1 }
      };
    }
    var item = voiceChatCreateItem(command.name, command.location, command.count || 1);
    return { ok: true, text: '已添加' + item.count + '件' + item.name + '到' + item.location + '。' };
  }
  if (command.intent === 'delete') {
    var matches = voiceChatFindItems(command.query);
    if (!matches.length) return { ok: false, text: '没有找到“' + command.query + '”。' };
    if (matches.length > 1) {
      return {
        ok: false,
        text: '找到多件相关物品，需要你确认删除哪一件。',
        pending: { type: 'delete-choice', items: matches.slice(0, 8) }
      };
    }
    if (!confirmed) {
      return {
        ok: false,
        text: '删除' + matches[0].name + '需要确认。',
        pending: { type: 'delete-confirm', item: matches[0] }
      };
    }
    voiceChatDeleteItem(matches[0]);
    return { ok: true, text: '已删除' + matches[0].name + '。' };
  }
  var query = command.query || text;
  voiceChatState.lastQuery = query;
  memoryQ = query;
  if (typeof renderMemory === 'function') renderMemory();
  var input = document.getElementById('memorySearchInput');
  if (input) input.value = query;
  return { ok: true, text: voiceChatSearchReply(query) };
}

function voiceChatMultiNeedsConfirm(parts) {
  return parts.some(function (part) {
    return /^(?:请|帮我|麻烦)?(?:添加|新增|增加|记录|加|删除|删掉|移除|去掉|把)/.test(part) ||
      /(?:移到|移动到|挪到|改放到|放到|放进|放入|放在)/.test(part);
  });
}

function voiceChatMultiPreview(parts) {
  return '我将依次执行：' + parts.map(function (part, index) {
    return (index + 1) + '. ' + part;
  }).join('；') + '。回复“确认”执行，或说“取消”。';
}

function voiceChatRunMultiActions(parts) {
  var beforeItems = voiceChatClone(DB.items);
  var beforeEvents = voiceChatClone(DB.memoryEvents || []);
  voiceChatState.lastUndo = {
    label: '多动作指令',
    items: voiceChatClone(beforeItems),
    memoryEvents: voiceChatClone(beforeEvents)
  };
  voiceChatState.suppressUndo = true;
  var replies = [];
  var failure = null;
  var pending = null;
  parts.forEach(function (part, index) {
    if (failure) return;
    var result = voiceChatExecuteMultiAction(part, true);
    if (!result.ok) {
      failure = '第 ' + (index + 1) + ' 步没有执行成功：' + result.text;
      pending = result.pending || null;
    } else if (result.text) {
      replies.push(result.text);
    }
  });
  voiceChatState.suppressUndo = false;
  if (failure) {
    DB.items = beforeItems;
    DB.memoryEvents = beforeEvents;
    saveDB();
    if (typeof renderMemory === 'function') renderMemory();
    voiceChatState.lastUndo = null;
    voiceChatReply(failure + ' 前面的操作已全部撤销。');
    return;
  }
  voiceChatReply(replies.join(' ') || '多动作指令已执行。', { card: { title: '多动作执行结果', rows: replies.slice(0, 6).map(function (text, index) { return { label: '步骤 ' + (index + 1), value: text }; }) } });
}

function voiceChatProcessMultiActions(text) {
  var parts = voiceChatSplitActions(text);
  if (parts.length < 2) return false;
  if (voiceChatMultiNeedsConfirm(parts)) {
    voiceChatReply(voiceChatMultiPreview(parts), {
      pending: { type: 'multi-confirm', parts: parts }
    });
    return true;
  }
  voiceChatRunMultiActions(parts);
  return true;
}
function voiceChatProcessText(raw) {
  var text = voiceNormalize(raw);
  if (!text) {
    voiceChatReply('我没有听清，再说一遍就好。');
    return;
  }
  if (voiceChatResolvePending(text)) return;
  if (/^(撤销|撤回|恢复刚才|撤销刚才|撤回刚才)/.test(text)) {
    if (voiceChatRestoreUndo()) voiceChatReply('已经撤销刚才的操作。');
    else voiceChatReply('现在没有可以撤销的操作。');
    return;
  }
  if (voiceChatProcessMultiActions(text)) return;
  var special = voiceChatHandleItemCommand(text);
  if (special && special.handled) { voiceChatReply(special.text, special.card ? { card: special.card } : {}); return; }
  if (voiceChatResolveFollowUp(text)) return;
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
    voiceChatReply('已经记住：' + item.count + '件' + item.name + '，放在' + item.location + '。', { card: { title: '已新增物品', rows: [{ label: '物品', value: item.name }, { label: '数量', value: item.count + ' 件' }, { label: '位置', value: item.location }] } });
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
  var searchText = voiceChatSearchReply(query);
  var firstResult = voiceChatState.lastSearchItems[0];
  var searchCard = firstResult ? { title: '记忆检索结果', rows: [{ label: '物品', value: firstResult.name }, { label: '位置', value: firstResult.location || '未记录位置' }, { label: '数量', value: (firstResult.count || 1) + ' 件' }] } : null;
  voiceChatReply(searchText, searchCard ? { card: searchCard } : {});
}

function voiceChatSubmitTyped() {
  voiceChatClearIdle();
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
