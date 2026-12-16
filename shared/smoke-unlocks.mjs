import { REGIONAL } from './smoke-regional.mjs';

// The first two price bands share a starter tier. Daily styles have their own gate.
export const RARITIES = [
  { min: 1,  unlockAt: 0,  name: '普通', colorName: '白色',   color: '#f7fafc', milestone: 'shuangxi' },
  { min: 21, unlockAt: 10, name: '稀有', colorName: '紫色',   color: '#c39aff', milestone: 'yuxi' },
  { min: 30, unlockAt: 20, name: '史诗', colorName: '粉色',   color: '#ff91cd', milestone: 'liqun' },
  { min: 40, unlockAt: 35, name: '传说', colorName: '红色',   color: '#ff7977', milestone: 'zhonghua' },
  { min: 80, unlockAt: 50, name: '神话', colorName: '黄橙色', color: '#ffba45', milestone: 'huanghelou' },
];

export const STARTER_ID = RARITIES[0].milestone;
const rules = new Map();
const rarity = new Map();
function register(id, tier, day) {
  if (!id || rules.has(id) || !tier) throw new Error('Invalid style key: ' + id);
  rules.set(id, day ? { day } : { count: tier.unlockAt });
  rarity.set(id, tier);
}

for (const tier of RARITIES) register(tier.milestone, tier);
register('tideline', RARITIES[0]);
register('hetianxia', RARITIES[4], 26);
register('nanjing', RARITIES[4], 28);
register('chongcao', RARITIES[4], 30);
for (const { id, tier, day } of REGIONAL) register(id, RARITIES[tier], day);

export const DAILY_STICKS = [...rules].filter(([, rule]) => rule.day)
  .map(([id, { day }]) => ({ day, id })).sort((a, b) => a.day - b.day);

export const rarityForStick = id => rarity.get(id);
export const unlockRule = id => rules.get(id);

export function isUnlocked(id, completed, activeDays) {
  const rule = unlockRule(id);
  if (!rule) return false;
  const progress = rule.day ? activeDays : completed;
  const value = Number.isSafeInteger(progress) && progress >= 0 ? progress : 0;
  return value >= (rule.day ?? rule.count);
}
