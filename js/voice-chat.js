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
  lastSearchItems: [],
  lastTargetItemId: ''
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
  if (!synth || !Utterance) { finish(); return; }
  voiceChatState.speaking = true;
  voiceChatState.bargeLoudSince = 0;
  voiceChatState.bargeBlockUntil = Date.now() + 520;
  voiceChatSetStatus('我在回答你', 'speaking');
  try { synth.cancel(); } catch (e) { /* ignore */ }
  var utter = new Utterance(String(text));
  utter.lang = 'zh-CN';
  utter.rate = 1.03;
  utter.pitch = 1.02;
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
    var threshold = Math.max(0.035, Math.min(0.065, voiceChatState.noiseFloor * 3.4 + 0.012));
    if (now >= voiceChatState.bargeBlockUntil && rms > threshold) {
      if (!voiceChatState.bargeLoudSince) voiceChatState.bargeLoudSince = now;
      if (now - voiceChatState.bargeLoudSince > 140) {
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

function voiceChatStreamLive() {
  if (!voiceChatState.stream) return false;
  var tracks = voiceChatState.stream.getTracks ? voiceChatState.stream.getTracks() : [];
  return tracks.some(function (track) { return track.readyState === 'live'; });
}

function voiceChatStartRecorder(stream) {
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
    voiceChatSetLiveTranscript('');
    voiceChatAddBubble('assistant', '刚才没有听到声音。你直接说就行，我会自动识别。');
    voiceChatSetStatus('轻点麦克风再说一次', 'idle');
    return;
  }
  var blob = new Blob(chunks, { type: baseType });
  if (blob.size < 800) {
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
  voiceChatState.lastSearchItems = [];
  voiceChatState.lastTargetItemId = '';
  voiceChatState.noiseFloor = 0.01;
  var box = document.getElementById('voiceChatMessages');
  if (box) box.innerHTML = '';
  voiceChatSetLiveTranscript('');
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
  voiceChatSetLiveTranscript('');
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
  item.location = location || '未设置位置';
  if (typeof recordMemoryEvent === 'function') recordMemoryEvent(item, 'moved', '通过语音对话移动到' + item.location, item.location);
  saveDB();
  if (typeof renderMemory === 'function') renderMemory();
  voiceChatState.lastTargetItemId = item.id;
  voiceChatState.lastSearchItems = [item];
  return item;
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
    voiceChatReply('已经把' + moved.name + '移到' + moved.location + '。');
    return true;
  }

  var expiry = norm.match(/^(?:那)?(.+?)(?:还有几天到期|还有几天过期|多久到期|什么时候过期|保质期还有多久)$/);
  if (expiry) {
    var expiryQuery = expiry[1].replace(/^把/, '').trim();
    var expiryItem = /^(它|这个|那个)$/.test(expiryQuery) ? voiceChatCurrentTargetItem() : (voiceChatFindItems(expiryQuery)[0] || null);
    if (expiryItem) {
      voiceChatReply(voiceChatItemExpiryReply(expiryItem));
      return true;
    }
  }

  if (/^(它|这个|那个)(?:呢|在哪里|在哪儿|放哪里|放哪儿|在哪|放哪)?$/.test(norm)) {
    var target = voiceChatCurrentTargetItem();
    if (target) {
      voiceChatReply(voiceChatItemLocationReply(target));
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
        voiceChatReply(voiceChatItemLocationReply(located[0]));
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

function voiceChatSplitActions(text) {
  var parts = String(text || '').split(/\s*(?:然后|接着|再|并且|同时|顺便|，|,|；|;)\s*/)
    .map(function (part) { return part.trim(); })
    .filter(function (part) { return !!part; });
  return parts.length > 1 ? parts : [String(text || '').trim()];
}

function voiceChatExecuteMultiAction(raw) {
  var text = voiceNormalize(raw);
  if (!text) return { text: '' };
  var move = /^(添加|新增|增加|记录|加|删除|删掉|移除|去掉)/.test(text) ? null : text.match(/^(?:我)?(?:把)?(.+?)(?:移到|移动到|挪到|改放到|放到|放进|放入|放在)(.+)$/);
  if (move) {
    var moveQuery = move[1].replace(/^把/, '').trim();
    var moveLocation = voiceChatLocationText(move[2]).replace(/[吧呢啊]$/,'');
    var moveItems = voiceChatFindItems(moveQuery);
    if (!moveItems.length) return { text: '没有找到“' + moveQuery + '”。' };
    if (moveItems.length > 1) return { text: '有多件“' + moveQuery + '”，请一次说清要移动哪一件。' };
    voiceChatMoveItem(moveItems[0], moveLocation);
    return { text: '已把' + moveItems[0].name + '移到' + moveItems[0].location + '。' };
  }

  var expiry = text.match(/^(?:那)?(.+?)(?:还有几天到期|还有几天过期|多久到期|什么时候过期|保质期还有多久)$/);
  if (expiry) {
    var expiryQuery = expiry[1].replace(/^把/, '').trim();
    var expiryItem = /^(它|这个|那个)$/.test(expiryQuery) ? voiceChatCurrentTargetItem() : (voiceChatFindItems(expiryQuery)[0] || null);
    if (expiryItem) return { text: voiceChatItemExpiryReply(expiryItem) };
  }

  var command = parseVoiceCommand(text);
  if (command.intent === 'add') {
    if (!command.name) return { text: '有一项没有听清物品名称。' };
    if (!command.location || command.location === '未设置位置') {
      return {
        text: '已准备添加' + command.name + '。',
        pending: { type: 'add-location', name: command.name, count: command.count || 1 }
      };
    }
    var item = voiceChatCreateItem(command.name, command.location, command.count || 1);
    return { text: '已添加' + item.count + '件' + item.name + '到' + item.location + '。' };
  }
  if (command.intent === 'delete') {
    var matches = voiceChatFindItems(command.query);
    if (!matches.length) return { text: '没有找到“' + command.query + '”。' };
    if (matches.length === 1) {
      return {
        text: '找到' + matches[0].name + '，在' + (matches[0].location || '未记录位置') + '。',
        pending: { type: 'delete-confirm', item: matches[0] }
      };
    }
    return {
      text: '找到多件相关物品，需要你确认删除哪一件。',
      pending: { type: 'delete-choice', items: matches.slice(0, 8) }
    };
  }
  var query = command.query || text;
  voiceChatState.lastQuery = query;
  memoryQ = query;
  if (typeof renderMemory === 'function') renderMemory();
  var input = document.getElementById('memorySearchInput');
  if (input) input.value = query;
  return { text: voiceChatSearchReply(query) };
}

function voiceChatProcessMultiActions(text) {
  var parts = voiceChatSplitActions(text);
  if (parts.length < 2) return false;
  var replies = [];
  var pending = null;
  parts.forEach(function (part) {
    var result = voiceChatExecuteMultiAction(part);
    if (result.text) replies.push(result.text);
    if (result.pending) pending = result.pending;
  });
  var reply = replies.join(' ');
  if (pending) voiceChatReply(reply, { pending: pending });
  else voiceChatReply(reply);
  return true;
}

function voiceChatProcessText(raw) {
  var text = voiceNormalize(raw);
  if (!text) {
    voiceChatReply('我没有听清，再说一遍就好。');
    return;
  }
  if (voiceChatResolvePending(text)) return;
  if (voiceChatProcessMultiActions(text)) return;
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
