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
const context = vm.createContext({
  window: { addEventListener: () => {} },
  document: { getElementById: () => null, addEventListener: () => {} },
  navigator: {},
  DB,
  uid: () => 'new-item',
  todayISO: () => '2026-12-06',
  recordMemoryEvent: (item, type, detail) => DB.memoryEvents.push({ itemId: item.id, type, detail }),
  saveDB: () => {},
  activeItems: () => DB.items.filter(item => item.status !== 'done'),
  runMemorySearch: query => ({
    results: DB.items.filter(item => item.name.includes(query) || item.location.includes(query))
      .map(item => ({ item, score: 1, direct: 1, hits: ['名称'], last: null }))
  }),
  renderMemory: () => {},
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

context.voiceChatState.active = false;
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

console.log('voice chat tests: ok');
