import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/family.js', import.meta.url), 'utf8');
let storedFamily = null;
let synced = 0;
const window = { APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' } };
const Cloud = {
  isReady: () => true,
  isLoggedIn: () => true,
  getFamily: () => storedFamily,
  setFamily: family => { storedFamily = family; },
  ensureSession: async () => ({ user: { id: 'u1', email: 'a@example.com' }, token: 'token' }),
  syncNow: async () => { synced++; return { ok: true }; }
};
const context = vm.createContext({
  window,
  Cloud,
  Promise,
  Date,
  encodeURIComponent,
  localStorage: { getItem: () => '', setItem: () => {}, removeItem: () => {} },
  fetch: async url => {
    if (url.includes('/rest/v1/family_members?')) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ family_id: 'fam1', role: 'member', email: 'a@example.com' }]) };
    }
    if (url.includes('/rest/v1/families?')) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: 'fam1', name: '测试家庭', invite_code: 'ABC12345' }]) };
    }
    throw new Error('unexpected ' + url);
  },
  toast: () => {},
  console
});
vm.runInContext(source, context);
const restored = await context.familyRestoreMembership();
assert.equal(restored.id, 'fam1');
assert.equal(restored.name, '测试家庭');
assert.equal(restored.role, 'member');
assert.equal(storedFamily.inviteCode, 'ABC12345');
assert.equal(synced, 1);
assert.equal(context.familyInviteMatchesActive('abc12345'), true);
console.log('family restore tests: ok');