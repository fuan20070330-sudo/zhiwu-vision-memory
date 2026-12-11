import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/elder.js', import.meta.url), 'utf8');
const classes = new Set();
let storedMode = 'normal';
let pendingTimer = null;
let openedVoice = 0;
let viewHtml = '';
const view = { innerHTML: '' };
const context = vm.createContext({
  console,
  DB: { settings: { notify: true } },
  document: {
    documentElement: { classList: { add: n => classes.add(n), remove: n => classes.delete(n), toggle: (n, on) => on ? classes.add(n) : classes.delete(n), contains: n => classes.has(n) } },
    querySelector: () => null
  },
  localStorage: { getItem: () => storedMode, setItem: (_k, v) => { storedMode = v; } },
  history: { replaceState: (_a, _b, hash) => { context.location.hash = hash; } },
  location: { hash: '#profile' },
  currentView: () => (context.location.hash || '#home').replace('#', ''),
  render: () => {},
  go: () => {},
  activeItems: () => [{ id: '1' }, { id: '2' }],
  countUrgent: () => 1,
  accountCardHTML: () => '<div>account</div>',
  membershipCardHTML: () => '<div>member</div>',
  familyCardHTML: () => '<div>family</div>',
  reminderStatusHTML: () => '<div>reminder-status</div>',
  openVoiceChat: () => { openedVoice += 1; },
  closeVoiceChat: () => {},
  closeModal: () => {},
  toast: () => {},
  $: selector => selector === '#view' ? view : null,
  setTimeout: fn => { pendingTimer = fn; return 1; },
  clearTimeout: () => { pendingTimer = null; }
});
context.window = context;
vm.runInContext(source, context);

assert.ok(context.uiModeCardHTML().includes('普通版'));
assert.ok(context.uiModeCardHTML().includes('老年版'));
context.elderSetMode('elder');
assert.equal(storedMode, 'elder');
assert.equal(classes.has('elder-mode'), true);
assert.equal(context.location.hash, '#memory');
if (pendingTimer) pendingTimer();
assert.equal(openedVoice, 1);

context.renderElderVoiceHome();
assert.ok(view.innerHTML.includes('点击说话'));
assert.ok(view.innerHTML.includes('物品库'));
assert.ok(view.innerHTML.includes('保质期'));
assert.ok(!view.innerHTML.includes('千卡'));
assert.ok(!view.innerHTML.includes('饮食'));

context.renderElderProfile();
assert.ok(view.innerHTML.includes('界面模式'));
assert.ok(!view.innerHTML.includes('健康档案'));
assert.ok(!view.innerHTML.includes('千卡'));

context.elderSetMode('normal');
assert.equal(storedMode, 'normal');
assert.equal(classes.has('elder-mode'), false);

console.log('elder mode tests: ok');
