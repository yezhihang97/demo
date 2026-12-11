<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ASH_STYLES, DEFAULT_CONFIG, FORMATIONS, LIGHTERS, SCENES, SHAPES, STICKS, sanitizeConfig } from './catalog.mjs';
import { createStage } from './stage.mjs';
import { createAudio, createBreathMonitor } from './audio.mjs';
import { challengeStep, createChallenge, decodeRecipe, decodeReplay } from './player-tools.mjs';
import WorkshopPanels from './WorkshopPanels.vue';

const storage = 'smoke-workshop:';
const ignitionMs = 490;
const maxInhaleMs = 3000;
const minInhaleMs = 120;
const exhaleWindowMs = 5000;
function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(storage + key)) ?? fallback; } catch { return fallback; }
}
function writeLocal(key, value) {
  try { localStorage.setItem(storage + key, JSON.stringify(value)); } catch { /* Browsing without storage remains playable. */ }
}

const blankRecords = () => ({ played: 0, draws: 0, rings: 0, ashes: 0, scenes: [], sticks: [], best: {}, secret: false });
const config = reactive(sanitizeConfig({ ...DEFAULT_CONFIG, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, ...readLocal('config', {}) }));
const records = reactive(blankRecords());
const canvas = ref(null);
const dialog = ref(null);
const user = ref(null);
const loading = ref(true);
const offline = ref(!navigator.onLine);
const online = ref(null);
const panel = ref('');
const authMode = ref('login');
const authBusy = ref(false);
const authError = ref('');
const credentials = reactive({ username: '', password: '', nickname: '' });
const toast = ref('');
const lit = ref(false);
const progress = ref(0);
const charging = ref(0);
const ashLevel = ref(0);
const inhaleMs = ref(0);
const exhaleMs = ref(0);
const draws = ref(0);
const seconds = ref(0);
const flash = ref(false);
const recording = ref(false);
const clip = ref([]);
const replaying = ref(false);
const challenge = ref(null);
const roomCode = ref('');
const challengeKey = ref('');
const challengeTarget = ref(0);
const liveEvent = ref(null);
const micOn = ref(false);
const micLevel = ref(0);
const work = ref(null);
const dialMode = ref('effects');
const pendingStick = ref('');

let stage;
let sound;
let breath;
let round = null;
let lastPoint = { x: 0.5, y: 0.42 };
let hold = null;
let inhale = null;
let exhale = null;
let burnFrame = 0;
let drawAt = 0;
let lastTick = 0;
let recordingStart = 0;
let eventSequence = 0;
let toastTimer;
let preferenceTimer;
let flashTimer;
let presenceTimer;
let replayFrame;
let anonymousPanel;
let returnFocus;
let authVersion = 0;

const ready = computed(() => Boolean(user.value?.nickname));
const currentStick = computed(() => STICKS.find(stick => stick.id === config.stick) || STICKS[0]);
const currentScene = computed(() => SCENES.find(scene => scene.id === config.scene) || SCENES[0]);
const spent = computed(() => lit.value && progress.value >= 1);
const canRing = computed(() => ready.value && !replaying.value && exhaleMs.value > 0);
const canAsh = computed(() => ready.value && !replaying.value && lit.value && (spent.value ? ashLevel.value > 0 : ashLevel.value >= 0.025));
const status = computed(() => {
  if (loading.value) return '正在连接';
  if (!lit.value) return '待点亮';
  if (inhaleMs.value > 0) return inhaleMs.value === maxInhaleMs || spent.value ? '等待松手' : '吸气中';
  if (canRing.value) return '吐气中';
  return spent.value ? '已燃尽' : '燃烧中';
});
const stageHint = computed(() => {
  if (replaying.value) return '回放一缕雾';
  if (!lit.value) return config.input === 'tap' ? '点按画布点火' : '按住画布点火';
  if (inhaleMs.value > 0) {
    if (spent.value) return '烟纸已燃尽，松手吐气';
    if (inhaleMs.value === maxInhaleMs) return '已吸满 3 秒，松手吐气';
    return `吸气 ${(inhaleMs.value / 1000).toFixed(1)} / 3.0 秒`;
  }
  if (canRing.value) return `吐气中 · 还可吐烟圈 ${Math.ceil(exhaleMs.value / 1000)} 秒`;
  if (spent.value) return '点「弹烟灰」清掉最后一截灰';
  if (config.input === 'tap') return '轻点吸气，抬手后可吐烟圈';
  return micOn.value ? '气流或长按吸气，最多 3 秒' : '按住吸气，最多 3 秒 · 松手吐气';
});
const mainLabel = computed(() => {
  if (!ready.value) return '登录开始';
  if (!lit.value) return '点火';
  if (inhaleMs.value > 0 && (inhaleMs.value === maxInhaleMs || spent.value)) return '松手吐气';
  if (spent.value) return '已燃尽';
  return config.input === 'tap' ? '吸一口' : '按住吸气';
});
const progressPercent = computed(() => Math.round((1 - progress.value) * 100));
const meterPercent = computed(() => {
  if (canRing.value) return exhaleMs.value / exhaleWindowMs * 100;
  if (inhaleMs.value) return inhaleMs.value / maxInhaleMs * 100;
  return charging.value ? charging.value * 100 : progressPercent.value;
});
const timeText = computed(() => String(Math.floor(seconds.value / 60)).padStart(2, '0') + ':' + String(seconds.value % 60).padStart(2, '0'));
const shortSticks = computed(() => [currentStick.value, ...STICKS.filter(stick => stick.id !== config.stick)].slice(0, 3));
const rackStyle = stick => ({ '--paper': stick.paper, '--accent': stick.accent, '--filter': stick.filter });
const settingText = computed(() => ({ hold: '长按', tap: '点按', mic: '麦克风' }[config.input]));
const labels = { sticks: '烟盒', settings: '雾效工具', scenes: '选择环境', leaderboard: '累计榜', challenges: '挑战与成就', works: '我的作品', gallery: '作品展厅', rooms: '联机房间', profile: '账号与记录', auth: '进入烟雾工坊', nickname: '设置公开昵称' };
const toolPanel = computed(() => ['leaderboard', 'challenges', 'works', 'gallery', 'rooms', 'profile'].includes(panel.value) ? panel.value : '');

