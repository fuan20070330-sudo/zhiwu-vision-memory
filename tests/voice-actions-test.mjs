import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/voice.js', import.meta.url), 'utf8');
const DB = { items: [], memoryEvents: [] };
let modalHtml = '';
let renderCount = 0;
const context = vm.createContext({
  window: { addEventListener: () => {} },
  setTimeout: () => {},
  document: { getElementById: () => null },
  DB,
  uid: () => 'voice-item-1',
  todayISO: () => '2026-12-03',
  recordMemoryEvent: (item, type, detail) => DB.memoryEvents.push({ id: item.id, type, detail }),
  saveDB: () => {},
  activeItems: () => DB.items.filter(i => i.status !== 'done'),
  renderMemory: () => { renderCount++; },
  toast: () => {},
  fallbackIcon: () => '📦',
  esc: value => String(value == null ? '' : value),
  modalHead: title => '<h2>' + title + '</h2>',
  openModal: html => { modalHtml = html; },
  closeModal: () => { modalHtml = ''; },
  currentView: () => 'memory',
  console
});
vm.runInContext(source, context);

context.runVoiceCommand('添加雨伞放在玄关柜');
assert.equal(DB.items.length, 1);
assert.equal(DB.items[0].name, '雨伞');
assert.equal(DB.items[0].location, '玄关柜');
assert.equal(DB.items[0].category, '日用品');
assert.equal(DB.memoryEvents[0].type, 'created');

context.runVoiceCommand('查找雨伞');
assert.equal(context.memoryQ, '雨伞');
assert.ok(renderCount >= 2);

context.openVoiceDeleteConfirm('雨伞');
assert.ok(modalHtml.includes('语音删除确认'));
assert.ok(modalHtml.includes('雨伞'));
context.voiceDeleteItem('voice-item-1');
assert.equal(DB.items.length, 0);
assert.ok(DB.memoryEvents.some(e => e.type === 'deleted'));

console.log('voice action tests: ok');