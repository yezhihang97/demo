<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ASH_STYLES, DEFAULT_CONFIG, DEFAULT_STICK, FORMATIONS, LIGHTERS, SCENES, SHAPES, STICKS, isUnlocked, sanitizeConfig } from './catalog.mjs';
import { createStage } from './stage.mjs';
import { inhaleBurn, maxInhaleMs, passiveBurn } from './burn.mjs';
import { createAudio, createBreathMonitor } from './audio.mjs';
import { challengeStep, createChallenge, decodeRecipe, decodeReplay } from './player-tools.mjs';
import StickPicker from './StickPicker.vue';
import WorkshopPanels from './WorkshopPanels.vue';

const storage = 'smoke-workshop:';
const maxInhaleSeconds = maxInhaleMs / 1000;
const minInhaleMs = 120;
const igniteHoldMs = 450;
const manualAshThreshold = 0.025;
const manualAshChunk = 0.12;
const autoAshThreshold = 0.5;
const autoAshChunk = 0.17;
function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(storage + key)) ?? fallback; } catch { return fallback; }
}
function writeLocal(key, value) {
  try { localStorage.setItem(storage + key, JSON.stringify(value)); } catch { /* Browsing without storage remains playable. */ }
}

const blankRecords = () => ({ draws: 0, rings: 0, ashes: 0, scenes: [], sticks: [], best: {}, secret: false });
const savedConfig = sanitizeConfig({ ...DEFAULT_CONFIG, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, ...readLocal('config', {}) });
const config = reactive({ ...savedConfig, stick: DEFAULT_STICK.id });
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
const ashLevel = ref(0);
const inhaleMs = ref(0);
const exhaleMs = ref(0);
const ignitionCharge = ref(0);
const draws = ref(0);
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
const pickingStick = ref('entry');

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
// The server awards the day. Re-read its status if the page spans Beijing midnight.
const beijingDay = () => Math.floor((Date.now() + 8 * 3600000) / 86400000);
let presenceDay = beijingDay();
let replayFrame;
let anonymousPanel;
let returnFocus;
let authVersion = 0;
let refreshingAccount = false;

const ready = computed(() => Boolean(user.value?.nickname));
const completedCount = computed(() => ready.value ? user.value.completed ?? 0 : 0);
const activeDays = computed(() => ready.value ? user.value.activeDays ?? 0 : 0);
const available = id => isUnlocked(id, completedCount.value, activeDays.value);
const currentStick = computed(() => STICKS.find(stick => stick.id === config.stick) || DEFAULT_STICK);
const currentScene = computed(() => SCENES.find(scene => scene.id === config.scene) || SCENES[0]);
const spent = computed(() => progress.value >= 1);
const exhaling = computed(() => exhaleMs.value > 0);
const canRing = computed(() => ready.value && !replaying.value && exhaling.value);
const canAsh = computed(() => ready.value && !replaying.value && (lit.value || spent.value) && ashLevel.value >= manualAshThreshold);
const stageHint = computed(() => {
  const gesture = config.input === 'tap' ? '轻点烟支' : '按住烟支';
  if (replaying.value) return '正在回放';
  if (!lit.value) return spent.value ? `${gesture}换一根` : `${gesture}点火`;
  if (exhaling.value) return '吐气时可连点烟圈';
  if (inhaleMs.value > 0 && inhale?.source === 'tap') return '吸气中，稍后自动吐气';
  if (inhaleMs.value > 0) return `松手吐气，满 ${maxInhaleSeconds} 秒自动吐气`;
  return micOn.value ? '按住烟支或用气流吸气' : `${gesture}吸气`;
});
const breathLabel = computed(() => {
  if (replaying.value) return '回放中';
  if (exhaling.value) return '吐气剩余';
  if (inhaleMs.value) return '吸气';
  if (ignitionCharge.value) return '点火中';
  return '吸气 · 吐气';
});
const breathTime = computed(() => {
  const current = exhaling.value ? Math.max(100, exhaleMs.value) : inhaleMs.value;
  const total = exhaling.value ? exhale.duration : inhale?.limit ?? maxInhaleMs;
  return `${(current / 1000).toFixed(1)} / ${(total / 1000).toFixed(1)}`;
});
const progressPercent = computed(() => spent.value ? '0.0' : Math.max(0.1, (1 - progress.value) * 100).toFixed(1));
const meterPercent = computed(() => {
  if (exhaling.value) return exhaleMs.value / exhale.duration * 100;
  if (inhaleMs.value) return inhaleMs.value / inhale.limit * 100;
  return ignitionCharge.value * 100;
});
const labels = { tools: '工坊工具', settings: '雾效工具', scenes: '选择环境', leaderboard: '累计榜', challenges: '挑战与成就', works: '我的作品', gallery: '作品展厅', rooms: '联机房间', profile: '账号与记录', auth: '进入烟雾工坊', nickname: '设置公开昵称' };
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
    for (const key of ['draws', 'rings', 'ashes']) merged[key] = Math.max(Number(memory[key]) || 0, Number(synced[key]) || 0);
    for (const key of ['scenes', 'sticks']) {
      const collected = [memory[key], synced[key]].filter(Array.isArray).flat();
      merged[key] = [...new Set(collected)];
    }
    const bestKeys = new Set([...Object.keys(memory.best || {}), ...Object.keys(synced.best || {})]);
    merged.best = Object.fromEntries([...bestKeys].map(key => [key, Math.max(Number(memory.best?.[key]) || 0, Number(synced.best?.[key]) || 0)]));
    merged.secret = Boolean(memory.secret || synced.secret);
    Object.assign(records, merged);
    const stick = pickingStick.value === 'entry' ? stored.config?.stick ?? savedConfig.stick : config.stick;
    Object.assign(config, sanitizeConfig({ ...config, ...stored.config, stick }));
  } else if (data === null) Object.assign(records, blankRecords());
  if (!available(config.stick)) config.stick = DEFAULT_STICK.id;
}

