import { STICKS, sanitizeConfig } from './catalog.mjs';

const workStorageKey = 'smoke-workshop-works-v1';
const actionTypes = new Set(['ignite', 'puff', 'ring', 'ash', 'draw', 'drag', 'snuff', 'burn', 'new-stick']);
const points = ['x', 'y', 'fromX', 'fromY', 'pressure', 'power', 'strength', 'intensity', 'duration', 'exhaleDuration', 'direction', 'amount', 'dx', 'dy', 'progress'];
const labels = ['shape', 'formation', 'ash', 'style', 'lighter', 'color', 'accent', 'stick'];
const beijingDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
});

export function cleanClip(clip) {
  if (!Array.isArray(clip)) return [];
  return clip.slice(0, 500).flatMap(event => {
    if (!event || !actionTypes.has(event.type) || !Number.isFinite(event.at) || event.at < 0 || event.at > 180_000) return [];
    const source = event.data ?? {};
    const data = {};
    for (const key of points) {
      if (Number.isFinite(source[key])) data[key] = Math.round(source[key] * 1000) / 1000;
    }
    for (const key of labels) {
      if (typeof source[key] === 'string' && /^[#\w-]{1,32}$/u.test(source[key])) data[key] = source[key];
    }
    if (source.layer === true) data.layer = true;
    if (event.type === 'ash' && source.automatic === true) data.automatic = true;
    if (typeof source.lit === 'boolean') data.lit = source.lit;
    if (typeof source.charging === 'boolean') data.charging = source.charging;
    return [{ at: Math.round(event.at), type: event.type, data }];
  }).sort((a, b) => a.at - b.at);
}

function pack(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  if (bytes.length > 96_000) throw new Error('录制片段太长，请截取较短的一段。');
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8_192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8_192));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function unpack(text, kind) {
  if (typeof text !== 'string' || text.length > 128_000 || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value?.v === 1 && value.kind === kind ? value : null;
  } catch {
    return null;
  }
}

export function encodeRecipe(config) {
  return pack({ v: 1, kind: 'recipe', config: sanitizeConfig(config) });
}

export function decodeRecipe(text) {
  const value = unpack(text, 'recipe');
  return value ? sanitizeConfig(value.config) : null;
}

export function encodeReplay(config, events, title = '') {
  return pack({ v: 1, kind: 'replay', config: sanitizeConfig(config), events: cleanClip(events), title: String(title).slice(0, 40) });
}

export function decodeReplay(text) {
  const value = unpack(text, 'replay');
  if (!value) return null;
  return { config: sanitizeConfig(value.config), events: cleanClip(value.events), title: String(value.title ?? '').slice(0, 40) };
}

export function shareUrl({ work, room, challenge, target, recipe, replay, config, title } = {}) {
  const url = new URL(window.location.pathname, window.location.origin);
  if (work) url.searchParams.set('work', work);
  if (room) url.searchParams.set('room', room);
  if (challenge) url.searchParams.set('challenge', challenge);
  if (challenge && Number.isSafeInteger(target) && target > 0) url.searchParams.set('target', String(target));
  if (recipe) url.hash = `recipe=${encodeRecipe(recipe)}`;
  if (replay?.length) url.hash = `replay=${encodeReplay(config, replay, title)}`;
  return url.href;
}

function scopedWorkKey(userId) {
  return `${workStorageKey}:${userId || 'guest'}`;
}

export function listLocalWorks(userId) {
  try {
    const data = JSON.parse(localStorage.getItem(scopedWorkKey(userId)) ?? '[]');
    return Array.isArray(data) ? data.filter(entry => typeof entry?.id === 'string' && entry.id.startsWith('local-')).slice(0, 16) : [];
  } catch {
    return [];
  }
}

export function saveLocalWork(work, userId) {
  const entry = {
    id: `local-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`,
    title: String(work.title ?? '').trim().slice(0, 40) || '无题雾景',
    config: sanitizeConfig(work.config),
    replay: cleanClip(work.replay),
    createdAt: Date.now()
  };
  localStorage.setItem(scopedWorkKey(userId), JSON.stringify([entry, ...listLocalWorks(userId)].slice(0, 16)));
  return entry;
}

export function removeLocalWork(id, userId) {
  localStorage.setItem(scopedWorkKey(userId), JSON.stringify(listLocalWorks(userId).filter(work => work.id !== id)));
}

export const CHALLENGES = Object.freeze({
  rhythm: { title: '节奏蓄雾', description: '照提示按住相应时间，松手时越准确分数越高。', duration: 40_000, goal: 5 },
  rings: { title: '烟圈穿环', description: '点画布上的标记瞄准，按住烟支吸气后再吐圈。连续命中可以加分。', duration: 45_000, goal: 6 },
  trace: { title: '雾气描图', description: '点火后沿着画布上的标记滑动，依次画过九个点。', duration: 45_000, goal: 9 }
});

const activeModes = Object.keys(CHALLENGES);

export function currentChallengeId() {
  const parts = Object.fromEntries(beijingDate.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `daily:${parts.year}-${parts.month}-${parts.day}`;
}

function seeded(seed) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function createChallenge(key, targetScore = 0) {
  const day = key === 'daily' ? currentChallengeId() : key;
  const daily = typeof day === 'string' && /^daily:20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(day);
  const id = daily ? day : (Object.hasOwn(CHALLENGES, day) ? day : 'rhythm');
  const random = seeded(id);
  const mode = daily ? activeModes[Math.floor(random() * activeModes.length)] : id;
  const recipe = CHALLENGES[mode];
  const targets = [];
  for (let index = 0; index < recipe.goal; index += 1) {
    if (mode === 'rhythm') {
      const duration = (8 + Math.floor(random() * 13)) / 10;
      targets.push({ x: 0.5, y: 0.36, duration, seconds: duration });
    } else if (mode === 'rings') {
      const x = (index % 2 === 0 ? 0.18 : 0.55) + random() * 0.23;
      targets.push({ x, y: 0.24 + random() * 0.31, radius: 0.11 });
    } else {
      const angle = -Math.PI / 2 + index * Math.PI * 2 / recipe.goal;
      const radius = index % 2 === 0 ? 1 : 0.68;
      targets.push({ x: 0.5 + Math.cos(angle) * 0.31 * radius, y: 0.39 + Math.sin(angle) * 0.22 * radius, radius: 0.075 });
    }
  }
  return {
    ...recipe, id, mode, seed: id, targets, progress: 0, attempts: 0, score: 0, combo: 0, done: false,
    daily: Boolean(daily), title: daily ? `今日挑战 · ${recipe.title}` : recipe.title,
    targetScore: Math.min(10_000, Math.max(0, Math.trunc(Number(targetScore)) || 0)),
    startedAt: performance.now(), feedback: ''
  };
}

export function challengeStep(state, { type, data = {}, now = performance.now() }) {
  if (!state || state.done) return state;
  if (type === 'finish' || now - state.startedAt >= state.duration) return { ...state, done: true };
  const current = state.targets[state.progress];
  if (!current) return { ...state, done: true };
  let { score, progress, attempts, combo, feedback } = state;
  if (state.mode === 'rhythm' && (type === 'charge' || type === 'puff') && Number.isFinite(data.duration)) {
    const error = Math.abs(data.duration - current.duration);
    score += Math.round(200 * Math.max(0, 1 - error / 0.85));
    progress += 1;
    feedback = error < 0.15 ? '节奏精准' : error < 0.4 ? '接近节奏' : '找准下一拍';
  } else if ((state.mode === 'rings' ? type === 'ring' : type === 'draw') && state.mode !== 'rhythm' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
    const distance = Math.hypot(data.x - current.x, data.y - current.y);
    if (state.mode === 'rings') attempts += 1;
    if (distance <= current.radius) {
      combo += 1;
      progress += 1;
      score += Math.round((state.mode === 'trace' ? 100 : 150) * (1 - 0.55 * distance / current.radius) + Math.min(combo - 1, 4) * 12);
      feedback = state.mode === 'trace' ? '轨迹吻合' : combo > 1 ? `连中 ${combo} 环` : '命中';
    } else if (state.mode === 'rings') {
      combo = 0;
      feedback = '沿标记再试一次';
    }
  } else {
    return state;
  }
  if (score === state.score && progress === state.progress && attempts === state.attempts) return state;
  const done = progress >= state.goal || (state.mode === 'rings' && attempts >= state.goal + 3);
  return { ...state, progress, attempts, score, combo, feedback, done };
}

// Include retired regional IDs only for collection history, never in the active picker.
const collectionIds = new Set([
  ...STICKS.map(stick => stick.id),
  'fj-ya', 'bj-eight', 'bj-five', 'bj-blue', 'tj-red', 'tj-open', 'he-green',
  'he-soft', 'ln-red', 'ln-blue', 'jl-red', 'jl-soft', 'jl-seven', 'hl-style',
  'hl-lao', 'js-star', 'zj-long', 'ah-wan', 'ah-one', 'jx-gold', 'jx-dian',
  'sd-hong', 'sd-yue', 'sd-xin', 'ha-di', 'ha-man', 'hb-blue', 'hn-fu',
  'gd-hard', 'gd-soft', 'gx-cloud', 'hi-red', 'hi-king', 'sc-blue', 'sc-era',
  'cq-gold', 'gz-long', 'gz-best', 'gz-classic', 'yn-purple', 'yn-tower', 'yn-river',
  'xz-snow', 'sn-monkey', 'sn-good', 'gs-best', 'gs-ji', 'qh-lake', 'qh-salt',
  'qh-shore', 'nx-hill', 'nx-sand', 'xj-blue', 'xj-red', 'hk-classic', 'mo-gold',
  'tw-blue', 'mo-lotus', 'xz-blue', 'mo-port',
]);

export const ACHIEVEMENTS = Object.freeze([
  { id: 'first', icon: '✦', name: '第一缕雾', detail: '完成一根虚拟烟', test: (_, u) => u.completed >= 1 },
  { id: 'ten', icon: '◈', name: '夜色常客', detail: '累计完成十根', test: (_, u) => u.completed >= 10 },
  { id: 'ring', icon: '◌', name: '圆满一下', detail: '吐出第一枚烟圈', test: r => (r.rings ?? 0) >= 1 },
  { id: 'ash', icon: '✣', name: '落灰成星', detail: '弹出十次烟灰', test: r => (r.ashes ?? 0) >= 10 },
  { id: 'scenes', icon: '◒', name: '四处看风', detail: '体验四个不同场景', test: r => (r.scenes?.length ?? 0) >= 4 },
  {
    id: 'wardrobe', icon: '▨', name: '外观收藏家', detail: '体验五种不同款式',
    // Retired regional designs still count towards previously earned collections.
    test: r => {
      const collected = new Set(Array.isArray(r.sticks) ? r.sticks : []);
      const regionalCount = [...collected].filter(id => collectionIds.has(id)).length;
      const legacyCount = collected.size - regionalCount + Number(collected.has('tideline'));
      return legacyCount >= 8 || regionalCount >= 5;
    },
  },
  { id: 'challenge', icon: '◇', name: '雾中见招', detail: '完成一次有成绩的挑战', test: r => Object.values(r.best ?? {}).some(score => score > 0) },
  { id: 'secret', icon: '✧', name: '极光来信', detail: '发现隐藏彩蛋', test: r => r.secret === true }
]);

export function achievementList(records = {}, user = {}) {
  return ACHIEVEMENTS.map(({ test, ...item }) => ({ ...item, unlocked: test(records, user ?? {}) }));
}

export function mergeWorkshopRecords(first = {}, second = {}) {
  const number = key => Math.max(0, Math.trunc(Number(first[key])) || 0, Math.trunc(Number(second[key])) || 0);
  const union = key => {
    const left = Array.isArray(first[key]) ? first[key] : [];
    const right = Array.isArray(second[key]) ? second[key] : [];
    return [...new Set([...left, ...right])].filter(value => typeof value === 'string').slice(0, 80);
  };
  const best = {};
  for (const key of new Set([...Object.keys(first.best ?? {}), ...Object.keys(second.best ?? {})])) {
    if (!Object.hasOwn(CHALLENGES, key) && !/^daily:20\d{2}-\d{2}-\d{2}$/.test(key)) continue;
    best[key] = Math.max(0, Math.trunc(Number(first.best?.[key])) || 0, Math.trunc(Number(second.best?.[key])) || 0);
  }
  return {
    draws: number('draws'), rings: number('rings'), ashes: number('ashes'),
    scenes: union('scenes'), sticks: union('sticks'), best, secret: first.secret === true || second.secret === true
  };
}
