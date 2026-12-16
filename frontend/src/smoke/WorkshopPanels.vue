<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { SCENES, STICKS, isUnlocked, unlockLabel, sanitizeConfig } from './catalog.mjs';
import {
  achievementList, cleanClip, createChallenge, currentChallengeId, listLocalWorks,
  removeLocalWork, saveLocalWork, shareUrl
} from './player-tools.mjs';
import './panels.css';

const props = defineProps({
  panel: String,
  api: { type: Function, required: true },
  user: Object,
  config: Object,
  recording: Boolean,
  clip: { type: Array, default: () => [] },
  records: { type: Object, default: () => ({}) },
  stats: Object,
  liveEvent: Object,
  challenge: Object,
  roomCode: String,
  challengeKey: String,
  challengeTarget: [Number, String],
  parentId: String,
  online: Number
});
const emit = defineEmits(['close', 'open', 'load', 'export-png', 'configure', 'launch-challenge', 'room-event', 'notice', 'refresh', 'logout', 'record']);

const titles = {
  leaderboard: '累计排行榜', challenges: '雾中挑战', works: '我的作品', gallery: '作品展厅',
  rooms: '双人雾房', profile: '我的记录'
};
const drawer = ref(null);
const readError = ref('');
const busy = ref(false);
const loading = ref(false);
const board = ref({ entries: [], rank: null });
const works = ref([]);
const nextOffset = ref(null);
const localWorks = ref([]);
const viewScope = ref('mine');
const workTitle = ref('');
const sourceWork = ref(null);
const shareText = ref('');
const importFile = ref(null);
const room = ref(null);
const roomError = ref('');
const inviteCode = ref('');
const relay = ref(null);
const relayBusy = ref(false);
const records = computed(() => props.records ?? {});
const profileStats = computed(() => props.stats ?? props.user ?? {});
const personalHistory = computed(() => [...(profileStats.value.history ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14));
const achievements = computed(() => achievementList(records.value, profileStats.value));
const collectedSticks = computed(() => STICKS.filter(stick => records.value.sticks?.includes(stick.id)));
const workPanel = computed(() => props.panel === 'works' || props.panel === 'gallery');
const active = computed(() => Object.hasOwn(titles, props.panel));
const roomFull = computed(() => (room.value?.players?.length ?? 0) > 1);
const owner = computed(() => String(room.value?.ownerId) === String(props.user?.id));
const relayPlayer = computed(() => room.value?.players?.find(player => String(player.id) === String(relay.value?.turn)));
const relayMyTurn = computed(() => String(relay.value?.turn) === String(props.user?.id));
const nextChallenges = computed(() => [currentChallengeId(), 'rhythm', 'rings', 'trace'].map(key => createChallenge(key)));
const incomingChallenge = computed(() => props.challengeKey ? createChallenge(props.challengeKey, props.challengeTarget) : null);
const roomTypes = new Set(['ignite', 'puff', 'ring', 'ash', 'draw', 'drag', 'snuff', 'new-stick']);
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'short', day: 'numeric' });
let sourceRequest = 0;
let roomCursor = 0;
let roomPoll = 0;
let roomRead = false;
let lastRoomStroke = 0;
let returnFocus;

function errorText(error, fallback) {
  return typeof error?.message === 'string' && error.message !== 'Failed to fetch' ? error.message : fallback;
}

async function action(task, fallback = '操作失败，请重试。') {
  if (busy.value) return;
  busy.value = true;
  readError.value = '';
  try {
    return await task();
  } catch (error) {
    readError.value = errorText(error, fallback);
  } finally {
    busy.value = false;
  }
}

function changeScope(scope) {
  if (viewScope.value === scope) return;
  sourceWork.value = null;
  pendingDelete.value = '';
  works.value = [];
  nextOffset.value = null;
  viewScope.value = scope;
  void loadPanel();
}

