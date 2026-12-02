import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../js/advisor.js', import.meta.url), 'utf8');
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
  { id: 'milk', name: '纯牛奶(250ml)', kind: 'food', category: '食品', location: '冰箱', expireDate: isoOffset(2), status: 'active' },
  { id: 'yogurt', name: '风味酸奶', kind: 'food', category: '食品', location: '冰箱', expireDate: isoOffset(-1), status: 'active' },
  { id: 'medicine', name: '感冒灵颗粒', kind: 'medicine', category: '药品', location: '药箱', expireDate: isoOffset(1), status: 'active' },
  { id: 'noodle', name: '挂面', kind: 'food', category: '食品', location: '厨房', expireDate: isoOffset(8), status: 'active' }
];
const meals = [{ name: '米饭', kcal: 500, p: 20, f: 8, c: 80 }];
const context = vm.createContext({
  DB: { items, settings: { remindDays: [30, 7, 3] }, profile: { weight: 65 } },
  expiringItems: () => items.filter(i => i.expireDate && i.status === 'active'),
  daysUntil,
  fmt: d => d < 0 ? '已过期 ' + Math.abs(d) + ' 天' : '剩 ' + d + ' 天',
  allTodayMeals: () => meals,
  sumNut: (arr, key) => arr.reduce((sum, x) => sum + Number(x[key] || 0), 0),
  sumKcal: arr => arr.reduce((sum, x) => sum + Number(x.kcal || 0), 0),
  esc: value => String(value == null ? '' : value),
  toast: () => {}
});
vm.runInContext(source, context);

const milk = context.advisorFoodAdvice(items[0]);
assert.equal(milk.kind, 'recipe');
assert.equal(milk.title, '纯牛奶(250ml) 还有 2 天到期，建议今晚做酸奶水果捞');
assert.ok(milk.body.includes('香蕉、草莓、燕麦或坚果'));

const expired = context.advisorFoodAdvice(items[1]);
assert.equal(expired.kind, 'expired');
assert.ok(expired.title.includes('请勿食用'));

const medicine = context.advisorMedicineAdvice(items[2]);
assert.ok(medicine.title.includes('已临期，请确认是否继续使用'));

const nutrition = context.advisorNutritionAdvice();
assert.equal(nutrition.title, '今日蛋白质摄入量偏低，晚餐可以增加鸡蛋或豆制品');
assert.ok(nutrition.body.includes('1 个鸡蛋'));

const proactive = context.buildProactiveAdvice(4);
assert.ok(proactive.some(x => x.kind === 'recipe' && x.itemId === 'milk'));
assert.ok(proactive.some(x => x.kind === 'medicine' && x.itemId === 'medicine'));
assert.ok(proactive.some(x => x.kind === 'nutrition'));

console.log('advisor recommendation tests: ok');