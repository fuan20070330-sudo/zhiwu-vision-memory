import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/cloud.js', import.meta.url), 'utf8');
const AUTH_KEY = 'zhiwu_auth_v1';
const FAMILY_KEY = 'zhiwu_family_v1';
const auth = { access_token: 'token', refresh_token: 'r', email: 'a@example.com', uid: 'u1', expires_at: Math.floor(Date.now() / 1000) + 3600 };
const family = { id: 'fam1', name: '我们的家', inviteCode: 'ABCD1234', role: 'owner', userId: 'u1' };
const map = new Map([[AUTH_KEY, JSON.stringify(auth)], [FAMILY_KEY, JSON.stringify(family)]]);
const localStorage = {
  getItem: k => map.has(k) ? map.get(k) : null,
  setItem: (k, v) => map.set(k, String(v)),
  removeItem: k => map.delete(k)
};
const remote = { version: 1, profile: {}, settings: {}, items: [{ id: 'shared', name: '共享牛奶' }], dietLog: {} };
let applied = null;
let userDataCalls = 0;
let familyDataCalls = 0;
const window = { APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' } };
const context = vm.createContext({
  window,
  localStorage,
  AbortController,
  setTimeout,
  clearTimeout,
  Promise,
  Date,
  console,
  DB: { meta: { updatedAt: '2026-01-01T00:00:00.000Z', dirty: false }, items: [], dietLog: {} },
  ensureMeta: () => {},
  markSynced: () => {},
  applyRemoteSnapshot: snapshot => { applied = snapshot; },
  fetch: async (url) => {
    if (url.endsWith('/auth/v1/user')) return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'u1', email: 'a@example.com' }) };
    if (url.includes('/rest/v1/family_data')) {
      familyDataCalls++;
      return { ok: true, status: 200, text: async () => JSON.stringify([{ payload: remote, updated_at: '2026-01-02T00:00:00.000Z' }]) };
    }
    if (url.includes('/rest/v1/user_data')) { userDataCalls++; }
    throw new Error('unexpected request ' + url);
  }
});
vm.runInContext(source, context);

const result = await window.Cloud.syncNow(true, true);
assert.equal(result.ok, true);
assert.equal(result.scope, 'family');
assert.equal(result.action, 'downloaded');
assert.equal(familyDataCalls, 1);
assert.equal(userDataCalls, 0);
assert.equal(applied.items[0].name, '共享牛奶');
assert.equal(JSON.parse(localStorage.getItem(FAMILY_KEY)).id, 'fam1');
window.Cloud.setFamily(null);
assert.equal(localStorage.getItem(FAMILY_KEY), null);

console.log('family cloud sync tests: ok');