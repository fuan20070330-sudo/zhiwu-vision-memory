import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/memory.js', import.meta.url), 'utf8');
const today = new Date();
today.setHours(0, 0, 0, 0);
function isoOffset(days) {
  const d = new Date(today);
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function daysUntil(dateISO) {
  if (!dateISO) return null;
  const d = new Date(dateISO + 'T00:00:00');
  return Math.round((d - today) / 86400000);
}

const items = [
  { id: 'phone', name: '手机充电线', location: '卧室床头柜', category: '数码', note: 'Type-C', count: 2, status: 'active', createdAt: isoOffset(-12) },
  { id: 'hdmi', name: 'HDMI 视频线', location: '客厅电视柜', category: '数码', note: '1.5m', count: 1, status: 'active', createdAt: isoOffset(-20) },
  { id: 'yogurt', name: '风味酸奶', location: '冰箱·冷藏层', category: '食品', note: '', count: 2, status: 'active', expireDate: isoOffset(3), createdAt: isoOffset(-8) },
  { id: 'sauce', name: '沙拉酱', location: '冰箱·冷藏层', category: '食品', note: '', count: 1, status: 'active', expireDate: isoOffset(-2), createdAt: isoOffset(-20) },
  { id: 'noodle', name: '挂面', location: '厨房橱柜', category: '食品', note: '', count: 1, status: 'active', expireDate: isoOffset(120), createdAt: isoOffset(-30) }
];
const lastWeek = new Date(today);
lastWeek.setDate(lastWeek.getDate() - 8);
const events = [
  { id: 'e1', itemId: 'phone', itemName: '手机充电线', type: 'moved', location: '卧室床头柜', detail: '位置变更', at: lastWeek.toISOString() },
  { id: 'e2', itemId: 'hdmi', itemName: 'HDMI 视频线', type: 'created', location: '客厅电视柜', detail: '首次记录', at: today.toISOString() }
];
const DB = { items, memoryEvents: events };
const context = vm.createContext({
  DB,
  activeItems: () => items.filter(i => i.status !== 'done'),
  expiringItems: () => items.filter(i => i.expireDate),
  daysUntil,
  ensureMemoryData: () => {},
  uid: () => 'test-id',
  fallbackIcon: item => item.name.slice(0, 1),
  esc: value => String(value == null ? '' : value),
  daysChip: () => '<span>days</span>'
});
vm.runInContext(source, context);

const bedroom = context.runMemorySearch('卧室的充电线在哪？');
assert.equal(JSON.stringify(Array.from(bedroom.terms)), JSON.stringify(['卧室', '充电线']));
assert.equal(bedroom.results.length, 1, 'direct matches should suppress loose approximate matches');
assert.equal(bedroom.results[0].item.id, 'phone');

const expiring = context.runMemorySearch('冰箱里有什么快过期？');
assert.equal(JSON.stringify(Array.from(expiring.terms)), JSON.stringify(['冰箱']));
assert.equal(JSON.stringify(Array.from(expiring.results, r => r.item.id).sort()), JSON.stringify(['sauce', 'yogurt']));

const week = context.runMemorySearch('上周动过哪些东西？');
assert.equal(week.window.label, '上周');
assert.ok(Array.from(week.results).some(r => r.item.id === 'phone'), 'last-week event should be retrievable');

console.log('memory search tests: ok');