async function api(path, options = {}) {
  const response = await fetch('/api/smoke' + path, {
    method: options.method || 'GET',
    credentials: 'same-origin',
    signal: options.signal,
    headers: { Accept: 'application/json', ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || '服务暂时连接不上，请稍后重试。');
    error.status = response.status;
    throw error;
  }
  return result;
}

function notice(text) {
  toast.value = String(text || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ''; }, 3400);
}

function loadAccount(data, restore = false) {
  user.value = data || null;
  writeLocal('account', data?.nickname ? data : null);
  if (data && restore) {
    const stored = data.preferences || {};
    const memory = readLocal(`records:${data.id}`, {});
    const synced = stored.records || {};
    const merged = { ...blankRecords(), ...memory, ...synced };
    for (const key of ['played', 'draws', 'rings', 'ashes']) merged[key] = Math.max(Number(memory[key]) || 0, Number(synced[key]) || 0);
    for (const key of ['scenes', 'sticks']) merged[key] = [...new Set([...(memory[key] || []), ...(synced[key] || [])])];
    const bestKeys = new Set([...Object.keys(memory.best || {}), ...Object.keys(synced.best || {})]);
    merged.best = Object.fromEntries([...bestKeys].map(key => [key, Math.max(Number(memory.best?.[key]) || 0, Number(synced.best?.[key]) || 0)]));
    merged.secret = Boolean(memory.secret || synced.secret);
    Object.assign(records, merged);
    if (stored.config) Object.assign(config, sanitizeConfig({ ...config, ...stored.config }));
  } else if (data === null) Object.assign(records, blankRecords());
}

async function refreshAccount({ initial = false } = {}) {
  const version = authVersion;
  try {
    const result = await api('/me');
    if (version !== authVersion) return;
    offline.value = false;
    loadAccount(result.user, initial || (result.user && user.value?.id !== result.user.id));
    if (result.user && !result.user.nickname) open('nickname');
  } catch {
    if (version !== authVersion) return;
    offline.value = true;
    if (initial) loadAccount(readLocal('account', null), true);
  } finally {
    if (version === authVersion) loading.value = false;
  }
}

function updatePreferences() {
  writeLocal('config', { ...config });
  if (!ready.value) return;
  writeLocal(`records:${user.value.id}`, { ...records });
  clearTimeout(preferenceTimer);
  if (offline.value) return;
  const id = user.value.id;
  preferenceTimer = setTimeout(() => {
    if (user.value?.id === id) api('/preferences', { method: 'POST', body: { config: { ...config }, records: { ...records } } }).catch(() => {});
  }, 750);
}

watch(config, () => {
  stage?.setConfig({ ...config });
  sound?.setConfig({ ...config });
  updatePreferences();
});
watch(currentStick, stick => stage?.setStick(stick));
watch(records, updatePreferences);

function open(value) {
  if (!panel.value) returnFocus = document.activeElement;
  authError.value = '';
  panel.value = value;
  cancelHold();
  nextTick(() => dialog.value?.focus());
}

function close() {
  panel.value = '';
  authError.value = '';
  nextTick(() => returnFocus?.isConnected && returnFocus.focus());
}

function requirePlayer(after) {
  if (ready.value) return true;
  if (after) anonymousPanel = after;
  open(user.value ? 'nickname' : 'auth');
  return false;
}

function choosePanel(value) {
  if (['works', 'rooms', 'challenges', 'profile'].includes(value) && !requirePlayer(value)) return;
  open(value);
}

async function authenticate() {
  if (authBusy.value) return;
  authBusy.value = true;
  authError.value = '';
  try {
    const data = await api('/' + authMode.value, { method: 'POST', body: { username: credentials.username, password: credentials.password } });
    authVersion++;
    credentials.password = '';
    offline.value = false;
    loadAccount(data.user, true);
    if (!ready.value) open('nickname');
    else enter();
  } catch (error) { authError.value = error.message; }
  finally { authBusy.value = false; }
}

async function setNickname() {
  if (authBusy.value) return;
  authBusy.value = true;
  authError.value = '';
  try {
    const data = await api('/profile', { method: 'POST', body: { nickname: credentials.nickname } });
    loadAccount(data.user);
    credentials.nickname = '';
    enter();
  } catch (error) { authError.value = error.message; }
  finally { authBusy.value = false; }
}

function enter() {
  if (anonymousPanel) {
    open(anonymousPanel);
    anonymousPanel = null;
  } else close();
  toPresence();
}

async function logout() {
  try {
    if (lit.value) await finish('extinguished');
    await api('/logout', { method: 'POST', body: {} });
    authVersion++;
    clearTimeout(preferenceTimer);
    loadAccount(null);
    disableMic();
    close();
    notice('已退出账号');
  } catch (error) { notice(error.message); }
}