async function refreshAccount({ initial = false } = {}) {
  if (refreshingAccount) return;
  refreshingAccount = true;
  const version = authVersion;
  try {
    const result = await api('/me', { signal: globalThis.AbortSignal?.timeout?.(10000) });
    if (version !== authVersion) return;
    offline.value = false;
    // A finish response may have already unlocked a style while /me was in flight.
    if (result.user && result.user.id === user.value?.id && result.user.total < user.value.total) return;
    loadAccount(result.user, initial || (result.user && user.value?.id !== result.user.id));
    if (result.user && !result.user.nickname) open('nickname');
  } catch {
    if (version !== authVersion) return;
    offline.value = true;
    if (initial) loadAccount(readLocal('account', null), true);
  } finally {
    refreshingAccount = false;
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
watch(pickingStick, picker => {
  document.documentElement.classList.toggle('smoke-stage-active', !picker);
  if (!picker) window.scrollTo(0, 0);
}, { flush: 'post' });

function open(value) {
  if (!panel.value) returnFocus = document.activeElement;
  authError.value = '';
  panel.value = value;
  cancelHold();
  nextTick(() => dialog.value?.focus());
}

function close() {
  anonymousPanel = null;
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
    authVersion++;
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
    if (lit.value) await finish();
    await api('/logout', { method: 'POST', body: {} });
    authVersion++;
    clearTimeout(preferenceTimer);
    loadAccount(null);
    if (spent.value) resetStick();
    disableMic();
    close();
    notice('已退出账号');
  } catch (error) { notice(error.message); }
}

async function toPresence() {
  if (offline.value || document.hidden) return;
  if (presenceDay !== beijingDay()) {
    presenceDay = beijingDay();
    if (ready.value) void refreshAccount();
  }
  try { online.value = (await api('/presence', ready.value ? { method: 'POST', body: {} } : {})).online; } catch { online.value = null; }
}

function rememberChoice(key, value) {
  if (!ready.value) return;
  if (!records[key].includes(value)) records[key] = [...records[key], value];
}

function showStickPicker() {
  if (lit.value && spent.value) void finish();
  cancelHold();
  closeExhale();
  pickingStick.value = 'switch';
  window.scrollTo(0, 0);
}

function showStage() {
  pickingStick.value = '';
  nextTick(() => canvas.value?.focus({ preventScroll: true }));
}

function selectStick(stick) {
  if (!available(stick.id)) return;
  sound?.resume();
  if (lit.value && stick.id !== config.stick) void finish();
  if (!lit.value && spent.value) resetStick();
  config.stick = stick.id;
  rememberChoice('sticks', stick.id);
  showStage();
}

function selectScene(scene) { config.scene = scene.id; rememberChoice('scenes', scene.id); }
function configure(value) {
  const next = sanitizeConfig({ ...config, ...value });
  if (!available(next.stick)) {
    next.stick = config.stick;
    notice('该款式尚未解锁，已保留当前烟支');
  }
  if (lit.value && next.stick !== config.stick) void finish();
  Object.assign(config, next);
}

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

function pushEffect(type, data = {}, { relay = true, record = true, channel = 'local' } = {}) {
  stage?.emit(type, data, { channel });
  sound?.play(type, data, channel);
  if (record && recording.value && clip.value.length < 180) {
    clip.value.push({ at: Math.min(30000, Math.round(performance.now() - recordingStart)), type, data: { ...data } });
  }
  if (relay && ['puff', 'ash', 'ring', 'draw'].includes(type)) {
    const event = { type, data: { ...data }, seq: ++eventSequence };
    liveEvent.value = event;
  }
}

// On a phone using a local HTTP address, randomUUID may not be exposed.
function roundNonce() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function ignite() {
  if (!requirePlayer() || lit.value) return;
  if (!available(config.stick)) {
    showStickPicker();
    return;
  }
  sound?.resume().catch(() => {});
  lit.value = true;
  progress.value = 0;
  ashLevel.value = 0;
  draws.value = 0;
  rememberChoice('sticks', config.stick);
  rememberChoice('scenes', config.scene);
  const owner = user.value.id;
  const started = {
    owner,
    receipt: offline.value ? Promise.resolve(null) : api('/rounds/start', { method: 'POST', body: { nonce: roundNonce(), stick: config.stick } })
      .then(receipt => ({ ...receipt, receivedAt: performance.now() })).catch(error => {
        if (round !== started) return null;
        if (error.status === 403 || error.status === 401) {
          round = null;
          lit.value = false;
          cancelHold();
          closeExhale();
          resetStick();
          config.stick = DEFAULT_STICK.id;
          showStickPicker();
          notice(error.message);
          void refreshAccount();
          return null;
        }
        notice(error.status === 429 ? error.message : '本根进入练习状态');
        return null;
      })
  };
  round = started;
  pushEffect('ignite', { power: 0.85 });
  stage?.setBurn({ lit: true, progress: 0, charging: 0, ash: 0, burning: false });
}

function burnPaper(amount) {
  const consumed = Math.min(1 - progress.value, amount);
  if (consumed <= 0) return;
  progress.value += consumed;
  ashLevel.value += consumed;
  if (ashLevel.value >= autoAshThreshold) shedAsh(autoAshChunk, true);
}

function closeExhale() {
  exhaleMs.value = 0;
  exhale = null;
  stage?.stopExhale();
  sound?.stopBreath();
}

function startInhale(source, now, limit = maxInhaleMs) {
  if (inhale || exhaling.value || !lit.value || spent.value || panel.value || pickingStick.value || replaying.value) return;
  inhale = { source, start: now, duration: 0, limit };
  sound?.play('inhale', { duration: limit / 1000 });
}

function advanceInhale(now) {
  const duration = Math.min(inhale.limit, Math.max(inhale.duration, now - inhale.start));
  burnPaper(inhaleBurn(duration - inhale.duration, currentStick.value.tarMg));
  inhale.duration = duration;
  inhaleMs.value = duration;
}

function cancelInhale() {
  if (inhale) sound?.stopBreath();
  inhale = null;
  inhaleMs.value = 0;
}

function releaseInhale(source, now) {
  if (inhale?.source !== source) return;
  advanceInhale(now);
  endInhale(now);
}

function endInhale(now) {
  const duration = inhale.duration;
  cancelInhale();
  if (duration >= minInhaleMs) beginExhale(now, duration);
}

function beginExhale(now, duration) {
  draws.value++;
  records.draws++;
  const power = 0.24 + duration / maxInhaleMs * 0.76;
  const secret = duration > 1940 && duration < 2070 && !records.secret;
  const breathSeconds = duration / 1000;
  exhale = { until: now + duration, duration, power, secret };
  exhaleMs.value = duration;
  pushEffect('puff', { power, duration: breathSeconds, exhaleDuration: breathSeconds, color: config.color });
  challengeAction('puff', { duration: breathSeconds });
  if (secret) {
    records.secret = true;
    notice('恰好 2 秒，点「吐烟圈」送出星光');
  }
}

function ring() {
  if (!canRing.value || !exhale || performance.now() >= exhale.until) return;
  const { power, secret } = exhale;
  exhale.secret = false;
  records.rings++;
  const aim = challenge.value?.mode === 'rings' ? lastPoint : {};
  pushEffect('ring', { ...aim, shape: secret ? 'star' : config.shape, color: secret ? '#f7c77d' : config.color, formation: config.formation, power });
  challengeAction('ring', lastPoint);
}

function shedAsh(amount, automatic = false) {
  ashLevel.value -= amount;
  if (!automatic) records.ashes++;
  pushEffect('ash', { ash: config.ash, power: 0.3 + amount * 2, amount, automatic });
}

function ash() {
  if (canAsh.value) shedAsh(Math.min(manualAshChunk, ashLevel.value * 0.72));
}

function resetStick() {
  progress.value = 0;
  ashLevel.value = 0;
  stage?.setBurn({ lit: false, progress: 0, charging: 0, ash: 0, burning: false });
}

async function finish() {
  if (!round) return;
  // Switching during the final exhale still counts if the paper has run out.
  const outcome = spent.value ? 'burned' : 'extinguished';
  const completed = round;
  const breathCount = spent.value ? draws.value : 0;
  round = null;
  lit.value = false;
  cancelHold();
  closeExhale();
  if (outcome === 'extinguished') resetStick();
  const receipt = await completed.receipt;
  if (!receipt?.id || user.value?.id !== completed.owner) return;
  if (outcome === 'burned') {
    const wait = Math.max(0, 1240 - (performance.now() - receipt.receivedAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    if (user.value?.id !== completed.owner) return;
  }
  try {
    const result = await api('/rounds/finish', { method: 'POST', body: { id: receipt.id, draws: breathCount, outcome } });
    if (outcome !== 'burned' || !result.counted) return;
    if (result.user?.id !== user.value?.id || result.user.total < user.value.total) return;
    const before = STICKS.filter(stick => !available(stick.id));
    loadAccount(result.user);
    const opened = before.filter(stick => available(stick.id));
    if (opened.length) {
      const names = opened.slice(0, 2).map(stick => stick.name).join('、');
      notice(`已解锁「${names}」${opened.length > 2 ? '等 ' + opened.length + ' 款' : ''}，可在烟盒中选择`);
    }
    flash.value = true;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flash.value = false; }, 1050);
  } catch (error) { notice(error.message); }
}

function tapStick(now) {
  if (!lit.value) {
    if (spent.value) resetStick();
    ignite();
  } else startInhale('tap', now, 850);
}

function cancelHold() {
  hold = null;
  ignitionCharge.value = 0;
  cancelInhale();
}

// The canvas uses pointer events. Cancel native tap zoom on the workbench,
// preserving exactly one click when a finger is released on its button.
function onStageTouchEnd(event) {
  sound?.resume();
  if (!event.cancelable || event.defaultPrevented || event.target.closest('.stage-text')) return;
  event.preventDefault();
  const button = event.target.closest('button');
  if (!button || button.disabled || event.touches.length || event.changedTouches.length !== 1) return;
  const { clientX, clientY } = event.changedTouches[0];
  if (button.contains(document.elementFromPoint(clientX, clientY))) button.click();
}

function onGesture(event, source = 'canvas') {
  const { type, x, y, onStick } = event;
  if (type === 'down') {
    if (hold || panel.value || pickingStick.value || replaying.value) return;
    if (!onStick) {
      lastPoint = { x, y };
      if (lit.value && ready.value) hold = { source, action: 'draw', x, y, distance: 0 };
      return;
    }
    if (exhaling.value || !requirePlayer() || (spent.value && lit.value)) return;
    sound?.resume().catch(() => {});
    const at = performance.now();
    const action = config.input === 'tap' ? 'tap' : lit.value ? 'inhale' : 'light';
    hold = { source, action, at };
    if (action === 'inhale') startInhale(source, at);
    return;
  }
  if (hold?.source !== source) return;
  if (type === 'move' && hold.action === 'draw') {
    lastPoint = { x, y };
    const dx = x - hold.x, dy = y - hold.y;
    if (Math.hypot(dx, dy) < 0.014 || performance.now() - drawAt < 35) return;
    drawAt = performance.now();
    hold.distance += Math.hypot(dx, dy);
    hold.x = x;
    hold.y = y;
    if (hold.distance > 0.045) {
      stage?.emit('drag', { x, y, dx, dy });
      pushEffect('draw', { x, y, dx, dy, color: config.color, power: 0.35 });
      challengeAction('draw', { x, y });
    }
    return;
  }
  if (type !== 'up' && type !== 'cancel') return;
  const active = hold;
  hold = null;
  ignitionCharge.value = 0;
  if (type === 'cancel') {
    if (inhale?.source === source) cancelInhale();
    return;
  }
  const now = performance.now();
  if (active.action === 'inhale') releaseInhale(source, now);
  if (active.action === 'tap' && onStick) tapStick(now);
  if (active.action === 'light' && now - active.at >= igniteHoldMs) {
    if (spent.value) resetStick();
    ignite();
  }
}

function tick(now) {
  const elapsed = lastTick && lit.value ? Math.min(120, now - lastTick) : 0;
  lastTick = now;
  if (exhale) {
    exhaleMs.value = Math.max(0, exhale.until - now);
    if (!exhaleMs.value) closeExhale();
  }
  if (hold?.action === 'light') {
    ignitionCharge.value = Math.min(1, Math.max(0, (now - hold.at) / igniteHoldMs));
    if (ignitionCharge.value === 1) {
      const { source } = hold;
      hold.action = 'inhale';
      ignitionCharge.value = 0;
      if (spent.value) resetStick();
      ignite();
      startInhale(source, now);
    }
  }
  if (lit.value && round && !panel.value && !pickingStick.value && !document.hidden && !replaying.value) {
    burnPaper(passiveBurn(elapsed, progress.value));
    if (inhale) {
      advanceInhale(now);
      if (inhale.duration >= inhale.limit) {
        if (hold?.source === inhale.source) hold = null;
        endInhale(now);
      }
    }
    if (spent.value && !inhale && !exhale) void finish();
  }
  if (challenge.value && !challenge.value.done && now % 500 < elapsed) challengeAction('tick');
  if (recording.value && now - recordingStart > 30000) toggleRecording();
  stage?.setBurn({ lit: lit.value || replaying.value, progress: progress.value, charging: ignitionCharge.value || inhaleMs.value / maxInhaleMs, ash: ashLevel.value, burning: !!inhale && inhale.duration < maxInhaleMs && !spent.value });
  burnFrame = requestAnimationFrame(tick);
}

function toggleRecording(fromTools = false) {
  if (!requirePlayer(fromTools ? 'works' : undefined)) return;
  if (fromTools) close();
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
  if (!Array.isArray(events) || !events.length) return;
  const valid = events.filter(item => Number.isFinite(item?.at) && item.at >= 0 && item.at <= 30000 && ['ignite', 'puff', 'ring', 'ash', 'draw'].includes(item.type)).slice(0, 180);
  if (!valid.length) return;
  // Clips only store the puff at release. Rebuild its lead-in without changing saved clips.
  for (const puff of valid.filter(event => event.type === 'puff')) {
    const seconds = puff.data?.duration;
    if (!Number.isFinite(seconds) || seconds <= 0) continue;
    const duration = Math.min(seconds, maxInhaleSeconds, puff.at / 1000);
    if (duration > 0) valid.push({ at: puff.at - duration * 1000, type: 'inhale', data: { duration } });
  }
  valid.sort((a, b) => a.at - b.at);
  if (replayFrame) cancelAnimationFrame(replayFrame);
  stage?.stopExhale('replay');
  sound?.resume();
  sound?.stopBreath('replay');
  cancelHold();
  closeExhale();
  let current = 0;
  let exhaleEnd = 0;
  const begin = performance.now();
  replaying.value = true;
  const frame = now => {
    while (current < valid.length && valid[current].at <= now - begin) {
      const event = valid[current++];
      if (event.type === 'inhale') {
        sound?.play('inhale', event.data, 'replay');
        continue;
      }
      pushEffect(event.type, event.data, { relay: false, record: false, channel: 'replay' });
      const duration = event.data?.exhaleDuration;
      if (event.type === 'puff' && Number.isFinite(duration) && duration > 0) exhaleEnd = now + Math.min(4, duration) * 1000;
    }
    if (current < valid.length || now < exhaleEnd) replayFrame = requestAnimationFrame(frame);
    else { replayFrame = 0; replaying.value = false; }
  };
  replayFrame = requestAnimationFrame(frame);
}

function loadWork(data) {
  if (!data) return;
  if (pickingStick.value) showStage();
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
      notice('已打开分享作品');
      loadWork({ ...item, config: item.config ?? item.payload?.config, events: item.replay?.events ?? item.replay ?? item.payload?.events });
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
  if (pickingStick.value) showStage();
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
  if (['puff', 'ring', 'ash', 'draw', 'drag', 'ignite'].includes(event?.type)) pushEffect(event.type, event.data, { relay: false, record: false, channel: 'remote' });
}

function keyDown(event) {
  if (event.key === 'Escape') {
    if (panel.value) close();
    else if (pickingStick.value === 'switch') showStage();
    return;
  }
  if (panel.value || pickingStick.value || event.repeat || event.target?.closest('input,select,textarea,button,a')) return;
  if (event.code === 'Space' || (event.key === 'Enter' && event.target === canvas.value)) {
    event.preventDefault();
    onGesture({ type: 'down', onStick: true }, 'keyboard');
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
  if (['Space', 'Enter', 'NumpadEnter'].includes(event.code) && hold?.source === 'keyboard' && !panel.value) {
    event.preventDefault();
    onGesture({ type: 'up', onStick: true }, 'keyboard');
  }
}

function markOffline() { offline.value = true; }
async function markOnline() {
  stage?.setStick(currentStick.value);
  await refreshAccount();
  await toPresence();
}
function onVisibility() {
  if (!document.hidden) {
    if (presenceDay !== beijingDay()) void toPresence();
    return;
  }
  cancelHold();
  closeExhale();
  if (micOn.value) disableMic();
}

onMounted(async () => {
  stage = createStage(canvas.value, { onGesture, initialStick: currentStick.value });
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
  sound.setConfig({ ...config });
  burnFrame = requestAnimationFrame(tick);
  addEventListener('keydown', keyDown);
  addEventListener('keyup', keyUp);
  addEventListener('offline', markOffline);
  addEventListener('online', markOnline);
  document.addEventListener('visibilitychange', onVisibility);
  await refreshAccount({ initial: true });
  await toPresence();
  // A transient /me failure may not produce a browser "online" event.
  presenceTimer = setInterval(() => {
    if (offline.value && navigator.onLine && !document.hidden) void markOnline();
    else void toPresence();
  }, 20000);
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
  document.documentElement.classList.remove('smoke-stage-active');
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
  <div class="smoke-app" :class="{ 'stage-open': !pickingStick }">
    <header class="smoke-header">
      <a class="smoke-brand" href="/smoke/" aria-label="赛博烟雾工坊首页">
        <span class="brand-ember" aria-hidden="true"><i></i><i></i></span>
        <span>赛博烟雾工坊 <small>SMOKE WORKSHOP</small></span>
      </a>
      <nav aria-label="工坊导航" class="smoke-head-nav">
        <button v-if="!pickingStick" type="button" class="head-control" @click="showStickPicker"><span aria-hidden="true" class="pack-icon"></span>烟盒</button>
        <button v-else-if="pickingStick === 'switch'" type="button" class="head-control" @click="showStage">返回烟台</button>
        <button type="button" class="head-control" aria-haspopup="dialog" @click="open('tools')"><span aria-hidden="true" class="tools-icon">•••</span>工具</button>
      </nav>
    </header>

    <main>
      <StickPicker v-if="pickingStick" :sticks="STICKS" :initial-id="config.stick" :busy="loading"
                   :completed="completedCount" :active-days="activeDays" :completed-today="user?.completedToday"
                   :signed-in="ready" :offline="offline"
                   @login="requirePlayer()" @select="selectStick" />

      <section v-show="!pickingStick" class="workbench-stage" aria-label="烟雾工作台" @touchend="onStageTouchEnd">
        <div class="stage-frame" :class="{illuminated: lit}">
          <canvas ref="canvas" class="smoke-canvas" role="button" aria-label="烟支" aria-describedby="stage-hint" tabindex="0" @contextmenu.prevent></canvas>
          <div class="stage-overlay">
            <div class="stage-identity stage-text">
              <span>{{ currentStick.name === currentStick.brand ? currentStick.region : currentStick.brand }}</span><small>{{ currentStick.tarMg }} mg</small>
              <h1 :style="{ color: currentStick.rarity.color }">{{ currentStick.name }}</h1>
            </div>
            <div class="stage-stats" :class="{flash}">
              <span>今日<strong>{{ user?.today || 0 }}</strong></span><span>累计<strong>{{ user?.total || 0 }}</strong></span><b v-if="flash" class="count-pop">+1</b>
            </div>
          </div>
          <div v-if="challenge && !challenge.done" class="challenge-hud" aria-live="polite">
            <div><span>{{ challenge.title }}</span><strong v-if="challenge.mode === 'rhythm' && challenge.targets[challenge.progress]">按住 {{ challenge.targets[challenge.progress].duration.toFixed(1) }} 秒</strong><strong v-else>{{ challenge.progress }} / {{ challenge.goal }}</strong></div>
            <button type="button" @click="challengeAction('finish')" aria-label="结束挑战">×</button>
          </div>
          <span v-if="challenge && !challenge.done && challenge.targets?.[challenge.progress] && ['rings','trace'].includes(challenge.mode)" class="challenge-target" aria-hidden="true" :style="{left: challenge.targets[challenge.progress].x * 100 + '%', top: challenge.targets[challenge.progress].y * 100 + '%'}"></span>
          <p id="stage-hint" class="stage-hint" :class="{'exhale-hint': canRing}">{{ stageHint }}</p>
          <div class="stage-footer">
            <span class="stage-text">{{ currentScene.name }}</span><span v-if="recording" aria-hidden="true">● 录制中</span><span v-else-if="lit || spent" aria-hidden="true">{{ draws }} 口 · 烟纸 {{ progressPercent }}%</span>
          </div>
        </div>

        <div class="action-dock" aria-label="烟雾操作">
          <button type="button" class="dock-button" :disabled="!canAsh" @click="ash"><span aria-hidden="true" class="ash-icon">⋰</span>弹烟灰</button>
          <div class="breath-readout" :class="{ 'exhale-readout': exhaling }">
            <span>{{ breathLabel }}</span><strong>{{ breathTime }} <small>秒</small></strong>
            <div class="breath-meter" aria-hidden="true"><i :style="{width: meterPercent + '%'}"></i></div>
          </div>
          <button type="button" class="dock-button ring-action" :disabled="!canRing" :class="{'ring-ready': canRing}" aria-describedby="stage-hint" @click="ring"><span aria-hidden="true" class="ring-icon"></span>吐烟圈</button>
        </div>
      </section>
    </main>

    <footer v-if="offline && !pickingStick" class="smoke-footer">离线练习</footer>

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
          <div v-else-if="panel === 'tools'" class="dialog-body">
            <div class="workshop-tools">
              <button type="button" @click="choosePanel('profile')">{{ ready ? '账号 · ' + user.nickname : '登录' }}</button>
              <button type="button" @click="choosePanel('leaderboard')">累计榜</button>
              <button type="button" @click="open('scenes')">切换环境</button>
              <button type="button" @click="open('settings')">雾效与声音</button>
              <button type="button" @click="choosePanel('challenges')">挑战与成就</button>
              <button type="button" @click="choosePanel('works')">我的作品</button>
              <button type="button" @click="choosePanel('gallery')">作品展厅</button>
              <button type="button" @click="choosePanel('rooms')">联机房间</button>
              <button type="button" @click="enableMic">{{ micOn ? '关闭麦克风' : '麦克风模式' }}</button>
              <button type="button" @click="toggleRecording(true)">{{ recording ? '结束录制' : '开始录制' }}</button>
              <button v-if="lit" type="button" @click="finish(); close()">熄灭当前烟支</button>
            </div>
            <label v-if="micOn" class="mic-meter">拾音电平 <meter min="0" max="1" :value="micLevel"></meter></label>
            <p class="online-caption">{{ offline ? '离线练习' : online === null ? '在线人数暂不可用' : `${online} 人在线` }}</p>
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
