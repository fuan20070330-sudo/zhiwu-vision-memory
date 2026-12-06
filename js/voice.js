/* =========================================================
   智物精管·视忆 —— 语音操作
   支持：查找物品、添加物品、删除物品
   ========================================================= */
var voiceRecognition = null;
var voiceListening = false;
var voiceFinalHandled = false;
var voiceManualStop = false;
var voiceStarting = false;
var voiceRetryCount = 0;
var voiceRetryTimer = null;
var voiceMediaRecorder = null;
var voiceRecordingStream = null;
var voiceServerRecording = false;
var voiceServerStarting = false;
var voiceAudioChunks = [];
var voiceRecordTimer = null;
var voiceRetryScheduled = false;
var voiceLastError = "";

function voiceSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}
function voiceIsEmbeddedBrowser() {
  return /MicroMessenger|QQ\/|Weibo|AlipayClient|DingTalk|baiduboxapp/i.test((navigator && navigator.userAgent) || '');
}
function voiceNormalize(text) {
  return String(text || '')
    .replace(/[，。！？、,.!?；;：:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function voiceParseNumber(text) {
  var map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  if (/^\d+$/.test(text)) return parseInt(text, 10);
  if (text === '十') return 10;
  if (/^十[一二三四五六七八九]$/.test(text)) return 10 + map[text.slice(1)];
  if (/^[一二两三四五六七八九]十$/.test(text)) return map[text[0]] * 10;
  if (/^[一二两三四五六七八九]十[一二三四五六七八九]$/.test(text)) return map[text[0]] * 10 + map[text[2]];
  return map[text] || 1;
}
function voiceInferCategory(name) {
  var n = String(name || '');
  if (/充电|数据线|耳机|鼠标|键盘|平板|手机|电脑|相机|音箱|硬盘|U盘/i.test(n)) return '数码';
  if (/药|胶囊|颗粒|片|口服液|创可贴|体温计/i.test(n)) return '药品';
  if (/牛奶|酸奶|面包|饼干|水果|苹果|香蕉|饮料|茶|咖啡|米|面|油|盐|酱|食品|零食/i.test(n)) return '食品';
  if (/雨伞|伞|杯|纸巾|洗发|沐浴|牙膏|牙刷|毛巾|剪刀|指甲|日用品/i.test(n)) return '日用品';
  if (/笔|本|纸|书|文具|订书机|胶带/i.test(n)) return '文具';
  if (/衣|裤|鞋|袜|帽|围巾|手套/i.test(n)) return '衣物';
  if (/螺丝|扳手|钳|锤|工具/i.test(n)) return '工具';
  if (/锅|碗|盘|刀|筷|厨具/i.test(n)) return '厨具';
  if (/证件|身份证|护照|票据|发票|钥匙/i.test(n)) return '证件票据';
  if (/球|拍|帐篷|户外|运动/i.test(n)) return '运动户外';
  if (/吹风|电饭|电水|微波|小家电/i.test(n)) return '小家电';
  return '其他';
}
function voiceParseAddCommand(text) {
  var body = text
    .replace(/^(请|帮我|麻烦)?(添加|新增|增加|记录|加)(一个|一件|物品)?/, '')
    .replace(/^物品/, '')
    .trim();
  var count = 1;
  var countMatch = body.match(/^([0-9一二两三四五六七八九十]+)(个|件|瓶|盒|包|袋)/);
  if (countMatch) {
    count = Math.max(1, voiceParseNumber(countMatch[1]));
    body = body.slice(countMatch[0].length).trim();
  }
  var location = '未设置位置';
  var name = body;
  var locMatch = body.match(/^(.+?)(?:放在|放到|存到|存入|收纳到|置于)(.+)$/);
  if (!locMatch) locMatch = body.match(/^(.+?)在(.+)$/);
  if (locMatch) {
    name = locMatch[1].trim();
    location = locMatch[2].trim() || '未设置位置';
  }
  name = name.replace(/^(一个|一件)/, '').trim();
  return { intent: 'add', name: name, location: location, count: count };
}
function parseVoiceCommand(raw) {
  var text = voiceNormalize(raw);
  var lower = text.toLowerCase();
  if (!text) return { intent: 'empty', query: '' };
  if (/^(请|帮我|麻烦)?(添加|新增|增加|记录|加)/.test(text) || /添加物品|新增物品|增加物品/.test(text)) {
    return voiceParseAddCommand(text);
  }
  if (/^(删除|删掉|移除|去掉)/.test(text) || /删掉$|删除$/.test(text)) {
    var del = text
      .replace(/^把/, '')
      .replace(/^(请|帮我|麻烦)?(删除|删掉|移除|去掉)/, '')
      .replace(/(这个|那个)?(删掉|删除|移除|去掉)$/, '')
      .trim();
    return { intent: 'delete', query: del };
  }
  var search = text
    .replace(/^(请|帮我|麻烦)?(查找|搜索|找一下|找|查一下|查)/, '')
    .replace(/在哪里|在哪儿|在哪|放在哪里|放在哪儿|放在哪/g, '')
    .replace(/的位置$/, '')
    .replace(/^物品/, '')
    .trim();
  return { intent: 'search', query: search || text };
}
function voiceHandleTypedCommand(raw) {
  var command = parseVoiceCommand(raw);
  if (command.intent !== 'add' && command.intent !== 'delete') return false;
  runVoiceCommand(raw);
  return true;
}
function voiceSetStatus(text, tone) {
  var el = document.getElementById('voiceStatus');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'voice-status' + (tone ? ' ' + tone : '');
}
function voiceSetListening(active) {
  voiceListening = !!active;
  var btn = document.getElementById('voiceSearchBtn');
  if (btn) {
    btn.classList.toggle('listening', voiceListening);
    btn.setAttribute('aria-pressed', voiceListening ? 'true' : 'false');
    btn.title = voiceListening ? '停止语音识别' : '语音添加、删除或查找物品';
  }
}
function voiceClearRetryTimer() {
  if (voiceRetryTimer) { clearTimeout(voiceRetryTimer); voiceRetryTimer = null; }
  voiceRetryScheduled = false;
}
function stopVoiceRecognition(userInitiated) {
  voiceManualStop = true;
  voiceClearRetryTimer();
  if (voiceRecognition) {
    try { voiceRecognition.abort(); } catch (e) { /* ignore */ }
    voiceRecognition = null;
  }
  voiceSetListening(false);
  if (userInitiated) voiceSetStatus('已停止聆听。');
}
function voiceIsMobile() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test((navigator && navigator.userAgent) || '');
}
function voiceMaxRetries() {
  return voiceIsMobile() ? 0 : 2;
}
function voiceScheduleRetry() {
  if (voiceRetryScheduled) return;
  if (voiceRetryCount >= voiceMaxRetries()) return;
  voiceRetryScheduled = true;
  voiceRetryCount++;
  voiceSetStatus('浏览器中断了识别，正在自动重试…');
  voiceClearRetryTimer();
  voiceRetryScheduled = true;
  voiceRetryTimer = setTimeout(function () {
    voiceRetryScheduled = false;
    startVoiceRecognition({ retryCount: voiceRetryCount });
  }, 450);
}
function voiceFallbackToInput(message) {
  voiceSetStatus((message || '网页语音识别暂不可用。') + ' 已切换到输入框，请点击输入框后使用手机键盘上的麦克风。', 'warn');
  var input = document.getElementById('memorySearchInput');
  if (input) {
    input.focus();
    input.select();
  }
}
function voiceServerEndpoint() {
  return String((window.APP_CONFIG && window.APP_CONFIG.VOICE_ENDPOINT) || '').trim();
}
function voiceStopRecordingStream() {
  if (voiceRecordTimer) { clearTimeout(voiceRecordTimer); voiceRecordTimer = null; }
  if (voiceRecordingStream) {
    voiceRecordingStream.getTracks().forEach(function (track) { try { track.stop(); } catch (e) { /* ignore */ } });
    voiceRecordingStream = null;
  }
  voiceMediaRecorder = null;
  voiceAudioChunks = [];
  voiceServerRecording = false;
  voiceServerStarting = false;
}
function voicePickRecorderMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
  return '';
}
function voiceBlobToDataUrl(blob) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result || '')); };
    reader.onerror = function () { reject(new Error('录音读取失败')); };
    reader.readAsDataURL(blob);
  });
}
function voiceTranscribeBlob(blob) {
  var endpoint = voiceServerEndpoint();
  if (!endpoint) return Promise.reject(new Error('未配置语音转写服务'));
  var safeType = String(blob.type || 'audio/webm').split(';')[0] || 'audio/webm';
  var safeBlob = blob.type === safeType ? blob : new Blob([blob], { type: safeType });
  return voiceBlobToDataUrl(safeBlob).then(function (audio) {
    return (window.Cloud && Cloud.validToken ? Cloud.validToken() : Promise.resolve('')).then(function (token) {
      var cfg = window.APP_CONFIG || {};
      var headers = { 'Content-Type': 'application/json', 'apikey': cfg.SUPABASE_ANON_KEY || '' };
      if (token) headers.Authorization = 'Bearer ' + token;
      else headers['x-zhiwu-client'] = 'web';
      return fetch(endpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({ audio: audio, mimeType: blob.type || 'audio/webm' })
      }).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
          if (!res.ok || !data || data.ok === false) {
            var err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
            err.status = res.status;
            err.code = data && data.code;
            throw err;
          }
          var transcript = String(data.text || '').trim();
          if (!transcript) throw new Error('没有识别到语音内容');
          return transcript;
        });
      });
    });
  });
}
function voiceStopServerRecording() {
  if (!voiceServerRecording && !voiceServerStarting) return;
  voiceServerStarting = false;
  if (voiceRecordTimer) { clearTimeout(voiceRecordTimer); voiceRecordTimer = null; }
  var recorder = voiceMediaRecorder;
  if (recorder && recorder.state !== 'inactive') {
    try { recorder.stop(); } catch (e) { voiceStopRecordingStream(); voiceSetListening(false); }
  } else {
    voiceStopRecordingStream();
    voiceSetListening(false);
  }
}
function voiceStartServerRecording() {
  if (voiceServerRecording || voiceServerStarting) { voiceStopServerRecording(); return; }
  if (!voiceServerEndpoint()) {
    voiceFallbackToInput('未配置后端语音转写服务。');
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    voiceFallbackToInput('当前浏览器不支持录音上传。');
    return;
  }
  voiceServerStarting = true;
  voiceSetStatus('正在请求麦克风…');
  navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
    voiceRecordingStream = stream;
    voiceAudioChunks = [];
    var mimeType = voicePickRecorderMime();
    var recorder = mimeType ? new MediaRecorder(stream, { mimeType: mimeType }) : new MediaRecorder(stream);
    voiceMediaRecorder = recorder;
    recorder.ondataavailable = function (event) {
      if (event.data && event.data.size > 0) voiceAudioChunks.push(event.data);
    };
    recorder.onerror = function () {
      voiceStopRecordingStream();
      voiceSetListening(false);
      voiceFallbackToInput('录音失败，请检查麦克风权限。');
    };
    recorder.onstop = function () {
      var chunks = voiceAudioChunks.slice();
      var type = recorder.mimeType || mimeType || 'audio/webm';
      voiceStopRecordingStream();
      voiceSetListening(false);
      if (!chunks.length) {
        voiceFallbackToInput('没有录到声音。');
        return;
      }
      var blob = new Blob(chunks, { type: type });
      if (blob.size < 500) {
        voiceFallbackToInput('录音太短，请重新尝试。');
        return;
      }
      voiceSetStatus('正在转写语音…');
      voiceTranscribeBlob(blob).then(function (text) {
        voiceSetStatus('识别到：' + text);
        runVoiceCommand(text);
      }).catch(function (error) {
        var message = String((error && error.message) || '语音转写失败');
        voiceFallbackToInput('语音转写失败：' + message);
      });
    };
    recorder.start();
    voiceServerStarting = false;
    voiceServerRecording = true;
    voiceSetListening(true);
    voiceSetStatus('正在录音…说完后再次点击麦克风停止');
    voiceRecordTimer = setTimeout(function () { if (voiceServerRecording) voiceStopServerRecording(); }, 15000);
  }).catch(function () {
    voiceStopRecordingStream();
    voiceSetListening(false);
    voiceFallbackToInput('麦克风权限未开启或设备不可用。');
  });
}function startVoiceRecognition(options) {
  if (voiceIsMobile() && voiceServerEndpoint() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined') {
    voiceStartServerRecording();
    return;
  }
  if (!voiceSupported()) {
    voiceFallbackToInput('当前浏览器不支持网页语音识别。');
    return;
  }
  if (voiceIsMobile() && voiceIsEmbeddedBrowser()) {
    voiceFallbackToInput('当前内置浏览器不支持网页语音。请在系统浏览器打开，或直接使用键盘麦克风。');
    return;
  }
  if (voiceListening || voiceStarting) { stopVoiceRecognition(true); return; }
  var opts = options || {};
  var mobile = voiceIsMobile();
  voiceRetryCount = opts.retryCount || 0;
  voiceManualStop = false;
  voiceFinalHandled = false;
  voiceLastError = '';
  voiceClearRetryTimer();
  voiceStarting = true;
  voiceSetStatus(voiceRetryCount ? '正在重新启动语音识别…' : '正在启动语音识别…');
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = new Recognition();
  voiceRecognition = recognition;
  recognition.lang = 'zh-CN';
  recognition.continuous = !mobile;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onstart = function () {
    voiceStarting = false;
    voiceSetListening(true);
    voiceSetStatus('正在听…可说：查找雨伞 / 添加雨伞放在玄关柜 / 删除雨伞');
  };
  recognition.onresult = function (event) {
    var transcript = '';
    var isFinal = false;
    for (var i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    transcript = voiceNormalize(transcript);
    if (transcript) voiceSetStatus('识别中：' + transcript);
    if (isFinal && !voiceFinalHandled) {
      voiceFinalHandled = true;
      voiceManualStop = true;
      runVoiceCommand(transcript);
      try { recognition.stop(); } catch (e) { /* ignore */ }
      voiceSetListening(false);
    }
  };
  recognition.onnomatch = function () {
    voiceSetStatus('没有听清，请再说一次。', 'warn');
  };
  recognition.onerror = function (event) {
    voiceStarting = false;
    voiceSetListening(false);
    if (voiceManualStop || voiceFinalHandled) return;
    voiceLastError = event.error || '';
    if (event.error === 'aborted' || event.error === 'network') {
      if (voiceRetryCount < voiceMaxRetries()) {
        voiceScheduleRetry();
      } else if (mobile) {
        voiceFallbackToInput('手机浏览器未能启动语音服务，请确认麦克风权限和网络。');
      } else {
        voiceSetStatus(event.error === 'network' ? '语音识别网络不可用，请检查网络后重试。' : '语音识别被浏览器中断，请再点一次麦克风。', 'warn');
      }
      return;
    }
    var map = {
      'not-allowed': '麦克风权限未开启，请在浏览器设置中允许麦克风。',
      'no-speech': '没有听到语音，请靠近麦克风再试一次。',
      'audio-capture': '没有找到可用麦克风。',
      'network': '语音识别网络不可用，请检查网络后重试。',
      'aborted': '语音识别未成功启动，请检查权限和网络后重试。'
    };
    voiceSetStatus(map[event.error] || ('语音识别失败：' + event.error), 'warn');
  };
  recognition.onend = function () {
    voiceStarting = false;
    voiceSetListening(false);
    if (voiceManualStop || voiceFinalHandled || voiceRetryScheduled) return;
    if (voiceLastError) return;
    if (mobile) {
      voiceSetStatus('没有识别到语音，请重新点击麦克风并立即说出指令。', 'warn');
      return;
    }
    if (voiceRetryCount < voiceMaxRetries()) {
      voiceScheduleRetry();
    } else {
      voiceFallbackToInput('语音服务多次中断。');
    }
  };
  try {
    recognition.start();
  } catch (e) {
    voiceStarting = false;
    voiceSetListening(false);
    if (mobile) voiceFallbackToInput('手机浏览器无法启动语音识别。');
    else voiceSetStatus('语音识别启动失败，请稍后重试。', 'warn');
  }
}
function toggleVoiceRecognition() {
  if (voiceServerRecording || voiceServerStarting) { voiceStopServerRecording(); return; }
  if (voiceListening || voiceStarting) stopVoiceRecognition(true);
  else startVoiceRecognition();
}
function voiceRefreshStatus(text, tone) {
  setTimeout(function () { voiceSetStatus(text, tone); }, 0);
}
function runVoiceCommand(raw) {
  var command = parseVoiceCommand(raw);
  if (command.intent === 'empty') {
    voiceSetStatus('没有识别到有效指令。', 'warn');
    return;
  }
  if (command.intent === 'add') {
    if (!command.name) {
      voiceSetStatus('请说出要添加的物品，例如“添加雨伞放在玄关柜”。', 'warn');
      return;
    }
    var item = {
      id: uid(), name: command.name, kind: 'object', status: 'active', icon: '',
      category: voiceInferCategory(command.name), count: command.count || 1,
      location: command.location || '未设置位置', note: '语音添加',
      createdAt: todayISO(), expireDate: '', storage: '', doneNote: ''
    };
    DB.items.push(item);
    recordMemoryEvent(item, 'created', '通过语音添加');
    saveDB();
    if (typeof renderMemory === 'function') renderMemory();
    var addText = '已添加：' + item.name + '，位置：' + item.location;
    voiceRefreshStatus(addText, 'ok');
    toast(addText);
    return;
  }
  if (command.intent === 'delete') {
    if (!command.query) {
      voiceSetStatus('请说出要删除的物品名称，例如“删除雨伞”。', 'warn');
      return;
    }
    openVoiceDeleteConfirm(command.query);
    return;
  }
  var query = command.query || '';
  memoryQ = query;
  if (typeof renderMemory === 'function') renderMemory();
  var input = document.getElementById('memorySearchInput');
  if (input) input.value = query;
  voiceRefreshStatus('正在查找：' + query);
}
function openVoiceDeleteConfirm(query) {
  var q = voiceNormalize(query).toLowerCase();
  var matches = activeItems().filter(function (item) {
    var name = String(item.name || '').toLowerCase();
    var location = String(item.location || '').toLowerCase();
    var note = String(item.note || '').toLowerCase();
    return name.indexOf(q) >= 0 || q.indexOf(name) >= 0 || location.indexOf(q) >= 0 || note.indexOf(q) >= 0;
  });
  if (!matches.length) {
    voiceSetStatus('没有找到要删除的物品：' + query, 'warn');
    toast('没有找到：' + query);
    return;
  }
  var html = modalHead('🎙️ 语音删除确认');
  if (matches.length === 1) {
    var item = matches[0];
    html += '<div class="voice-delete-copy">找到物品 <b>' + esc(item.name) + '</b>，位置：' + esc(item.location || '未设置位置') + '</div>';
    html += '<div class="voice-delete-actions"><button class="btn btn-danger" onclick="voiceDeleteItem(\'' + item.id + '\')">确认删除</button><button class="btn btn-ghost" onclick="voiceCancelDelete()">取消</button></div>';
  } else {
    html += '<div class="voice-delete-copy">找到 ' + matches.length + ' 件相关物品，请选择要删除的一项：</div><div class="voice-delete-list">';
    matches.slice(0, 8).forEach(function (item) {
      html += '<button class="voice-delete-option" onclick="voiceDeleteItem(\'' + item.id + '\')"><span>' + fallbackIcon(item) + ' ' + esc(item.name) + '</span><small>' + esc(item.location || '未设置位置') + '</small></button>';
    });
    html += '</div><button class="btn btn-ghost btn-block" onclick="voiceCancelDelete()">取消</button>';
  }
  openModal(html, true);
}
function voiceCancelDelete() {
  closeModal();
  voiceSetStatus('已取消删除。');
}
function voiceDeleteItem(id) {
  var removed = null;
  DB.items.forEach(function (item) { if (item.id === id) removed = item; });
  if (!removed) { closeModal(); voiceSetStatus('物品不存在或已被删除。', 'warn'); return; }
  recordMemoryEvent(removed, 'deleted', '通过语音删除');
  DB.items = DB.items.filter(function (item) { return item.id !== id; });
  saveDB();
  closeModal();
  if (typeof renderMemory === 'function') renderMemory();
  voiceRefreshStatus('已删除：' + removed.name, 'ok');
  toast('已删除：' + removed.name);
}
function voiceMemoryButtonHTML() {
  return '<button class="voice-search-btn" id="voiceSearchBtn" type="button" aria-label="打开视忆语音对话" aria-pressed="false" title="像聊天一样找、记、删物品" onclick="openVoiceChat()"><span class="voice-mic-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"></path></svg></span></button>';
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('hashchange', function () {
    if (currentView && currentView() !== 'memory') stopVoiceRecognition();
  });
}