async function toPresence() {
  if (offline.value || document.hidden) return;
  try { online.value = (await api('/presence', ready.value ? { method: 'POST', body: {} } : {})).online; } catch { online.value = null; }
}

function rememberChoice(key, value) {
  if (!ready.value) return;
  if (!records[key].includes(value)) records[key] = [...records[key], value];
}

function selectStick(stick) {
  if (lit.value) {
    notice('这根结束后会换成所选款式');
    pendingStick.value = stick.id;
  } else config.stick = stick.id;
  rememberChoice('sticks', stick.id);
}

function selectScene(scene) { config.scene = scene.id; rememberChoice('scenes', scene.id); }
function configure(value) { Object.assign(config, sanitizeConfig({ ...config, ...value })); }

async function enableMic() {
  if (!requirePlayer()) return;
  if (micOn.value) { disableMic(); return; }
  try {
    await sound?.resume();
    if (await breath?.start({ sensitivity: config.micSensitivity }) === false) return;
    micOn.value = true;
    config.input = 'mic';
    notice('麦克风已开启，先点火再用气流控制');
  } catch { notice('麦克风暂不可用，可以继续触屏'); }
}

function disableMic() {
  micOn.value = false;
  if (inhale?.source === 'mic') cancelInhale();
  breath?.stop();
  micLevel.value = 0;
  if (config.input === 'mic') config.input = 'hold';
}

function changeInput(mode) {
  if (mode === 'mic') { enableMic(); return; }
  disableMic();
  config.input = mode;
}

function pushEffect(type, data = {}, { relay = true, record = true } = {}) {
  stage?.emit(type, data);
  sound?.play(type);
  if (record && recording.value && clip.value.length < 180) {
    clip.value.push({ at: Math.min(30000, Math.round(performance.now() - recordingStart)), type, data: { ...data } });
  }
  if (relay && ['puff', 'ash', 'ring', 'draw'].includes(type)) {
    const event = { type, data: { ...data }, seq: ++eventSequence };
    liveEvent.value = event;
  }
}

function ignite() {
  if (!requirePlayer() || lit.value) return;
  sound?.resume().catch(() => {});
  lit.value = true;
  progress.value = 0;
  ashLevel.value = 0;
  draws.value = 0;
  seconds.value = 0;
  rememberChoice('sticks', config.stick);
  rememberChoice('scenes', config.scene);
  const owner = user.value.id;
  round = {
    owner, start: performance.now(),
    receipt: offline.value ? Promise.resolve(null) : api('/rounds/start', { method: 'POST', body: { nonce: crypto.randomUUID() } })
      .then(receipt => ({ ...receipt, receivedAt: performance.now() })).catch(error => {
        notice(error.status === 429 ? error.message : '本根进入练习状态');
        return null;
      })
  };
  pushEffect('ignite', { power: 0.85 });
  stage?.setBurn({ lit: true, progress: 0, charging: 0, ash: 0, burning: false });
}

function burnPaper(amount) {
  const consumed = Math.min(1 - progress.value, amount);
  if (consumed <= 0) return;
  progress.value += consumed;
  ashLevel.value = Math.min(1, ashLevel.value + consumed * 3.6);
}

function closeExhale() {
  exhale = null;
  exhaleMs.value = 0;
}

function startInhale(source, now) {
  if (inhale || !lit.value || spent.value || panel.value || replaying.value) return;
  closeExhale();
  inhale = { source, start: now, duration: 0 };
}

function advanceInhale(now) {
  const duration = Math.min(maxInhaleMs, Math.max(inhale.duration, now - inhale.start));
  burnPaper((duration - inhale.duration) / 24500);
  inhale.duration = duration;
  inhaleMs.value = duration;
}

function cancelInhale() {
  inhale = null;
  inhaleMs.value = 0;
}

function releaseInhale(source, now) {
  if (inhale?.source !== source) return;
  advanceInhale(now);
  const duration = inhale.duration;
  cancelInhale();
  if (duration >= minInhaleMs) beginExhale(now, duration);
}

function beginExhale(now, duration) {
  draws.value++;
  records.draws++;
  const power = 0.24 + duration / maxInhaleMs * 0.76;
  const secret = duration > 1940 && duration < 2070 && !records.secret;
  pushEffect('puff', { power, duration: duration / 1000, color: config.color });
  challengeAction('puff', { duration: duration / 1000 });
  if (secret) {
    records.secret = true;
    notice('恰好 2 秒，点「吐烟圈」送出星光');
  }
  exhale = { until: now + exhaleWindowMs, power, secret };
  exhaleMs.value = exhaleWindowMs;
}

function ring() {
  if (!canRing.value || !exhale || performance.now() >= exhale.until) return;
  const { power, secret } = exhale;
  closeExhale();
  records.rings++;
  const aim = challenge.value?.mode === 'rings' ? lastPoint : {};
  pushEffect('ring', { ...aim, shape: secret ? 'star' : config.shape, color: secret ? '#f7c77d' : config.color, formation: config.formation, power });
  challengeAction('ring', lastPoint);
}

function ash() {
  if (!canAsh.value) return;
  const power = 0.25 + ashLevel.value * 0.65;
  ashLevel.value = 0;
  records.ashes++;
  pushEffect('ash', { ash: config.ash, power });
}

