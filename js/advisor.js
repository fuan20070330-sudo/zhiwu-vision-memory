/* =========================================================
   智物精管·视忆 —— 主动建议与临期食谱引擎
   规则可解释：临期食品、临期药品、蛋白质摄入不足
   ========================================================= */
var ADVISOR_RECIPE_FALLBACK = {
  name: '临期食材优先炒饭',
  icon: '🍳',
  time: '15 分钟',
  pairings: '鸡蛋、青菜、米饭',
  benefit: '优先消耗临期食材，同时补足蛋白质和蔬菜',
  ingredients: ['临期食材 1 份', '鸡蛋 1 个', '青菜 1 小把', '米饭 1 碗'],
  steps: ['临期食材洗净切好，鸡蛋打散。', '少油炒熟鸡蛋后盛出。', '下蔬菜和米饭翻炒，再加入临期食材。', '最后放回鸡蛋，调味后彻底加热。']
};
var ADVISOR_RECIPES = [
  { match: /牛奶|纯牛奶|鲜奶/, name: '酸奶水果捞', icon: '🥣', time: '8 分钟', pairings: '香蕉、草莓、燕麦或坚果', benefit: '把牛奶变成清爽加餐，同时补充蛋白质和膳食纤维', ingredients: ['牛奶 250ml', '香蕉 1 根', '草莓或其他水果 1 小碗', '燕麦/坚果 2 勺'], steps: ['水果洗净切块。', '牛奶倒入碗中，加入水果。', '撒上燕麦或坚果，冷藏 5 分钟后食用。', '如肠胃敏感，可改用温牛奶制作牛奶燕麦粥。'] },
  { match: /酸奶/, name: '酸奶水果燕麦杯', icon: '🥛', time: '5 分钟', pairings: '苹果、蓝莓、燕麦', benefit: '适合早餐或下午加餐，清爽且饱腹', ingredients: ['酸奶 1 杯', '水果 1 小碗', '燕麦 2 勺'], steps: ['水果切丁。', '酸奶与水果分层放入杯中。', '撒上燕麦，静置 3 分钟即可。'] },
  { match: /挂面|面条|拉面/, name: '番茄鸡蛋面', icon: '🍜', time: '18 分钟', pairings: '番茄、鸡蛋、青菜', benefit: '一锅完成主食和蛋白质，适合作为晚餐', ingredients: ['挂面 1 人份', '番茄 1 个', '鸡蛋 1 个', '青菜 1 小把'], steps: ['番茄切块，鸡蛋打散炒熟。', '番茄炒出汁后加水煮开。', '下面条煮至八成熟，加入青菜和鸡蛋。', '少盐调味后食用。'] },
  { match: /面包|吐司/, name: '牛奶鸡蛋吐司', icon: '🍞', time: '10 分钟', pairings: '牛奶、鸡蛋、水果', benefit: '适合早餐，兼顾碳水与蛋白质', ingredients: ['面包 2 片', '鸡蛋 1 个', '牛奶 100ml', '水果 1 份'], steps: ['鸡蛋加牛奶打散。', '面包裹上蛋液，平底锅少油煎至两面金黄。', '搭配水果一起食用。'] },
  { match: /鸡蛋|蛋液/, name: '番茄炒蛋', icon: '🍅', time: '12 分钟', pairings: '番茄、米饭', benefit: '简单高蛋白，适合搭配主食', ingredients: ['鸡蛋 2 个', '番茄 2 个', '少量油盐'], steps: ['鸡蛋打散，番茄切块。', '少油炒熟鸡蛋后盛出。', '番茄炒软后倒回鸡蛋，快速翻匀。', '搭配米饭食用。'] },
  { match: /豆腐|豆制品/, name: '青菜豆腐汤', icon: '🥬', time: '15 分钟', pairings: '青菜、菌菇、鸡蛋', benefit: '清淡易做，补充植物蛋白', ingredients: ['豆腐 1 盒', '青菜 1 小把', '菌菇 1 小碗'], steps: ['豆腐切块，青菜洗净。', '水开后放豆腐和菌菇煮 5 分钟。', '加入青菜煮软，少盐调味。'] },
  { match: /沙拉酱/, name: '鸡胸蔬菜沙拉', icon: '🥗', time: '15 分钟', pairings: '鸡胸肉、生菜、黄瓜、番茄', benefit: '优先消耗沙拉酱，同时增加优质蛋白', ingredients: ['沙拉酱 1 勺', '鸡胸肉 1 块', '生菜/黄瓜/番茄 适量'], steps: ['鸡胸肉煎熟切片。', '蔬菜洗净沥干。', '加入少量沙拉酱拌匀。', '沙拉酱热量较高，控制用量即可。'] },
  { match: /米|饭/, name: '蔬菜鸡蛋炒饭', icon: '🍚', time: '12 分钟', pairings: '鸡蛋、青菜、胡萝卜', benefit: '快速消耗主食并补充蛋白质', ingredients: ['米饭 1 碗', '鸡蛋 1 个', '蔬菜 1 小碗'], steps: ['鸡蛋炒散。', '加入蔬菜和米饭翻炒。', '调味后彻底加热即可。'] }
];