async function loadPanel() {
  const panel = props.panel;
  const ticket = ++sourceRequest;
  readError.value = '';
  localWorks.value = listLocalWorks(props.user?.id);
  if (panel !== 'leaderboard' && !(workPanel.value && viewScope.value !== 'local')) return;
  loading.value = true;
  try {
    if (panel === 'leaderboard') {
      const data = await props.api('/leaderboard');
      if (ticket === sourceRequest) board.value = data;
    } else {
      const data = await props.api(`/works?scope=${viewScope.value}`);
      if (ticket === sourceRequest) {
        works.value = data.works ?? [];
        nextOffset.value = data.nextOffset ?? null;
      }
    }
  } catch (error) {
    if (ticket === sourceRequest) readError.value = errorText(error, '暂时无法连接服务器，请稍后重试。');
  } finally {
    if (ticket === sourceRequest) loading.value = false;
  }
}

watch(() => props.panel, async (panel, before) => {
  if (!Object.hasOwn(titles, panel)) {
    sourceRequest += 1;
    loading.value = false;
    if (Object.hasOwn(titles, before)) returnFocus?.focus?.();
    return;
  }
  if (!Object.hasOwn(titles, before)) returnFocus = document.activeElement;
  sourceWork.value = null;
  shareText.value = '';
  works.value = [];
  nextOffset.value = null;
  viewScope.value = panel === 'gallery' ? 'public' : 'mine';
  await nextTick();
  drawer.value?.querySelector('[data-panel-close]')?.focus();
  void loadPanel();
}, { immediate: true });

function trapKeyboard(event) {
  if (event.key === 'Escape') {
    event.stopPropagation();
    emit('close');
    return;
  }
  if (event.key !== 'Tab') return;
  const items = [...drawer.value.querySelectorAll('button, input, a[href], [tabindex]')]
    .filter(item => !item.disabled && item.tabIndex >= 0 && item.getClientRects().length > 0);
  if (!items.length) return;
  const boundary = event.shiftKey ? items[0] : items.at(-1);
  if (document.activeElement === boundary) {
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0]).focus();
  }
}

async function copyUrl(url, title = '赛博烟雾工坊') {
  if (url.length > 12_000) {
    readError.value = '片段链接太长，请发布为作品后分享。';
    return;
  }
  shareText.value = '';
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      emit('notice', '链接已复制');
      return;
    } catch { /* show link when the browser blocks clipboard access */ }
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  shareText.value = url;
  await nextTick();
  drawer.value?.querySelector('[data-share-link]')?.select();
}

function draftWork(published = false) {
  return {
    title: workTitle.value.trim() || `${SCENES.find(scene => scene.id === props.config?.scene)?.name ?? '雾景'}${props.clip.length ? '回放' : '配方'}`,
    config: sanitizeConfig(props.config), replay: cleanClip(props.clip),
    parentId: props.parentId || undefined, published
  };
}

function saveDraft(target) {
  return action(async () => {
    const draft = draftWork(target === 'public');
    if (target === 'local') {
      saveLocalWork(draft, props.user?.id);
      viewScope.value = 'local';
      localWorks.value = listLocalWorks(props.user?.id);
      emit('notice', '作品已保存到本机');
      return;
    }
    const encoder = new TextEncoder();
    while (encoder.encode(JSON.stringify(draft)).length > 11_500 && draft.replay.length > 2) {
      let points = 0;
      const reduced = draft.replay.filter(event => !['draw', 'drag'].includes(event.type) || points++ % 2 === 0);
      draft.replay = reduced.length < draft.replay.length ? reduced : draft.replay.filter((_, index) => index % 2 === 0 || index === draft.replay.length - 1);
    }
    const { work } = await props.api('/works', { method: 'POST', body: draft });
    workTitle.value = '';
    viewScope.value = 'mine';
    emit('notice', work.published ? '作品已发布到展厅' : '作品已保存到账号');
    void loadPanel();
    if (work.published) await copyUrl(shareUrl({ work: work.id }), work.title);
  });
}

function detail(work) {
  if (work.id.startsWith('local-') || Array.isArray(work.replay)) return Promise.resolve(work);
  return props.api(`/works/${encodeURIComponent(work.id)}`).then(result => result.work);
}

