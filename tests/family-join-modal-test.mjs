import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/family.js', import.meta.url), 'utf8');
function load({ loggedIn, premium }) {
  let modalHtml = '';
  let paywallCalls = 0;
  const window = { APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' } };
  const Cloud = { isReady: () => true, isLoggedIn: () => loggedIn, getFamily: () => null };
  const Membership = {
    isPremium: () => premium,
    require: () => false
  };
  const context = vm.createContext({
    window,
    document: { readyState: 'complete', addEventListener: () => {}, getElementById: () => null },
    setTimeout: () => {},
    Cloud,
    Membership,
    localStorage: { getItem: () => '', setItem: () => {}, removeItem: () => {} },
    location: { origin: 'https://example.github.io', pathname: '/zhiwu-vision-memory/', search: '', hash: '#profile' },
    URLSearchParams,
    esc: value => String(value == null ? '' : value),
    toast: () => {},
    openAuthModal: () => { modalHtml = 'AUTH_MODAL'; },
    openPremiumPaywall: () => { paywallCalls++; },
    openModal: html => { modalHtml = html; },
    modalHead: title => '<h2>' + title + '</h2>',
    console
  });
  vm.runInContext(source, context);
  return { context, getModal: () => modalHtml, getPaywallCalls: () => paywallCalls };
}

const free = load({ loggedIn: true, premium: false });
free.context.openJoinFamilyModal('ABCD1234');
assert.ok(free.getModal().includes('family_join_code'));
assert.ok(free.getModal().includes('ABCD1234'));
assert.ok(free.getModal().includes('开通会员并加入'));
assert.equal(free.getPaywallCalls(), 0, 'input modal should open before membership gate');

const anonymous = load({ loggedIn: false, premium: false });
anonymous.context.openJoinFamilyModal();
assert.ok(anonymous.getModal().includes('family_join_code'));
assert.ok(anonymous.getModal().includes('登录并加入'));

const premium = load({ loggedIn: true, premium: true });
premium.context.openCreateFamilyModal();
assert.ok(premium.getModal().includes('family_name'), 'premium create-family button should open without recursive gating');

console.log('family join modal tests: ok');