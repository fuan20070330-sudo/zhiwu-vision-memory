import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = new URL('../js/', import.meta.url);
const Membership = { isPremium: () => false, require: () => false };
function load(file, extra = {}) {
  const source = fs.readFileSync(new URL(file, root), 'utf8');
  const window = { APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' } };
  const Cloud = { isReady: () => true, isLoggedIn: () => true, getFamily: () => null, ensureSession: async () => ({ user: { id: 'u1' }, token: 'token' }) };
  const context = vm.createContext({
    window,
    Cloud,
    Membership,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    location: { origin: 'https://example.github.io', pathname: '/zhiwu-vision-memory/', search: '', hash: '#profile' },
    URLSearchParams,
    esc: value => String(value == null ? '' : value),
    toast: () => {},
    openModal: () => {},
    modalHead: title => title,
    Notification: { permission: 'default' },
    ...extra
  });
  vm.runInContext(source, context);
  return context;
}

const family = load('family.js');
assert.ok(family.familyCardHTML().includes('家庭空间 · 会员专享'));
assert.ok(family.familyCardHTML().includes('开通会员解锁'));

const advisor = load('advisor.js');
assert.ok(advisor.renderProactiveAdviceCard().includes('会员专享'));
assert.ok(advisor.renderProactiveAdviceCard().includes('临期食谱与营养建议'));

const reminders = load('reminders.js');
assert.ok(reminders.reminderStatusHTML().includes('会员专享'));

console.log('membership gating tests: ok');