function loadWork(work, mode) {
  return action(async () => {
    const selected = mode === 'replay' ? await detail(work) : work;
    const events = cleanClip(selected.replay?.events ?? selected.replay);
    if (mode === 'replay' && events.length === 0) {
      readError.value = '这件作品保存的是场景配方，可以直接套用。';
      return;
    }
    emit('load', {
      config: sanitizeConfig(selected.config), events: mode === 'replay' ? events : undefined,
      id: selected.id.startsWith('local-') ? undefined : selected.id,
      title: selected.title, remix: mode === 'remix'
    });
    emit('close');
  });
}

function changePublication(work) {
  return action(async () => {
    const { work: updated } = await props.api(`/works/${encodeURIComponent(work.id)}`, {
      method: 'PATCH', body: { published: !work.published }
    });
    works.value = works.value.map(item => item.id === updated.id ? updated : item);
    emit('notice', updated.published ? '作品已公开' : '作品已设为私藏');
  });
}

function favorite(work) {
  return action(async () => {
    const { work: changed } = await props.api(`/works/${encodeURIComponent(work.id)}/favorite`, {
      method: 'POST', body: { active: !work.isFavorite }
    });
    works.value = works.value.flatMap(item => {
      if (item.id !== changed.id) return [item];
      return viewScope.value === 'favorites' && !changed.isFavorite ? [] : [changed];
    });
    emit('notice', changed.isFavorite ? '已收藏' : '已取消收藏');
  });
}

function showSource(work) {
  return action(async () => {
    try {
      const { work: source } = await props.api(`/works/${encodeURIComponent(work.parentId)}`);
      sourceWork.value = source;
    } catch (error) {
      if (error?.status === 404) throw new Error('这件作品的来源已撤回公开。');
      throw error;
    }
  });
}

function copyWork(work) {
  return action(async () => {
    if (work.published) {
      await copyUrl(shareUrl({ work: work.id }), work.title);
      return;
    }
    const selected = await detail(work);
    const events = cleanClip(selected.replay?.events ?? selected.replay);
    await copyUrl(shareUrl(events.length ? { config: selected.config, replay: events, title: selected.title } : { recipe: selected.config }), selected.title);
  });
}

function deleteWork(work) {
  return action(async () => {
    if (work.id.startsWith('local-')) {
      removeLocalWork(work.id, props.user?.id);
      localWorks.value = listLocalWorks(props.user?.id);
    } else {
      await props.api(`/works/${encodeURIComponent(work.id)}`, { method: 'DELETE' });
      works.value = works.value.filter(item => item.id !== work.id);
    }
    emit('notice', '作品已删除');
  });
}

const pendingDelete = ref('');

function exportRecipe() {
  const content = JSON.stringify({ v: 1, kind: 'recipe', config: sanitizeConfig(props.config) }, null, 2);
  const objectUrl = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = '烟雾工坊配方.json';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  emit('notice', '配方已导出');
}

async function loadRecipe(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  await action(async () => {
    if (file.size > 96_000) throw new Error('请选择有效的 JSON 配方文件。');
    let value;
    try { value = JSON.parse(await file.text()); } catch { throw new Error('这个文件不是有效的 JSON 配方。'); }
    const parsed = value?.config ?? value;
    if (!parsed || typeof parsed !== 'object' || !Object.hasOwn(parsed, 'scene')) throw new Error('请选择从烟雾工坊导出的配方。');
    emit('configure', sanitizeConfig(parsed));
    emit('notice', '配方已应用');
    emit('close');
  });
}

function launchChallenge(id, target) {
  emit('launch-challenge', createChallenge(id, target));
  emit('close');
}

function copyChallenge(challenge) {
  return action(() => copyUrl(shareUrl({
    challenge: challenge.id, target: records.value.best?.[challenge.id] ?? 0
  }), challenge.title));
}

function resetRoom() {
  room.value = null;
  roomCursor = 0;
  relay.value = null;
  clearInterval(roomPoll);
  roomPoll = 0;
}

