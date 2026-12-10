import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const voiceSource = fs.readFileSync(new URL('../js/voice.js', import.meta.url), 'utf8');
const chatSource = fs.readFileSync(new URL('../js/voice-chat.js', import.meta.url), 'utf8');
const DB = {
  items: [
    { id: 'umbrella', name: '雨伞', location: '玄关柜', category: '日用品', status: 'active' },
    { id: 'cable', name: '充电线', location: '卧室床头柜', category: '数码', status: 'active' }
  ],
  memoryEvents: []
};
let micRequests = 0;
let uidCounter = 0;
const fakeTrack = { readyState: 'live', stop: () => { fakeTrack.readyState = 'ended'; } };
const fakeStream = { getTracks: () => [fakeTrack] };
class FakeMediaRecorder {
  constructor(stream, options) {
    this.stream = stream;
    this.mimeType = options && options.mimeType || 'audio/webm';
    this.state = 'inactive';
  }
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; if (this.onstop) this.onstop(); }
}
class FakeAudioContext {
  constructor() { this.state = 'running'; }
  createMediaStreamSource() { return { connect: () => {} }; }
  createAnalyser() {
    return { fftSize: 1024, smoothingTimeConstant: 0, getByteTimeDomainData: () => {} };
  }
  close() { this.state = 'closed'; }
  resume() { this.state = 'running'; return Promise.resolve(); }
}
const context = vm.createContext({
  window: { addEventListener: () => {}, AudioContext: FakeAudioContext },
  document: { getElementById: () => null, addEventListener: () => {} },
  navigator: { mediaDevices: { getUserMedia: async () => { micRequests++; return fakeStream; } } },
  MediaRecorder: FakeMediaRecorder,
  Blob,
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  DB,
  uid: () => 'new-item-' + (++uidCounter),
  todayISO: () => '2026-12-06',
  recordMemoryEvent: (item, type, detail) => DB.memoryEvents.push({ itemId: item.id, type, detail }),
  saveDB: () => {},
  activeItems: () => DB.items.filter(item => item.status !== 'done'),
  runMemorySearch: query => ({
    results: DB.items.filter(item => item.name.includes(query) || item.location.includes(query))
      .map(item => ({ item, score: 1, direct: 1, hits: ['名称'], last: null }))
  }),
  renderMemory: () => {},
  daysUntil: () => 2,
  toast: () => {},
  setTimeout: () => 1,
  clearTimeout: () => {},
  console
});
vm.runInContext(voiceSource, context);
vm.runInContext(chatSource, context);

assert.equal(context.voiceChatFindItems('雨伞').length, 1);
assert.ok(context.voiceChatSearchReply('雨伞').includes('玄关柜'));

const created = context.voiceChatCreateItem('牛奶', '冰箱', 2);
assert.equal(created.name, '牛奶');
assert.equal(created.location, '冰箱');
assert.equal(created.category, '食品');
assert.equal(context.voiceChatState.lastTargetItemId, created.id);
created.expireDate = '2026-12-11';
assert.ok(context.voiceChatItemExpiryReply(created).includes('2 天'));

context.voiceChatState.active = false;
context.voiceChatProcessText('添加两瓶酸奶放在冰箱');
assert.ok(DB.items.some(item => item.name === '酸奶' && item.location === '冰箱' && item.count === 2));
context.voiceChatProcessText('把牛奶移到厨房');
assert.equal(created.location, '厨房');

const bread = context.voiceChatCreateItem('面包', '储物柜', 1);
context.voiceChatProcessText('把面包移到厨房，再添加两瓶豆浆放在冰箱');
assert.equal(context.voiceChatState.pending.type, 'multi-confirm');
assert.equal(bread.location, '储物柜');
context.voiceChatProcessText('确认');
assert.equal(bread.location, '厨房');
assert.ok(DB.items.some(item => item.name === '豆浆' && item.location === '冰箱' && item.count === 2));
context.voiceChatProcessText('撤销刚才操作');
assert.equal(DB.items.find(item => item.id === bread.id).location, '储物柜');
assert.ok(!DB.items.some(item => item.name === '豆浆'));

context.voiceChatProcessText('把面包移到厨房，再添加');
assert.equal(context.voiceChatState.pending.type, 'multi-confirm');
context.voiceChatProcessText('确认');
assert.equal(DB.items.find(item => item.id === bread.id).location, '储物柜', 'failed multi-action should roll back earlier steps');

context.voiceChatProcessText('牛奶改成12月20日过期');
assert.equal(DB.items.find(item => item.id === created.id).expireDate, '2026-12-20');
context.voiceChatProcessText('牛奶用掉一瓶');
assert.equal(DB.items.find(item => item.id === created.id).count, 1);

context.voiceChatState.pcmChunks = [new Float32Array([0, 0.1, -0.1, 0])];
context.voiceChatState.pcmSampleRate = 16000;
const wav = context.voiceChatEncodeWav();
assert.ok(wav && wav.size > 44);

context.voiceChatState.lastTargetItemId = 'cable';
assert.equal(context.voiceChatResolveFollowUp('它在哪里'), true);
context.voiceChatState.lastTargetItemId = created.id;
assert.equal(context.voiceChatResolveFollowUp('那牛奶呢'), true);
assert.ok(context.voiceChatSpeechThreshold() >= 0.016);
assert.equal(typeof context.voiceChatMonitorBargeIn, 'function');
assert.equal(typeof context.voiceChatStartNativeInterim, 'function');
assert.equal(typeof context.voiceChatPauseMicrophone, 'function');
assert.equal(typeof context.voiceChatRestoreUndo, 'function');


context.voiceChatState.pending = { type: 'add-location', name: '耳机', count: 1 };
context.voiceChatProcessText('放在书桌抽屉');
assert.equal(context.voiceChatState.pending, null);
assert.ok(DB.items.some(item => item.name === '耳机' && item.location === '书桌抽屉'));

const target = DB.items.find(item => item.name === '雨伞');
context.voiceChatState.pending = { type: 'delete-confirm', item: target };
context.voiceChatProcessText('确认删除');
assert.equal(context.voiceChatState.pending, null);
assert.ok(!DB.items.some(item => item.id === 'umbrella'));
assert.ok(DB.memoryEvents.some(event => event.type === 'deleted'));

context.voiceChatState.active = true;
context.voiceChatBeginListening();
await Promise.resolve();
await Promise.resolve();
assert.equal(micRequests, 1);
assert.equal(context.voiceChatState.listening, true);
context.voiceChatState.listening = false;
context.voiceChatState.recorder = null;
context.voiceChatBeginListening();
assert.equal(micRequests, 1, 'second turn should reuse the live microphone stream');
context.voiceChatPauseMicrophone();
assert.equal(context.voiceChatState.paused, true);
assert.equal(fakeTrack.readyState, 'ended');

console.log('voice chat tests: ok');