async function finish(outcome) {
  if (!round) return;
  const completed = round;
  const breathCount = draws.value;
  round = null;
  lit.value = false;
  progress.value = 0;
  ashLevel.value = 0;
  seconds.value = 0;
  cancelHold();
  closeExhale();
  if (pendingStick.value) { config.stick = pendingStick.value; pendingStick.value = ''; }
  stage?.setBurn({ lit: false, progress: 0, charging: 0, ash: 0, burning: false });
  if (breathCount) records.played++;
  const receipt = await completed.receipt;
  if (!receipt?.id || user.value?.id !== completed.owner) return;
  const wait = Math.max(0, 1240 - (performance.now() - receipt.receivedAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  if (user.value?.id !== completed.owner) return;
  try {
    const result = await api('/rounds/finish', { method: 'POST', body: { id: receipt.id, draws: breathCount, outcome } });
    if (result.user?.id === user.value?.id && result.user.total >= user.value.total) loadAccount(result.user);
    if (result.counted) {
      flash.value = true;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flash.value = false; }, 1050);
    }
  } catch (error) { notice(error.message); }
}

function mainAction(event) {
  if (replaying.value || !requirePlayer()) return;
  if (!lit.value) ignite();
  else if (!spent.value && !inhale && (config.input === 'tap' || event?.detail === 0)) {
    const duration = 850;
    burnPaper(duration / 24500);
    beginExhale(performance.now(), duration);
  }
}

function cancelHold() {
  hold = null;
  charging.value = 0;
  cancelInhale();
}

function onGesture(event, source = 'canvas') {
  const { type, x, y } = event;
  if (type !== 'down' && hold?.source !== source) return;
  if (type === 'cancel') {
    if (inhale?.source === source) cancelInhale();
    hold = null;
    charging.value = 0;
    return;
  }
  if (Number.isFinite(x) && Number.isFinite(y)) lastPoint = { x, y };
  if (replaying.value) return;
  if (type === 'down') {
    if (hold || panel.value || !requirePlayer()) return;
    sound?.resume().catch(() => {});
    const at = performance.now();
    hold = { source, at, lit: lit.value, x, y, distance: 0, fired: false };
    if (hold.lit && config.input !== 'tap') startInhale(source, at);
  } else if (type === 'move' && lit.value) {
    const dx = x - hold.x, dy = y - hold.y;
    if (Math.hypot(dx, dy) < 0.014 || performance.now() - drawAt < 35) return;
    drawAt = performance.now();
    hold.distance += Math.hypot(dx, dy);
    hold.x = x;
    hold.y = y;
    if (hold.distance > 0.07 && inhale?.source === source) cancelInhale();
    if (hold.distance > 0.045) {
      stage?.emit('drag', { x, y, dx, dy });
      pushEffect('draw', { x, y, dx, dy, color: config.color, power: 0.35 });
      challengeAction('draw', { x, y });
    }
  } else if (type === 'up') {
    const active = hold;
    hold = null;
    charging.value = 0;
    if (active.fired || active.distance > 0.07) return;
    if (config.input === 'tap') mainAction({ detail: 0 });
    else if (active.lit) releaseInhale(source, performance.now());
    else if (!lit.value) notice('按住画面，等火光亮起');
  }
}

