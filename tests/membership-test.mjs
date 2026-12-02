import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/membership.js', import.meta.url), 'utf8');
const map = new Map();
const localStorage = {
  getItem: key => map.has(key) ? map.get(key) : null,
  setItem: (key, value) => map.set(key, String(value)),
  removeItem: key => map.delete(key)
};
const window = { APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' } };
const context = vm.createContext({
  window,
  localStorage,
  Date,
  console,
  esc: value => String(value == null ? '' : value),
  toast: () => {},
  openModal: () => {}
});
vm.runInContext(source, context);

assert.equal(context.membershipIsPremium(), false);
const ok = await context.membershipActivate('ZHIWU-VIP-2026');
assert.equal(ok, true);
assert.equal(context.membershipIsPremium(), true);
assert.ok(context.membershipDaysLeft() >= 364);
assert.ok(context.membershipExpiryText().includes('年'));

localStorage.setItem('zhiwu_membership_v1', JSON.stringify({ tier: 'premium', status: 'active', expiresAt: '2020-01-01T00:00:00.000Z' }));
assert.equal(context.membershipIsPremium(), false);

localStorage.removeItem('zhiwu_membership_v1');
const bad = await context.membershipActivate('BAD-CODE');
assert.equal(bad, false);

console.log('membership tests: ok');