function advisorRecipeForItem(item) {
  var name = String((item && item.name) || '');
  for (var i = 0; i < ADVISOR_RECIPES.length; i++) {
    if (ADVISOR_RECIPES[i].match.test(name)) return ADVISOR_RECIPES[i];
  }
  return ADVISOR_RECIPE_FALLBACK;
}
function advisorMealText() {
  var h = new Date().getHours();
  if (h < 10) return '早餐';
  if (h < 15) return '午餐';
  if (h < 20) return '晚餐';
  return '加餐';
}
function advisorNutritionState() {
  var meals = allTodayMeals();
  var protein = sumNut(meals, 'p');
  var kcal = sumKcal(meals);
  var weight = Number(DB.profile && DB.profile.weight) || 60;
  var proteinTarget = Math.max(60, Math.round(weight * 1.2));
  return { protein: protein, proteinTarget: proteinTarget, kcal: kcal, lowProtein: protein < proteinTarget * 0.7 };
}
function advisorFoodAdvice(item) {
  var d = daysUntil(item.expireDate);
  var recipe = advisorRecipeForItem(item);
  if (d < 0) {
    return {
      key: 'food-expired-' + item.id,
      kind: 'expired',
      itemId: item.id,
      icon: '⚠️',
      tone: 'danger',
      title: item.name + ' 已过期 ' + Math.abs(d) + ' 天，请勿食用',
      body: '已超过保质期，请不要通过闻味或加热判断安全性；建议检查包装并按规范处理。',
      actionLabel: '查看处理建议'
    };
  }
  var dayText = d === 0 ? '今天到期' : '还有 ' + d + ' 天到期';
  var when = d <= 2 ? '今晚' : '本周';
  return {
    key: 'food-recipe-' + item.id,
    kind: 'recipe',
    itemId: item.id,
    icon: recipe.icon,
    tone: 'recipe',
    title: item.name + ' ' + dayText + '，建议' + when + '做' + recipe.name,
    body: '搭配' + recipe.pairings + '，' + recipe.benefit + '。',
    actionLabel: '查看食谱'
  };
}
function advisorMedicineAdvice(item) {
  var d = daysUntil(item.expireDate);
  var expired = d < 0;
  return {
    key: 'medicine-' + item.id,
    kind: 'medicine',
    itemId: item.id,
    icon: '💊',
    tone: expired ? 'danger' : 'medicine',
    title: item.name + (expired ? ' 已过期 ' + Math.abs(d) + ' 天，请停止使用' : ' 已临期，请确认是否继续使用'),
    body: '有效期至 ' + item.expireDate + '。使用前请核对包装完整性、药品性状和医嘱；过期、受潮或变色时不要使用。',
    actionLabel: '核对药品'
  };
}
function advisorNutritionAdvice() {
  var state = advisorNutritionState();
  if (!state.lowProtein) return null;
  return {
    key: 'nutrition-protein',
    kind: 'nutrition',
    icon: '🥚',
    tone: 'nutrition',
    title: '今日蛋白质摄入量偏低，晚餐可以增加鸡蛋或豆制品',
    body: '目前约 ' + Math.round(state.protein) + 'g，建议目标约 ' + state.proteinTarget + 'g。可加 1 个鸡蛋、1 份豆腐或无糖豆浆。',
    actionLabel: '查看饮食'
  };
}
function buildProactiveAdvice(limit) {
  var urgent = expiringItems().filter(function (item) {
    var d = daysUntil(item.expireDate);
    return d !== null && d <= 7;
  }).sort(function (a, b) {
    return (daysUntil(a.expireDate) || 0) - (daysUntil(b.expireDate) || 0);
  });
  var foodSoon = urgent.filter(function (item) { return item.kind !== 'medicine' && daysUntil(item.expireDate) >= 0; });
  var medicineSoon = urgent.filter(function (item) { return item.kind === 'medicine'; });
  var expiredFood = urgent.filter(function (item) { return item.kind !== 'medicine' && daysUntil(item.expireDate) < 0; });
  var advice = [];
  if (foodSoon[0]) advice.push(advisorFoodAdvice(foodSoon[0]));
  if (medicineSoon[0]) advice.push(advisorMedicineAdvice(medicineSoon[0]));
  if (advice.length < 2 && foodSoon[1]) advice.push(advisorFoodAdvice(foodSoon[1]));
  if (advice.length < 2 && expiredFood[0]) advice.push(advisorFoodAdvice(expiredFood[0]));
  if (advice.length < 2 && medicineSoon[1]) advice.push(advisorMedicineAdvice(medicineSoon[1]));
  var nutrition = advisorNutritionAdvice();
  if (nutrition) advice.push(nutrition);
  return advice.slice(0, limit || 4);
}
function advisorRunAction(kind, itemId) {
  if (kind !== 'expired' && typeof Membership !== 'undefined' && Membership.require && !Membership.require('临期食谱与营养建议')) return;
  if (kind === 'recipe') return openRecipeRecommendation(itemId);
  if (kind === 'expired') return openExpiredFoodNotice(itemId);
  if (kind === 'medicine') return openMedicineCheck(itemId);
  if (kind === 'nutrition') return go('diet');
}
function advisorAdviceCardHTML(advice) {
  var h = '<div class="advisor-item ' + esc(advice.tone || '') + '">';
  h += '<div class="advisor-icon">' + advice.icon + '</div>';
  h += '<div class="advisor-body"><div class="advisor-title">' + esc(advice.title) + '</div><div class="advisor-text">' + esc(advice.body) + '</div>';
  h += '<button class="advisor-action" onclick="advisorRunAction(\'' + advice.kind + '\',' + (advice.itemId ? '\'' + advice.itemId + '\'' : 'null') + ')">' + esc(advice.actionLabel) + ' →</button></div></div>';
  return h;
}
function renderProactiveAdviceCard() {
  if (typeof Membership !== 'undefined' && Membership.isPremium && !Membership.isPremium()) {
    var locked = '<div class="card advisor-card advisor-locked"><div class="card-head"><h2>今日提醒</h2><span class="quiet-badge">会员专享</span></div>';
    locked += '<div class="advisor-lock-teaser"><div class="advisor-lock-icon">🔒</div><div><b>临期食谱与营养建议</b><p>会员可根据临期食品自动匹配食谱，并结合今日蛋白质摄入生成晚餐建议。</p></div></div>';
    locked += '<button class="btn btn-primary btn-block" onclick="openPremiumPaywall(\'临期食谱与营养建议\')">⭐ 开通会员解锁</button>';
    locked += '</div>';
    return locked;
  }
  var list = buildProactiveAdvice(4);
  if (!list.length) return '';
  var h = '<div class="card advisor-card"><div class="card-head"><h2>今日提醒</h2><span class="quiet-badge">按库存与饮食生成</span></div>';
  h += '<div class="advisor-sub">根据临期物品和今天的饮食，整理出可以直接执行的下一步。</div>';
  list.forEach(function (item) { h += advisorAdviceCardHTML(item); });
  h += '<div class="disclaimer">食谱与营养建议仅供参考；药品请以说明书和医嘱为准。</div></div>';
  return h;
}
function advisorItemById(itemId) {
  var out = null;
  DB.items.forEach(function (item) { if (item.id === itemId) out = item; });
  return out;
}
function openRecipeRecommendation(itemId) {
  if (typeof Membership !== 'undefined' && Membership.require && !Membership.require('临期食谱与营养建议')) return;
  var item = advisorItemById(itemId);
  if (!item) { toast('没有找到该物品'); return; }
  if (daysUntil(item.expireDate) < 0) { openExpiredFoodNotice(itemId); return; }
  var recipe = advisorRecipeForItem(item);
  var html = modalHead('🍳 临期食谱推荐');
  html += '<div class="recipe-hero"><div class="recipe-icon">' + recipe.icon + '</div><div><div class="recipe-name">' + esc(recipe.name) + '</div><div class="muted">优先消耗：' + esc(item.name) + ' · ' + esc(fmt(daysUntil(item.expireDate))) + ' · ' + esc(recipe.time) + '</div></div></div>';
  html += '<div class="recipe-section"><b>需要食材</b><ul>';
  recipe.ingredients.forEach(function (x) { html += '<li>' + esc(x) + '</li>'; });
  html += '</ul></div>';
  html += '<div class="recipe-section"><b>做法</b><ol>';
  recipe.steps.forEach(function (x) { html += '<li>' + esc(x) + '</li>'; });
  html += '</ol></div>';
  html += '<div class="advice-card"><b>为什么推荐：</b>' + esc(recipe.benefit) + '。</div>';
  html += '<div class="disclaimer">请确认食材仍在保质期内，并彻底加热；对食材过敏者请勿食用。</div>';
  openModal(html, true);
}
function openExpiredFoodNotice(itemId) {
  var item = advisorItemById(itemId);
  if (!item) return;
  var html = modalHead('⚠️ 食品安全提示');
  html += '<div class="advisor-item danger"><div class="advisor-icon">⚠️</div><div class="advisor-body"><div class="advisor-title">' + esc(item.name) + ' 已过期 ' + Math.abs(daysUntil(item.expireDate)) + ' 天</div><div class="advisor-text">不建议继续食用。请检查包装并按生活垃圾分类要求处理；不要仅凭外观或气味判断安全。</div></div></div>';
  html += '<button class="btn btn-primary btn-block" onclick="closeModal()">我知道了</button>';
  openModal(html, true);
}
function openMedicineCheck(itemId) {
  if (typeof Membership !== 'undefined' && Membership.require && !Membership.require('临期药品安全核对')) return;
  var item = advisorItemById(itemId);
  if (!item) return;
  var html = modalHead('💊 临期药品确认');
  html += '<div class="advisor-item medicine"><div class="advisor-icon">💊</div><div class="advisor-body"><div class="advisor-title">' + esc(item.name) + ' 临期，请确认是否继续使用</div><div class="advisor-text">有效期至 ' + esc(item.expireDate) + '。请逐项核对后再决定。</div></div></div>';
  html += '<div class="recipe-section"><b>使用前核对</b><ul><li>包装是否完整、是否受潮。</li><li>药片/颗粒是否变色、结块或出现异味。</li><li>是否仍在有效期内，是否按医嘱或说明书使用。</li><li>儿童、孕妇、慢性病人群请先咨询医生或药师。</li></ul></div>';
  html += '<button class="btn btn-primary btn-block" onclick="closeModal()">我已核对</button>';
  html += '<div class="disclaimer">本提示不构成医疗建议；如已过期或性状改变，请停止使用并规范处理。</div>';
  openModal(html, true);
}

