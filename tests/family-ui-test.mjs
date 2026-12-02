import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/family.js', import.meta.url), 'utf8');
const family = { id: 'fam1', name: '我们的家', inviteCode: 'A1B2C3D4', role: 'owner', userId: 'u1', memberCount: 3 };
const window = { APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' } };
const Cloud = {
  isReady: () => true,
  isLoggedIn: () => true,
  getFamily: () => family,
  ensureSession: async () => ({ user: { id: 'u1' }, token: 'token' })
};
const context = vm.createContext({
  window,
  Cloud,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  location: { origin: 'https://example.github.io', pathname: '/zhiwu-vision-memory/', search: '', hash: '#profile' },
  URLSearchParams,
  esc: value => String(value == null ? '' : value),
  toast: () => {},
  openModal: () => {},
  modalHead: title => title,
  console
});
vm.runInContext(source, context);

const card = context.familyCardHTML();
assert.ok(card.includes('我们的家'));
assert.ok(card.includes('A1B2C3D4'));
assert.ok(card.includes('3 位成员'));
assert.ok(card.includes('管理家庭'));
assert.ok(card.includes('复制邀请链接'));
assert.equal(context.familyInviteLink('A1B2C3D4'), 'https://example.github.io/zhiwu-vision-memory/?join=A1B2C3D4#home');

console.log('family UI tests: ok');