import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/reminders.js', import.meta.url), 'utf8');
const today = new Date();
today.setHours(0, 0, 0, 0);
function isoOffset(days) {
  const d = new Date(today);
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function daysUntil(dateISO) {
  if (!dateISO) return null;
  return Math.round((new Date(dateISO + 'T00:00:00') - today) / 86400000);
}
const items = [
  { id: 'a', name: '风味酸奶', location: '冰箱·冷藏层', expireDate: isoOffset(3), status: 'active', kind: 'food' },
  { id: 'b', name: '沙拉酱, 蛋黄味', location: '冰箱门侧', expireDate: isoOffset(-2), status: 'active', kind: 'food' },
  { id: 'c', name: '挂面', location: '厨房', expireDate: isoOffset(120), status: 'active', kind: 'food' }
];
const context = vm.createContext({
  DB: { settings: { remindDays: [30, 7, 3], notify: true } },
  expiringItems: () => items.filter(i => i.expireDate && i.status === 'active'),
  daysUntil,
  fmt: d => d < 0 ? '已过期 ' + Math.abs(d) + ' 天' : '剩 ' + d + ' 天',
  esc: value => String(value == null ? '' : value),
  toast: () => {},
  buildProactiveAdvice: () => [{ title: '纯牛奶还有 2 天到期，建议今晚做酸奶水果捞' }]
});
vm.runInContext(source, context);

assert.equal(JSON.stringify(Array.from(context.expiryReminderItems(), i => i.id)), JSON.stringify(['b', 'a']));
const digest = context.expiryDigest(items);
assert.ok(digest.body.includes('建议今晚做酸奶水果捞'));
const ics = context.buildExpiryCalendar('all');
assert.ok(ics.includes('BEGIN:VCALENDAR'));
assert.ok(ics.includes('TZID:Asia/Shanghai'));
assert.ok(ics.includes('SUMMARY:风味酸奶 到期提醒'));
assert.ok(ics.includes('SUMMARY:【已过期】沙拉酱\\, 蛋黄味 请及时处理'));
assert.ok(ics.includes('TRIGGER:-P7D'));
assert.ok(ics.includes('TRIGGER:-P1D'));
assert.ok(ics.includes('TRIGGER:PT0S'));
assert.ok(ics.split('BEGIN:VEVENT').length - 1 === 3);
assert.equal(context.icsEscape('a,b;c\\nd'), 'a\\,b\\;c\\\\nd');

console.log('reminder calendar tests: ok');