function dockGesture(type, event) {
  if (type === 'down') {
    if (!ready.value || !lit.value || spent.value || config.input === 'tap' || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  onGesture({ type }, `dock:${event.pointerId}`);
}

function dockKey(type) {
  if (ready.value && lit.value && config.input !== 'tap') onGesture({ type }, 'dock-key');
  else if (type === 'up') mainAction({ detail: 0 });
}

function tick(now) {
  const elapsed = lastTick ? Math.min(120, now - lastTick) : 0;
  lastTick = now;
  if (hold && !hold.lit && !hold.fired && config.input !== 'tap') {
    charging.value = Math.max(0, Math.min(1, (now - hold.at) / ignitionMs));
    if (charging.value >= 1) {
      hold.fired = true;
      charging.value = 0;
      ignite();
    }
  }
  if (exhale) {
    exhaleMs.value = Math.max(0, exhale.until - now);
    if (!exhaleMs.value) closeExhale();
  }
  if (lit.value && round && !panel.value && !document.hidden && !replaying.value) {
    burnPaper(elapsed / 150000);
    if (inhale) advanceInhale(now);
    seconds.value = Math.floor((now - round.start) / 1000);
    if (spent.value && !inhale && !exhale && !ashLevel.value) void finish('burned');
  }
  if (challenge.value && !challenge.value.done && now % 500 < elapsed) challengeAction('tick');
  if (recording.value && now - recordingStart > 30000) toggleRecording();
  stage?.setBurn({ lit: lit.value || replaying.value, progress: progress.value, charging: inhaleMs.value ? inhaleMs.value / maxInhaleMs : charging.value, ash: ashLevel.value, burning: !!inhale && inhale.duration < maxInhaleMs && !spent.value });
  burnFrame = requestAnimationFrame(tick);
}

function toggleRecording() {
  if (!requirePlayer()) return;
  if (recording.value) {
    recording.value = false;
    if (clip.value.length) notice('回放已就绪，可以到作品里保存');
    else notice('录制结束，请试着发出一缕雾');
  } else {
    clip.value = [];
    recordingStart = performance.now();
    recording.value = true;
  }
}

function play(events) {
  if (replayFrame) cancelAnimationFrame(replayFrame);
  if (!Array.isArray(events) || !events.length) return;
  const valid = events.filter(item => Number.isFinite(item?.at) && item.at >= 0 && item.at <= 30000 && ['ignite', 'puff', 'ring', 'ash', 'draw'].includes(item.type)).slice(0, 180).sort((a, b) => a.at - b.at);
  if (!valid.length) return;
  cancelHold();
  closeExhale();
  let current = 0;
  const begin = performance.now();
  replaying.value = true;
  const frame = now => {
    while (current < valid.length && valid[current].at <= now - begin) {
      const event = valid[current++];
      pushEffect(event.type, event.data, { relay: false, record: false });
    }
    if (current < valid.length) replayFrame = requestAnimationFrame(frame);
    else { replayFrame = 0; replaying.value = false; }
  };
  replayFrame = requestAnimationFrame(frame);
}

function loadWork(data) {
  if (!data) return;
  if (data.config) configure(data.config);
  work.value = data.id ? { id: data.id, title: data.title } : null;
  if (data.events?.length) { clip.value = [...data.events]; play(clip.value); }
  close();
}

async function openWork(id) {
  try {
    const response = await api('/works/' + encodeURIComponent(id));
    if (response.work) {
      const item = response.work;
      loadWork({ ...item, config: item.config ?? item.payload?.config, events: item.replay?.events ?? item.replay ?? item.payload?.events });
      notice('已打开分享作品');
    }
  } catch (error) { notice(error.message); }
}

async function exportPng() {
  try {
    const png = await stage?.exportPng();
    if (!png) return;
    const url = typeof png === 'string' ? png : URL.createObjectURL(png);
    const link = document.createElement('a');
    link.href = url;
    link.download = '烟雾工坊-' + new Date().toISOString().slice(0, 10) + '.png';
    link.click();
    if (typeof png !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { notice('这次没有生成图片，请再试一次'); }
}

function launchChallenge(value) {
  if (!requirePlayer('challenges')) return;
  challenge.value = (typeof value === 'string' ? createChallenge(value) : value) || null;
  if (challenge.value?.id === challengeKey.value && challengeTarget.value) challenge.value = { ...challenge.value, targetScore: challengeTarget.value };
  close();
  if (challenge.value?.description) notice(challenge.value.description);
}

function challengeAction(type, data = {}) {
  const previous = challenge.value;
  if (!previous || previous.done) return;
  const result = challengeStep(previous, { type, data, now: performance.now() });
  if (!result) return;
  challenge.value = result;
  if (result.done) {
    const key = result.id;
    records.best = { ...records.best, [key]: Math.max(Number(records.best[key]) || 0, Number(result.score) || 0) };
    const goal = previous.targetScore ? ` · 好友 ${previous.targetScore} 分` : '';
    notice(`${result.title} · ${result.score || 0} 分${goal}`);
  }
}

function receiveRoomEvent(event) {
  if (['puff', 'ring', 'ash', 'draw', 'drag', 'ignite'].includes(event?.type)) pushEffect(event.type, event.data, { relay: false, record: false });
}

function keyDown(event) {
  if (event.key === 'Escape') { if (panel.value) close(); return; }
  if (panel.value || event.repeat || event.target?.closest('input,select,textarea,button,a')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    onGesture({ type: 'down', ...lastPoint }, 'keyboard');
  } else if (event.key.toLowerCase() === 'r') ring();
  else if (event.key.toLowerCase() === 'a') ash();
}

function trapDialog(event) {
  if (event.key !== 'Tab') return;
  const controls = [...event.currentTarget.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')];
  const first = controls[0];
  const last = controls.at(-1);
  if (!first || !last) return;
  if ((event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) || (!event.shiftKey && document.activeElement === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

function keyUp(event) {
  if (event.code === 'Space' && hold?.source === 'keyboard' && !panel.value) {
    event.preventDefault();
    onGesture({ type: 'up', ...lastPoint }, 'keyboard');
  }
}

function markOffline() { offline.value = true; }
function markOnline() { refreshAccount(); toPresence(); }
function onVisibility() {
  if (!document.hidden) return;
  cancelHold();
  closeExhale();
  if (micOn.value) disableMic();
}

onMounted(async () => {
  stage = createStage(canvas.value, { onGesture });
  sound = createAudio();
  breath = createBreathMonitor({
    onLevel(level) { micLevel.value = Number.isFinite(level) ? level : 0; },
    onBreath(active) {
      if (!micOn.value || !lit.value) return;
      const now = performance.now();
      if (active) startInhale('mic', now);
      else releaseInhale('mic', now);
    },
    onError() { disableMic(); notice('麦克风暂不可用，可以继续触屏'); }
  });
  stage.setConfig({ ...config });
  stage.setStick(currentStick.value);
  sound.setConfig({ ...config });
  burnFrame = requestAnimationFrame(tick);
  addEventListener('keydown', keyDown);
  addEventListener('keyup', keyUp);
  addEventListener('offline', markOffline);
  addEventListener('online', markOnline);
  document.addEventListener('visibilitychange', onVisibility);
  await refreshAccount({ initial: true });
  await toPresence();
  presenceTimer = setInterval(toPresence, 20000);
  const locationUrl = new URL(location.href);
  const params = locationUrl.searchParams;
  const fragment = new URLSearchParams(locationUrl.hash.slice(1));
  if (fragment.has('recipe') || fragment.has('replay')) {
    try {
      const payload = fragment.has('recipe') ? { config: decodeRecipe(fragment.get('recipe')) } : decodeReplay(fragment.get('replay'));
      if (payload && payload.config) loadWork(payload);
    } catch { notice('这个分享链接暂时打不开'); }
  }
  if (params.has('work')) await openWork(params.get('work'));
  if (params.has('room')) { roomCode.value = params.get('room'); choosePanel('rooms'); }
  if (params.has('challenge')) {
    challengeKey.value = params.get('challenge');
    challengeTarget.value = Math.min(10000, Math.max(0, Number(params.get('target')) || 0));
    if (requirePlayer('challenges')) launchChallenge(params.get('challenge'));
  }
});

onBeforeUnmount(() => {
  cancelAnimationFrame(burnFrame);
  cancelAnimationFrame(replayFrame);
  clearTimeout(flashTimer);
  clearTimeout(toastTimer);
  clearTimeout(preferenceTimer);
  clearInterval(presenceTimer);
  stage?.destroy();
  sound?.destroy();
  breath?.stop();
  removeEventListener('keydown', keyDown);
  removeEventListener('keyup', keyUp);
  removeEventListener('offline', markOffline);
  removeEventListener('online', markOnline);
  document.removeEventListener('visibilitychange', onVisibility);
});
</script>

<template>
  <div class="smoke-app">
    <header class="smoke-header">
      <a class="smoke-brand" href="/smoke/" aria-label="赛博烟雾工坊首页">
        <span class="brand-ember" aria-hidden="true"><i></i><i></i></span>
        <span>赛博烟雾工坊 <small>SMOKE WORKSHOP</small></span>
      </a>
      <nav aria-label="工坊导航" class="smoke-head-nav">
        <a class="studio-site" href="/">作品集</a>
        <button type="button" class="head-rank" @click="choosePanel('leaderboard')"><span aria-hidden="true" class="rank-bars"></span>累计榜</button>
        <button type="button" class="head-account" @click="choosePanel('profile')"><span class="profile-dot" aria-hidden="true"></span>{{ user?.nickname || '登录' }}</button>
      </nav>
    </header>

    <div class="workbench">
      <aside class="workbench-left" aria-label="烟支和场景">
        <section class="rail-card rack-card">
          <header class="rail-heading"><div><h2>烟盒</h2><p>{{ STICKS.length }} 款原创预设</p></div><button type="button" class="icon-button mini" aria-label="打开烟盒" @click="open('sticks')">⌘</button></header>
          <div class="rack-list">
            <button v-for="stick in shortSticks" :key="stick.id" type="button" class="rack-item" :class="{selected: currentStick.id === stick.id}" :style="rackStyle(stick)" @click="selectStick(stick)">
              <span class="stick-swatch" aria-hidden="true"></span><span class="rack-detail"><strong>{{ stick.name }}</strong><small>{{ stick.series }}</small></span><span v-if="currentStick.id === stick.id" class="rack-check" aria-label="当前所选">✓</span>
            </button>
          </div>
          <button type="button" class="rail-link" @click="open('sticks')">查看全部烟支 <span aria-hidden="true">＋</span></button>
        </section>
        <section class="rail-card scene-card">
          <header class="rail-heading"><div><h2>环境</h2><p>{{ currentScene.name }}</p></div><button type="button" class="icon-button mini" aria-label="选择环境" @click="open('scenes')">☾</button></header>
          <button type="button" class="scene-window" :data-scene="config.scene" @click="open('scenes')"><span aria-hidden="true" class="scene-moon"></span><span>{{ currentScene.name }}</span></button>
          <div class="scene-switch"><button type="button" :class="{active: config.light === 'night'}" @click="config.light = 'night'">夜色</button><button type="button" :class="{active: config.light === 'day'}" @click="config.light = 'day'">日光</button></div>
        </section>
      </aside>

      <section class="workbench-stage" aria-label="烟雾工作台">
        <div class="stage-frame" :class="{illuminated: lit}">
          <canvas ref="canvas" class="smoke-canvas" aria-label="烟雾画布，按住点火或吸气，左右滑动拨雾" tabindex="0"></canvas>
          <div class="stage-overlay">
            <div class="stage-status"><span class="status-label"><i :class="{ lit }" aria-hidden="true"></i>{{ replaying ? '回放中' : status }}</span><span class="stage-clock" v-if="lit">{{ timeText }}</span></div>
            <button type="button" class="stage-stats" :class="{flash}" @click="choosePanel('leaderboard')" aria-label="查看今日根数及累计排行榜">
              <span>今日<strong>{{ user?.today || 0 }}</strong></span><span>累计<strong>{{ user?.total || 0 }}</strong></span><b v-if="flash" class="count-pop">+1</b>
            </button>
          </div>
          <div v-if="challenge && !challenge.done" class="challenge-hud" aria-live="polite">
            <div><span>{{ challenge.title }}</span><strong v-if="challenge.mode === 'rhythm' && challenge.targets[challenge.progress]">按住 {{ challenge.targets[challenge.progress].duration.toFixed(1) }} 秒</strong><strong v-else>{{ challenge.progress }} / {{ challenge.goal }}</strong></div>
            <button type="button" @click="challengeAction('finish')" aria-label="结束挑战">×</button>
          </div>
          <span v-if="challenge && !challenge.done && challenge.targets?.[challenge.progress] && ['rings','trace'].includes(challenge.mode)" class="challenge-target" aria-hidden="true" :style="{left: challenge.targets[challenge.progress].x * 100 + '%', top: challenge.targets[challenge.progress].y * 100 + '%'}"></span>
          <div class="stage-caption">
            <span>{{ currentStick.series }}</span>
            <h1>{{ currentStick.name }}</h1>
            <p id="stage-hint" :class="{'exhale-hint': canRing}">{{ stageHint }}</p>
          </div>
          <div class="stage-meter" :class="{'exhale-meter': canRing}" aria-hidden="true"><i :style="{width: meterPercent + '%'}"></i></div>
          <div class="stage-footer" aria-hidden="true"><span>{{ currentScene.name }}</span><span>{{ recording ? '● 录制中' : lit ? `${draws} 口 · 余量 ${progressPercent}%` : '空闲' }}</span></div>
        </div>

        <div class="action-dock" aria-label="烟雾操作">
          <button type="button" class="dock-button" :disabled="!canAsh" @click="ash"><span aria-hidden="true" class="ash-icon">⋰</span>弹烟灰</button>
          <button type="button" class="main-action inhale-action" :disabled="replaying || (spent && !inhaleMs)" aria-describedby="stage-hint" @click="mainAction"
            @pointerdown="dockGesture('down', $event)" @pointerup="dockGesture('up', $event)" @pointercancel="dockGesture('cancel', $event)" @lostpointercapture="dockGesture('cancel', $event)"
            @keydown.space.enter.prevent.stop="dockKey('down')" @keyup.space.enter.prevent.stop="dockKey('up')" @blur="onGesture({type: 'cancel'}, 'dock-key')" @contextmenu.prevent>
            <span aria-hidden="true" class="fire-symbol">✦</span>{{ mainLabel }}
          </button>
          <button type="button" class="dock-button ring-action" :disabled="!canRing" :class="{'ring-ready': canRing}" aria-describedby="stage-hint" @click="ring"><span aria-hidden="true" class="ring-icon"></span>吐烟圈</button>
          <button type="button" class="dock-button" :disabled="!lit" @click="finish('extinguished')"><span aria-hidden="true" class="stop-icon"></span>熄灭</button>
        </div>

        <nav class="studio-nav" aria-label="工坊功能">
          <button class="mobile-tool" type="button" @click="open('sticks')"><span aria-hidden="true">▤</span>烟盒</button>
          <button class="mobile-tool" type="button" @click="open('settings')"><span aria-hidden="true">⊙</span>调雾</button>
          <button type="button" @click="choosePanel('challenges')"><span aria-hidden="true">◇</span>挑战</button>
          <button type="button" @click="choosePanel('works')"><span aria-hidden="true">▧</span>作品</button>
          <button type="button" @click="choosePanel('gallery')"><span aria-hidden="true">▦</span>展厅</button>
          <button type="button" @click="choosePanel('rooms')"><span aria-hidden="true">∞</span>联机</button>
        </nav>
      </section>

      <aside class="workbench-right" aria-label="实时工具">
        <section class="rail-card tools-card">
          <header class="rail-heading"><div><h2>雾效工具</h2><p>调整下一缕雾</p></div><button type="button" class="icon-button mini" aria-label="打开雾效工具" @click="open('settings')">◉</button></header>
          <label class="rail-setting"><span>烟圈</span><select v-model="config.shape"><option v-for="shape in SHAPES" :key="shape.id" :value="shape.id">{{ shape.name }}</option></select></label>
          <label class="rail-setting"><span>烟灰</span><select v-model="config.ash"><option v-for="effect in ASH_STYLES" :key="effect.id" :value="effect.id">{{ effect.name }}</option></select></label>
          <label class="rail-setting color-setting"><span>雾色</span><input v-model="config.color" type="color" aria-label="雾色" /></label>
          <button type="button" class="rail-link" @click="open('settings')">打开全部设置 <span aria-hidden="true">＋</span></button>
        </section>
        <section class="rail-card utility-card">
          <header class="rail-heading"><div><h2>操作</h2><p>{{ settingText }}输入</p></div></header>
          <button type="button" class="utility-button" :class="{active: recording}" @click="toggleRecording"><span aria-hidden="true">●</span>{{ recording ? '结束录制' : '录制回放' }}</button>
          <button type="button" class="utility-button" :class="{active: micOn}" @click="enableMic"><span aria-hidden="true">◉</span>{{ micOn ? '关闭麦克风' : '麦克风模式' }}</button>
          <label v-if="micOn" class="mic-meter">拾音电平 <meter min="0" max="1" :value="micLevel"></meter></label>
          <button type="button" class="utility-button" @click="open('settings'); dialMode = 'sound'"><span aria-hidden="true">◍</span>声音与画质</button>
        </section>
        <p class="online-caption"><i aria-hidden="true"></i>{{ offline ? '离线练习' : online === null ? '在线人数暂不可用' : `${online} 人在线` }}</p>
      </aside>
    </div>

    <footer class="smoke-footer"><span>虚拟互动作品</span><button type="button" @click="open('scenes')">{{ currentScene.name }}</button><span v-if="offline">离线练习 · 本机作品可用</span><span v-else>探知寻趣手记</span></footer>

    <WorkshopPanels :panel="toolPanel" :api="api" :user="user" :config="config" :clip="clip" :parent-id="work?.id" :challenge="challenge" :challenge-key="challengeKey" :challenge-target="challengeTarget" :room-code="roomCode" :stats="user" :records="records" :live-event="liveEvent" :online="online" :recording="recording"
      @close="close" @open="choosePanel" @configure="configure" @load="loadWork" @launch-challenge="launchChallenge" @room-event="receiveRoomEvent" @notice="notice" @refresh="refreshAccount" @export-png="exportPng" @logout="logout" @record="toggleRecording(); close()" />

    <Teleport to="body">
      <div v-if="panel && !toolPanel" class="smoke-backdrop" @click.self="close">
        <section ref="dialog" class="smoke-dialog" :class="{ 'auth-dialog': ['auth','nickname'].includes(panel) }" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="smoke-dialog-title" @keydown="trapDialog">
          <header class="dialog-header"><h2 id="smoke-dialog-title">{{ labels[panel] || '烟雾工坊' }}</h2><button type="button" class="icon-button" aria-label="关闭" @click="close">×</button></header>
          <div v-if="panel === 'auth'" class="dialog-body">
            <div class="tab-strip" aria-label="账号操作"><button type="button" :class="{active: authMode === 'login'}" @click="authMode = 'login'; authError = ''">登录</button><button type="button" :class="{active: authMode === 'register'}" @click="authMode = 'register'; authError = ''">注册</button></div>
            <form class="studio-form" @submit.prevent="authenticate">
              <label>登录账号<input v-model.trim="credentials.username" autocomplete="username" autocapitalize="none" minlength="3" maxlength="24" required :placeholder="authMode === 'register' ? '3–24 位字母、数字或符号' : '输入账号'" /></label>
              <label>密码<input v-model="credentials.password" :autocomplete="authMode === 'login' ? 'current-password' : 'new-password'" type="password" minlength="8" maxlength="128" required :placeholder="authMode === 'login' ? '输入密码' : '至少 8 个字符'" /></label>
              <p v-if="authError" class="form-error" role="alert">{{ authError }}</p>
              <button type="submit" class="main-action" :disabled="authBusy">{{ authBusy ? '正在验证' : authMode === 'login' ? '登录工坊' : '创建账号' }}</button>
            </form>
          </div>
          <form v-else-if="panel === 'nickname'" class="dialog-body studio-form" @submit.prevent="setNickname">
            <p>昵称将显示在累计榜和你公开的作品上。</p>
            <label>公开昵称<input v-model.trim="credentials.nickname" minlength="2" maxlength="18" autocomplete="nickname" required placeholder="给自己取个名字" /></label>
            <p v-if="authError" class="form-error" role="alert">{{ authError }}</p>
            <button type="submit" class="main-action" :disabled="authBusy">{{ authBusy ? '正在保存' : '保存并进入' }}</button>
          </form>
          <div v-else-if="panel === 'sticks'" class="dialog-body">
            <div class="stick-grid">
              <button v-for="stick in STICKS" :key="stick.id" type="button" class="stick-card" :class="{selected: stick.id === (pendingStick || config.stick)}" :style="rackStyle(stick)" @click="selectStick(stick)">
                <span class="stick-swatch" aria-hidden="true"></span><strong>{{ stick.name }}</strong><small>{{ stick.description }}</small>
              </button>
            </div>
          </div>
          <div v-else-if="panel === 'scenes'" class="dialog-body scene-grid">
            <button type="button" v-for="scene in SCENES" :key="scene.id" class="scene-choice" :class="{selected: scene.id === config.scene}" @click="selectScene(scene); close()"><span class="scene-window" :data-scene="scene.id"><i class="scene-moon" aria-hidden="true"></i></span><strong>{{ scene.name }}</strong><small>{{ scene.description }}</small></button>
          </div>
          <div v-else-if="panel === 'settings'" class="dialog-body">
            <div class="tab-strip"><button type="button" :class="{active: dialMode === 'effects'}" @click="dialMode = 'effects'">烟雾和点火</button><button type="button" :class="{active: dialMode === 'sound'}" @click="dialMode = 'sound'">声音和输入</button></div>
            <div v-if="dialMode === 'effects'" class="studio-form settings-form">
              <label>雾色 <input v-model="config.color" type="color" aria-label="雾色" /></label>
              <label>双色雾 <input v-model="config.layer" type="checkbox" /></label>
              <label v-if="config.layer">第二层颜色 <input v-model="config.accent" type="color" /></label>
              <label>烟量 <input v-model.number="config.amount" type="range" min="0.3" max="2" step="0.05" /></label>
              <label>扩散速度 <input v-model.number="config.dispersion" type="range" min="0.45" max="1.8" step="0.05" /></label>
              <label>出雾方向 <input v-model.number="config.direction" type="range" min="-75" max="75" step="1" /></label>
              <label>环境风 <input v-model.number="config.wind" type="range" min="-1" max="1" step="0.05" /></label>
              <label>烟圈形状 <select v-model="config.shape"><option v-for="shape in SHAPES" :key="shape.id" :value="shape.id">{{ shape.name }}</option></select></label>
              <label>烟圈编队 <select v-model="config.formation"><option v-for="formation in FORMATIONS" :key="formation.id" :value="formation.id">{{ formation.name }}</option></select></label>
              <label>烟灰样式 <select v-model="config.ash"><option v-for="style in ASH_STYLES" :key="style.id" :value="style.id">{{ style.name }}</option></select></label>
              <label>点火方式 <select v-model="config.lighter"><option v-for="lighter in LIGHTERS" :key="lighter.id" :value="lighter.id">{{ lighter.name }}</option></select></label>
              <label>光照 <select v-model="config.light"><option value="night">夜色</option><option value="day">日光</option></select></label>
            </div>
            <div v-else class="studio-form settings-form">
              <label>操作方式 <select :value="config.input" @change="changeInput($event.target.value)"><option value="hold">长按</option><option value="tap">点按</option><option value="mic">麦克风</option></select></label>
              <label>环境音 <input v-model.number="config.ambient" type="range" min="0" max="1" step="0.05" @pointerdown="sound?.resume()" /></label>
              <label>操作音量 <input v-model.number="config.effects" type="range" min="0" max="1" step="0.05" @pointerdown="sound?.resume()" /></label>
              <label>低动效 <input v-model="config.reducedMotion" type="checkbox" /></label>
              <label>画质 <select v-model="config.quality"><option value="auto">自动</option><option value="high">细致</option><option value="low">省电</option></select></label>
            </div>
          </div>
        </section>
      </div>
      <div v-if="toast" class="smoke-toast" role="status">{{ toast }}</div>
    </Teleport>
  </div>
</template>