function readRoom(next) {
  room.value = next;
  if ((next.players?.length ?? 0) < 2) relay.value = null;
  for (const event of next.events ?? []) {
    if (event.seq <= roomCursor) continue;
    roomCursor = event.seq;
    if (String(event.senderId) === String(props.user?.id)) continue;
    if (event.kind === 'relay' && (next.players?.length ?? 0) > 1) relay.value = event.data;
    else if (roomTypes.has(event.kind)) emit('room-event', { type: event.kind, data: event.data });
  }
  roomCursor = Math.max(roomCursor, next.cursor ?? 0);
}

async function poll() {
  if (!room.value || roomRead || document.hidden) return;
  const id = room.value.id;
  roomRead = true;
  try {
    const { room: next } = await props.api(`/rooms/${encodeURIComponent(id)}?after=${roomCursor}`);
    if (room.value?.id !== id) return;
    readRoom(next);
    roomError.value = '';
  } catch (error) {
    if (room.value?.id !== id) return;
    if ([401, 403, 404].includes(error?.status)) resetRoom();
    roomError.value = errorText(error, '暂时连不上房间，正在重试。');
  } finally {
    roomRead = false;
  }
}

function enterRoom(code = '') {
  return action(async () => {
    roomError.value = '';
    const id = code.trim().toUpperCase();
    if (id && !/^[A-Z2-9]{6}$/.test(id)) throw new Error('输入六位房间号即可加入。');
    const { room: next } = await props.api(id ? `/rooms/${encodeURIComponent(id)}/join` : '/rooms', { method: 'POST', body: {} });
    resetRoom();
    readRoom(next);
    roomPoll = setInterval(poll, 1050);
    inviteCode.value = '';
  }, '暂时无法进入房间。');
}

function leaveRoom() {
  return action(async () => {
    if (!room.value) return;
    try {
      await props.api(`/rooms/${encodeURIComponent(room.value.id)}/leave`, { method: 'POST', body: {} });
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
    resetRoom();
    emit('notice', '已离开房间');
  });
}

function roomInvite() {
  if (room.value) return action(() => copyUrl(shareUrl({ room: room.value.id }), '来双人雾房一起玩'));
}

async function relayEvent(data) {
  if (!room.value || relayBusy.value) return;
  const id = room.value.id;
  relayBusy.value = true;
  try {
    await props.api(`/rooms/${encodeURIComponent(id)}/events`, { method: 'POST', body: { kind: 'relay', data } });
    if (room.value?.id === id) {
      relay.value = data;
      roomError.value = '';
    }
  } catch (error) {
    roomError.value = errorText(error, '接力信号没有送达，请重试。');
  } finally {
    relayBusy.value = false;
  }
}

function startRelay() {
  if (roomFull.value && owner.value) void relayEvent({ phase: 'turn', count: 0, goal: 8, turn: props.user.id });
}

watch(() => props.liveEvent, async event => {
  if (!event || !roomFull.value || !roomTypes.has(event.type)) return;
  const now = performance.now();
  if (event.type === 'draw' || event.type === 'drag') {
    if (now - lastRoomStroke < 150) return;
    lastRoomStroke = now;
  }
  const id = room.value.id;
  try {
    await props.api(`/rooms/${encodeURIComponent(id)}/events`, { method: 'POST', body: { kind: event.type, data: event.data ?? {} } });
    if (room.value?.id !== id || event.type !== 'ring' || relay.value?.phase !== 'turn' || !relayMyTurn.value) return;
    const count = relay.value.count + 1;
    const partner = room.value.players.find(player => String(player.id) !== String(props.user.id));
    if (partner) await relayEvent({ phase: count >= relay.value.goal ? 'done' : 'turn', count, goal: relay.value.goal, turn: partner.id });
  } catch (error) {
    if (room.value?.id === id && error?.status !== 429) roomError.value = errorText(error, '房间同步暂时中断。');
  }
});

watch(() => props.roomCode, code => {
  if (code) inviteCode.value = code.toUpperCase().slice(0, 6);
}, { immediate: true });
watch(() => props.user?.id, () => {
  resetRoom();
  localWorks.value = listLocalWorks(props.user?.id);
});
onBeforeUnmount(resetRoom);

function displayDate(value) {
  return dateFormatter.format(value);
}

function hasReplay(work) {
  if (typeof work.hasReplay === 'boolean') return work.hasReplay;
  const length = work.replay?.events?.length ?? work.replay?.length;
  return length > 0;
}

function loadMoreWorks() {
  return action(async () => {
    const scope = viewScope.value;
    const ticket = sourceRequest;
    const { works: page, nextOffset: offset } = await props.api(`/works?scope=${scope}&offset=${nextOffset.value}`);
    if (ticket === sourceRequest && viewScope.value === scope) {
      const listed = new Set(works.value.map(work => work.id));
      works.value = [...works.value, ...(page ?? []).filter(work => !listed.has(work.id))];
      nextOffset.value = offset ?? null;
    }
  });
}
</script>

<template>
  <button v-if="room && !active" class="ws-room-chip" type="button" @click="emit('open', 'rooms')">
    <span class="ws-dot" :class="{ 'ws-dot-live': roomFull }"></span>
    {{ relay?.phase === 'turn' ? (relayMyTurn ? '轮到你吐圈' : '等待搭档') : `雾房 ${room.players.length}/2` }}
  </button>

  <div v-if="active" class="ws-shade" @click.self="emit('close')">
    <section ref="drawer" class="ws-sheet" role="dialog" aria-modal="true" aria-labelledby="ws-panel-title" @keydown="trapKeyboard">
      <div class="ws-header">
        <h2 id="ws-panel-title">{{ titles[panel] }}</h2>
        <button type="button" class="ws-close" aria-label="关闭面板" data-panel-close @click="emit('close')">×</button>
      </div>

      <p v-if="readError" class="ws-error" role="status">{{ readError }}</p>
      <label v-if="shareText" class="ws-field ws-share">
        <span>分享链接</span>
        <input readonly :value="shareText" data-share-link @click="$event.target.select()">
      </label>

      <template v-if="panel === 'leaderboard'">
        <div class="ws-summary">
          <div><span>我的排名</span><strong>{{ board.rank ? `#${board.rank}` : '—' }}</strong></div>
          <div><span>今日体验</span><strong>{{ profileStats.today ?? 0 }}<small> 根</small></strong></div>
          <div><span>累计体验</span><strong>{{ profileStats.total ?? 0 }}<small> 根</small></strong></div>
        </div>
        <div class="ws-section-heading"><h3>全站累计</h3><button class="ws-quiet" type="button" :disabled="loading" @click="loadPanel">刷新</button></div>
        <p v-if="loading" class="ws-empty">正在读取排行榜…</p>
        <p v-else-if="!board.entries?.length && !readError" class="ws-empty">完成第一根后，就会出现在排行榜中。</p>
        <ol v-else class="ws-ranking">
          <li v-for="entry in board.entries" :key="entry.userId" :class="{ 'ws-me': String(entry.userId) === String(user?.id) }">
            <span class="ws-rank" :class="{ 'ws-rank-gold': entry.rank <= 3 }">{{ entry.rank }}</span>
            <span class="ws-person">{{ entry.nickname }} <small v-if="String(entry.userId) === String(user?.id)">你</small></span>
            <strong>{{ entry.total }} <small>根</small></strong>
          </li>
        </ol>
      </template>

      <template v-if="panel === 'profile'">
        <div class="ws-summary">
          <div><span>今日体验</span><strong>{{ profileStats.today ?? 0 }}<small> 根</small></strong></div>
          <div><span>累计体验</span><strong>{{ profileStats.total ?? 0 }}<small> 根</small></strong></div>
          <div><span>外观收录</span><strong>{{ collectedSticks.length }}<small> / {{ STICKS.length }}</small></strong></div>
        </div>
        <div class="ws-section-heading"><h3>近两周记录</h3><span>北京时间</span></div>
        <p v-if="!personalHistory.length" class="ws-empty">体验记录会显示在这里。</p>
        <ul v-else class="ws-history">
          <li v-for="day in personalHistory" :key="day.date"><time :datetime="day.date">{{ day.date }}</time><strong>{{ day.count }} 根</strong></li>
        </ul>
        <div class="ws-section-heading"><h3>成就</h3><span>{{ achievements.filter(item => item.unlocked).length }} / {{ achievements.length }}</span></div>
        <ul class="ws-achievements">
          <li v-for="item in achievements" :key="item.id" :class="{ 'ws-unlocked': item.unlocked }">
            <span aria-hidden="true">{{ item.icon }}</span><div><strong>{{ item.name }}</strong><small>{{ item.detail }}</small></div>
            <small>{{ item.unlocked ? '已解锁' : '待解锁' }}</small>
          </li>
        </ul>
        <div class="ws-section-heading"><h3>外观收藏</h3><span>活跃 {{ profileStats.activeDays ?? 0 }}/30 天 · 完成 {{ profileStats.completed ?? 0 }} 根</span></div>
        <p class="ws-empty">每天首次完整体验记 1 个活跃日，按北京时间计算，间断不清零。每根都计入累计进度，提前熄灭和离线练习除外。</p>
        <div v-if="collectedSticks.length" class="ws-collection">
          <button v-for="stick in collectedSticks" :key="stick.id" class="ws-tag" type="button"
                  :style="{ color: stick.rarity.color }"
                  :disabled="!isUnlocked(stick.id, profileStats.completed, profileStats.activeDays)"
                  @click="emit('configure', { stick: stick.id }); emit('close')">
            {{ stick.name }}<small v-if="!isUnlocked(stick.id, profileStats.completed, profileStats.activeDays)"> · {{ unlockLabel(stick) }}</small>
          </button>
        </div>
        <div class="ws-account-footer"><button class="ws-button" type="button" @click="emit('logout')">退出登录</button></div>
      </template>

      <template v-if="panel === 'challenges'">
        <div v-if="incomingChallenge" class="ws-card ws-invite">
          <h3>{{ incomingChallenge.title }}</h3>
          <p v-if="incomingChallenge.targetScore">好友成绩 {{ incomingChallenge.targetScore }} 分</p>
          <p v-else>好友邀请你体验这项挑战</p>
          <button class="ws-primary" type="button" @click="launchChallenge(incomingChallenge.id, incomingChallenge.targetScore)">接受挑战</button>
        </div>
        <div v-if="challenge?.done" class="ws-card ws-challenge-result">
          <h3>{{ challenge.title }}</h3>
          <p>本次 {{ challenge.score }} 分 · 完成 {{ challenge.progress }} / {{ challenge.goal }}</p>
          <p v-if="challenge.targetScore">好友 {{ challenge.targetScore }} 分 · {{ challenge.score >= challenge.targetScore ? '达到好友成绩' : `相差 ${challenge.targetScore - challenge.score} 分` }}</p>
          <button class="ws-button" type="button" @click="copyChallenge(challenge)">分享成绩挑战</button>
        </div>
        <div class="ws-card-list">
          <article v-for="item in nextChallenges" :key="item.id" class="ws-card">
            <div class="ws-card-top"><h3>{{ item.title }}</h3><span>{{ Math.round(item.duration / 1000) }} 秒</span></div>
            <p>{{ item.description }}</p>
            <p v-if="records.best?.[item.id]" class="ws-high-score">个人最好 {{ records.best[item.id] }} 分</p>
            <div class="ws-button-row">
              <button class="ws-primary" type="button" @click="launchChallenge(item.id)">开始</button>
              <button class="ws-button" type="button" :disabled="busy" @click="copyChallenge(item)">邀请好友</button>
            </div>
          </article>
        </div>
      </template>

      <template v-if="workPanel">
        <div v-if="panel === 'works'" class="ws-card ws-work-capture">
          <form class="ws-capture-form" @submit.prevent="saveDraft('account')">
            <label class="ws-field"><span>作品名</span><input v-model="workTitle" type="text" maxlength="40" placeholder="为当前雾景命名"></label>
            <p v-if="clip.length" class="ws-capture-count">本次录制 {{ clip.length }} 个动作</p>
            <div class="ws-button-row">
              <button class="ws-primary" type="submit" :disabled="busy || !user?.nickname">保存到账号</button>
              <button class="ws-button" type="button" :disabled="busy" @click="saveDraft('local')">保存到本机</button>
              <button class="ws-button" type="button" :disabled="busy || !user?.nickname" @click="saveDraft('public')">发布到展厅</button>
            </div>
          </form>
          <div class="ws-inline-tools">
            <button type="button" :aria-pressed="recording" @click="emit('record')">{{ recording ? '结束录制' : '录制手势' }}</button>
            <button type="button" @click="emit('export-png')">导出 PNG</button>
            <button type="button" :disabled="busy" @click="action(() => copyUrl(shareUrl({ recipe: config })))">分享配方</button>
            <button v-if="clip.length" type="button" :disabled="busy" @click="action(() => copyUrl(shareUrl({ config, replay: clip, title: workTitle })))">分享回放</button>
            <button type="button" @click="exportRecipe">导出配方</button>
            <button type="button" @click="importFile?.click()">导入配方</button>
            <input ref="importFile" type="file" accept=".json,application/json" class="ws-visually-hidden" tabindex="-1" aria-label="导入配方文件" @change="loadRecipe">
          </div>
        </div>

        <nav class="ws-work-tabs" aria-label="作品列表">
          <button v-for="tab in [{id:'mine',name:'我的作品'},{id:'local',name:'本机作品'},{id:'public',name:'公开展厅'},{id:'favorites',name:'我的收藏'}]" :key="tab.id" type="button" :aria-pressed="viewScope === tab.id" @click="changeScope(tab.id)">{{ tab.name }}</button>
        </nav>
        <article v-if="sourceWork" class="ws-card ws-invite">
          <div class="ws-card-top"><h3>二创来源</h3><button class="ws-quiet" type="button" aria-label="关闭二创来源" @click="sourceWork = null">关闭</button></div>
          <p>{{ sourceWork.title }} · {{ sourceWork.nickname }}</p>
          <button class="ws-button" type="button" :disabled="busy" @click="loadWork(sourceWork, 'remix')">使用来源配方</button>
        </article>
        <p v-if="loading && viewScope !== 'local'" class="ws-empty">正在读取作品…</p>
        <p v-else-if="!(viewScope === 'local' ? localWorks : works).length" class="ws-empty">{{ ({ mine:'还没有保存到账号的作品。', local:'还没有保存到本机的作品。', public:'展厅还没有公开作品。', favorites:'还没有收藏的作品。' })[viewScope] }}</p>
        <div v-else class="ws-card-list">
          <article v-for="work in (viewScope === 'local' ? localWorks : works)" :key="work.id" class="ws-card ws-work-card">
            <div class="ws-card-top">
              <h3>{{ work.title }}</h3>
              <span v-if="work.createdAt">{{ displayDate(work.createdAt) }}</span>
            </div>
            <p>{{ work.nickname || '本机作品' }} <span v-if="work.published">· 公开</span> <span v-if="work.favoriteCount">· {{ work.favoriteCount }} 人收藏</span></p>
            <div class="ws-button-row">
              <button v-if="hasReplay(work)" class="ws-primary" type="button" :disabled="busy" @click="loadWork(work, 'replay')">回放</button>
              <button class="ws-button" type="button" :disabled="busy" @click="loadWork(work, 'remix')">{{ work.published ? '二创' : '套用配方' }}</button>
              <button class="ws-button" type="button" :disabled="busy" @click="copyWork(work)">分享</button>
            </div>
            <div v-if="work.published || work.parentId || viewScope === 'mine' || viewScope === 'local'" class="ws-inline-tools">
              <button v-if="work.published" type="button" :disabled="busy" @click="favorite(work)">{{ work.isFavorite ? '取消收藏' : '收藏' }}</button>
              <button v-if="work.parentId" type="button" :disabled="busy" @click="showSource(work)">二创来源</button>
              <button v-if="viewScope === 'mine'" type="button" :disabled="busy" @click="changePublication(work)">{{ work.published ? '设为私藏' : '公开展示' }}</button>
              <template v-if="viewScope === 'mine' || viewScope === 'local'">
                <button v-if="pendingDelete !== work.id" type="button" :disabled="busy" @click="pendingDelete = work.id">删除</button>
                <template v-else>
                  <button type="button" class="ws-danger" :disabled="busy" @click="deleteWork(work)">确认删除</button>
                  <button type="button" @click="pendingDelete = ''">保留</button>
                </template>
              </template>
            </div>
          </article>
        </div>
        <button v-if="viewScope !== 'local' && nextOffset !== null" class="ws-button ws-more" type="button" :disabled="busy || loading" @click="loadMoreWorks">加载更多作品</button>
      </template>

      <template v-if="panel === 'rooms'">
        <p v-if="roomError" class="ws-error" role="status">{{ roomError }}</p>
        <p v-if="Number.isFinite(online)" class="ws-online"><span class="ws-dot ws-dot-live"></span>当前在场 {{ online }} 人</p>
        <template v-if="room">
          <div class="ws-card">
            <div class="ws-card-top"><h3>房间号 <strong class="ws-room-code">{{ room.code || room.id }}</strong></h3><span>{{ room.players.length }} / 2 人</span></div>
            <ul class="ws-room-players"><li v-for="player in room.players" :key="player.id">{{ player.nickname }} <span v-if="String(player.id) === String(user?.id)">你</span></li></ul>
            <p>{{ roomFull ? '点火、吐雾、烟圈和手绘轨迹会同步到搭档画布。' : '把房间链接发给一位好友，一起画雾。' }}</p>
            <div class="ws-button-row">
              <button class="ws-primary" type="button" :disabled="busy" @click="roomInvite">复制邀请链接</button>
              <button class="ws-button" type="button" @click="emit('close')">回到画布</button>
              <button class="ws-button" type="button" :disabled="busy" @click="leaveRoom">离开房间</button>
            </div>
          </div>
          <div v-if="roomFull" class="ws-card ws-relay">
            <div class="ws-card-top"><h3>烟圈接力</h3><span v-if="relay">{{ relay.count }} / {{ relay.goal }}</span></div>
            <p v-if="relay?.phase === 'done'">接力完成，两人联手吐出了 {{ relay.goal }} 枚烟圈。</p>
            <p v-else-if="relay?.phase === 'turn'">{{ relayMyTurn ? '轮到你了，回到画布吐出一枚烟圈。' : `这回合由 ${relayPlayer?.nickname ?? '搭档'} 吐圈。` }}</p>
            <p v-else>两人轮流吐圈，合力完成八次。</p>
            <button v-if="owner && relay?.phase !== 'turn'" class="ws-primary" type="button" :disabled="relayBusy" @click="startRelay">{{ relay?.phase === 'done' ? '再来一轮' : '开始接力' }}</button>
          </div>
        </template>
        <template v-else>
          <div class="ws-card ws-invite">
            <h3>创建双人房间</h3>
            <p>邀请一位好友，两边的画布都能看到对方的雾。</p>
            <button class="ws-primary" type="button" :disabled="busy || !user?.nickname" @click="enterRoom()">创建房间</button>
          </div>
          <form class="ws-card ws-join" @submit.prevent="enterRoom(inviteCode)">
            <label class="ws-field"><span>加入好友房间</span><input v-model="inviteCode" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="6 位房间号" aria-label="房间号"></label>
            <button class="ws-button" type="submit" :disabled="busy || !user?.nickname || !inviteCode.trim()">加入</button>
          </form>
        </template>
      </template>
    </section>
  </div>
</template>
