<script setup>
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { DAILY_STICKS, RARITIES, isUnlocked, unlockLabel } from './catalog.mjs';

const props = defineProps({
  sticks: { type: Array, required: true },
  initialId: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  completed: { type: Number, default: 0 },
  activeDays: { type: Number, default: 0 },
  completedToday: Boolean,
  signedIn: Boolean,
  offline: Boolean,
});

const emit = defineEmits(['select', 'login']);
const unitId = useId();
const chosenId = ref('');
const activeTier = ref(null);
const region = ref('');
const family = ref('');
const ownedOnly = ref(false);
const calendar = ref(false);
const showRules = ref(false);
const pageSize = 9;
const available = stick => isUnlocked(stick.id, props.completed, props.activeDays);
const regions = computed(() => [...new Set(props.sticks.map(s => s.region))].sort((a, b) => a.localeCompare(b, 'zh-CN')));
const inRegion = stick => !region.value || stick.region === region.value;
const families = computed(() => [...new Map(props.sticks.filter(inRegion).map(s => [s.family, s.brand]))]
  .sort((a, b) => a[1].localeCompare(b[1], 'zh-CN')));
// Keep the first ten styles in front of the newer designs.
const featured = ['sd-bai', 'sh-peony', 'hn-baisha', 'fj-red', 'fj-grey', 'jx-qingci', 'gd-1906', 'zj-white'];
const additions = ['js-xuan', 'sn-luck', 'fj-bridge', 'tw-cherry', 'fj-jing', 'ha-lu', 'fj-feng', 'jx-teng'];
const byRarity = computed(() => {
  const [first, tenth] = props.initialId === 'shuangxi' ? ['shuangxi', 'tideline'] : ['tideline', 'shuangxi'];
  const order = [first, ...featured, tenth, ...additions];
  const priority = id => order.includes(id) ? order.indexOf(id) : order.length;
  return [...props.sticks].sort((a, b) =>
    a.rarity.min - b.rarity.min || (a.rule.day || 0) - (b.rule.day || 0) ||
    (a.rule.count === 0 ? priority(a.id) - priority(b.id) : 0));
});
const group = computed(() => byRarity.value.filter(s => inRegion(s) && (!family.value || s.family === family.value)));
const owned = computed(() => group.value.filter(available));
const filtered = computed(() => ownedOnly.value ? owned.value : group.value.filter(s =>
  activeTier.value === null || s.rarity.min === activeTier.value));
const selected = computed(() => filtered.value.find(s => s.id === (chosenId.value || props.initialId)) ?? filtered.value[0]);
const page = computed(() => Math.max(0, Math.floor(filtered.value.indexOf(selected.value) / pageSize)));
const pages = computed(() => Math.ceil(filtered.value.length / pageSize));
const visibleSticks = computed(() => filtered.value.slice(page.value * pageSize, (page.value + 1) * pageSize));
const locked = computed(() => !selected.value || !available(selected.value));
const daily = computed(() => DAILY_STICKS.map(({ id }) => props.sticks.find(s => s.id === id)));
const milestones = computed(() => RARITIES.map(tier => props.sticks.find(s => s.id === tier.milestone)));
const nextDaily = computed(() => daily.value[props.activeDays]);
const nextCount = computed(() => milestones.value.find(s => s.rule.count > props.completed));
const previousCount = computed(() => [...RARITIES].reverse().find(t => t.unlockAt <= props.completed)?.unlockAt ?? 0);
const loadedCovers = ref(new Set());
const failed = ref(new Set());
function retryImages() { failed.value.clear(); }
onMounted(() => window.addEventListener('online', retryImages));
onUnmounted(() => window.removeEventListener('online', retryImages));
watch(() => props.offline, value => { if (!value) retryImages(); });

const previewArt = computed(() => {
  const art = selected.value?.art;
  if (!art || (failed.value.has(art.closed) && failed.value.has(art.thumb))) return null;
  return art;
});

// Change location first, then narrow its catalogue by series, tier or ownership.
function browse({ area = '', series = '', tier = null, unlocked = false, id = selected.value?.id } = {}) {
  region.value = area;
  family.value = series;
  activeTier.value = tier;
  ownedOnly.value = unlocked;
  chosenId.value = filtered.value.some(s => s.id === id) ? id : filtered.value[0]?.id;
}

function filterGroup(options) {
  browse({ area: region.value, series: family.value, ...options });
}

const alternatives = computed(() => filtered.value.filter(s => available(s) && s !== selected.value));
function surprise() {
  const choices = alternatives.value;
  if (!choices.length) return;
  chosenId.value = choices[Math.floor(Math.random() * choices.length)].id;
}

function turn(offset) {
  const target = filtered.value[(page.value + offset) * pageSize];
  if (target) chosenId.value = target.id;
}

function toggleCalendar() {
  showRules.value = false;
  calendar.value = !calendar.value;
  if (calendar.value) {
    const target = nextDaily.value ?? daily.value.at(-1);
    browse({ id: target.id });
  }
}

let swipe;
function swipeStart(event) {
  swipe = event.touches.length === 1 ? event.touches[0] : null;
}
function swipeEnd(event) {
  if (!swipe || event.touches.length) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipe.clientX;
  if (Math.abs(dx) > 46 && Math.abs(dx) > 1.6 * Math.abs(touch.clientY - swipe.clientY)) turn(dx < 0 ? 1 : -1);
  swipe = null;
}

function palette(stick) {
  return {
    '--rarity': stick.rarity.color,
    '--pack-paper': stick.paper,
    '--pack-accent': stick.accent,
    '--pack-filter': stick.filter,
    '--pack-ink': stick.ink,
  };
}

function confirmSelection() {
  if (selected.value && !props.busy && !locked.value) emit('select', selected.value);
}
</script>

<template>
  <section class="stick-picker" :aria-labelledby="`${unitId}-title`">
    <header class="picker-heading">
      <h1 :id="`${unitId}-title`">{{ calendar ? '30 天图鉴' : '选一款烟支' }}</h1>
      <div class="picker-links">
        <button v-if="!signedIn && !busy && !offline" type="button" @click="emit('login')">登录</button>
        <small v-else-if="offline">离线练习</small>
        <button type="button" :aria-expanded="showRules" :aria-controls="`${unitId}-rules`" @click="showRules = !showRules">{{ showRules ? '收起说明' : '解锁条件' }}</button>
        <button class="picker-album" type="button" :aria-expanded="calendar" @click="toggleCalendar">{{ calendar ? '返回选款' : '30 天图鉴' }}</button>
      </div>
    </header>

    <section v-show="showRules" :id="`${unitId}-rules`" class="picker-rules" aria-label="解锁条件">
      <p><strong>累计根数</strong>登录后在线完成整支，今日和累计各加 1。中途换款、熄灭、退出或离线练习都不计入。下表适用于按根数解锁的款式。</p>
      <ul>
        <li v-for="item in milestones" :key="item.id">
          <b :style="{ color: item.rarity.color }">{{ item.rarity.name }}</b>
          <span>{{ item.rule.count ? '累计 ' + item.rule.count + ' 根' : '初始开放' }}</span>
        </li>
      </ul>
      <p><strong>活跃天数</strong>标有天数的款式按 30 天图鉴解锁。每天首次完成记 1 天。同一天多次完成只增加累计根数。按北京时间换日，中断或跨月都不清零。</p>
      <p><strong>地区款式</strong>名称与参数用于虚拟体验。标有「创作」的款式是地区主题设计。</p>
    </section>

    <div class="picker-layout">
      <aside v-if="selected" class="picker-preview" aria-label="所选款式" :style="palette(selected)">
        <div v-if="previewArt" class="picker-art pack-preview" aria-hidden="true">
          <span class="picker-art-orbit"></span>
          <span :key="selected.id" class="pack-images" @error.capture="failed.add($event.target.src)">
            <img v-if="!loadedCovers.has(previewArt.closed) && !failed.has(previewArt.thumb)"
                 class="pack-placeholder" :src="previewArt.thumb" alt="" draggable="false" />
            <img v-if="!failed.has(previewArt.closed)" class="pack-closed" :src="previewArt.closed"
                 fetchpriority="high" alt="" draggable="false" @load="loadedCovers.add($event.target.src)" />
            <img v-if="!failed.has(previewArt.stick)" class="pack-stick" :src="previewArt.stick" alt="" draggable="false" />
          </span>
        </div>
        <div v-else class="picker-art" aria-hidden="true" :data-pattern="selected.pattern">
          <span class="picker-art-orbit"></span>
          <span class="picker-art-floor"></span>
          <div class="picker-render">
            <span class="picker-box-depth"></span>
            <span class="picker-box">
              <span class="picker-box-lid"></span>
              <span class="picker-box-frame">
                <span class="picker-box-insignia"></span>
              </span>
              <span class="picker-box-edge"></span>
            </span>
            <span class="picker-art-stick"></span>
          </div>
        </div>
        <div class="picker-caption" aria-live="polite" aria-atomic="true">
          <span class="picker-tier">{{ selected.rarity.name }}</span>
          <h2>{{ selected.name }}</h2>
          <strong class="picker-rate">{{ selected.tarMg }} mg</strong>
        </div>
        <div class="picker-confirm">
          <span class="picker-confirm-summary"><small>{{ locked ? '预览款式' : '已选款式' }}</small><strong>{{ selected.name }}</strong></span>
          <button v-if="!calendar && alternatives.length" type="button" class="picker-dice"
                  aria-label="随机选款" title="从当前已解锁的款式里随机预览一款" :disabled="busy" @click="surprise">
            <svg viewBox="0 0 20 20" width="17" height="17" fill="currentColor" aria-hidden="true">
              <rect x="2" y="2" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"/>
              <circle cx="6" cy="6" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="14" cy="14" r="1.6"/>
            </svg>随机
          </button>
          <button type="button" :disabled="busy || locked" @click="confirmSelection">
            <template v-if="busy">正在加载</template>
            <template v-else-if="locked"><i class="picker-lock" aria-hidden="true"></i>{{ unlockLabel(selected) }}</template>
            <template v-else>使用这款<span aria-hidden="true">→</span></template>
          </button>
        </div>
      </aside>

      <div v-if="calendar" class="picker-calendar">
        <div class="calendar-heading">
          <strong>已收集 {{ activeDays }} / {{ daily.length }}</strong>
          <span>{{ offline ? '离线不计进度' : activeDays >= daily.length ? '已全部集齐' : completedToday ? '今日已收集' : '今日待完成' }}</span>
        </div>
        <p>登录后每天首次完整体验解锁一款，间断不清零。</p>
        <div class="calendar-grid">
          <button v-for="item in daily" :key="item.id" type="button"
                  :aria-pressed="selected.id === item.id" :class="{ collected: available(item) }"
                  :aria-label="`第 ${item.rule.day} 天，${item.name}，${available(item) ? '已收集' : '未收集'}`"
                  :style="palette(item)" @click="chosenId = item.id">
            <small>第 {{ item.rule.day }} 天<span v-if="available(item)"> ✓</span></small>
            <strong :class="{ 'long-name': item.name.length > 3 }">{{ item.name }}</strong>
          </button>
        </div>
      </div>
      <div v-else class="picker-catalog">
        <div class="picker-journey" aria-live="polite">
          <button type="button" :disabled="busy || !nextDaily" @click="browse({ id: nextDaily.id })">
            <span>活跃日 <b>{{ activeDays }}/{{ DAILY_STICKS.length }} 天</b></span>
            <i><em :style="{ width: (100 * activeDays / DAILY_STICKS.length) + '%' }"></em></i>
            <small v-if="busy">读取进度中</small>
            <small v-else-if="nextDaily">{{ completedToday ? '下次活跃' : '今日完成 1 根' }} · <strong :style="{ color: nextDaily.rarity.color }">{{ nextDaily.name }}</strong> ›</small>
            <small v-else>30 天款式已集齐</small>
          </button>
          <button type="button" :disabled="busy || !nextCount" @click="browse({ id: nextCount.id })">
            <span>累计完成 <b>{{ completed }} 根</b></span>
            <i><em :style="{ width: (nextCount ? 100 * (completed - previousCount) / (nextCount.rule.count - previousCount) : 100) + '%' }"></em></i>
            <small v-if="busy">读取进度中</small>
            <small v-else-if="nextCount">再完成 {{ nextCount.rule.count - completed }} 根 · <strong :style="{ color: nextCount.rarity.color }">{{ nextCount.name }}</strong> ›</small>
            <small v-else>累计款式已集齐</small>
          </button>
        </div>
        <nav class="picker-series" aria-label="按稀有度筛选烟支">
          <button type="button" :aria-pressed="activeTier === null && !ownedOnly" @click="filterGroup({})">全部</button>
          <button v-for="tier in RARITIES" :key="tier.min" type="button"
                  :style="{ '--rarity': tier.color }" :aria-pressed="activeTier === tier.min"
                  :disabled="!group.some(s => s.rarity.min === tier.min)"
                  :aria-label="`${tier.name}，${tier.colorName}`" @click="filterGroup({ tier: tier.min })">
            {{ tier.name }}
          </button>
        </nav>
        <div class="picker-tools">
          <select aria-label="按地区筛选" :value="region" @change="browse({ area: $event.target.value })">
            <option value="">地区</option>
            <option v-for="area in regions" :key="area" :value="area">{{ area }}</option>
          </select>
          <select aria-label="按系列筛选" :disabled="families.length === 1" :value="family" @change="filterGroup({ series: $event.target.value })">
            <option value="">{{ families.length === 1 ? families[0][1] : '系列' }}</option>
            <option v-for="[key, brand] in families.length > 1 ? families : []" :key="key" :value="key">{{ brand }}</option>
          </select>
          <button type="button" :aria-pressed="ownedOnly" :disabled="!owned.length"
                  :aria-label="`已解锁 ${owned.length} 款，共 ${group.length} 款`"
                  @click="filterGroup({ unlocked: !ownedOnly })">已解锁 {{ owned.length }}<span>/{{ group.length }}</span></button>
          <div v-if="pages > 1" class="picker-pages">
            <button type="button" aria-label="上一页" :disabled="page === 0" @click="turn(-1)">‹</button>
            <span aria-live="polite">{{ page + 1 }} / {{ pages }}</span>
            <button type="button" aria-label="下一页" :disabled="page + 1 === pages" @click="turn(1)">›</button>
          </div>
          <span v-else>{{ filtered.length }} 款</span>
        </div>
        <fieldset class="picker-options show-all" @touchstart.passive="swipeStart" @touchend.passive="swipeEnd" @touchcancel="swipe = null">
          <legend class="picker-sr-only">烟支款式</legend>
          <label v-for="stick in visibleSticks" :key="stick.id" class="picker-option">
            <input
              class="picker-sr-only picker-radio"
              type="radio"
              :name="`${unitId}-stick`"
              :value="stick.id"
              :checked="selected?.id === stick.id"
              @change="chosenId = stick.id"
            />
            <span class="picker-option-content" :style="palette(stick)" :data-pattern="stick.pattern">
              <span class="picker-swatch" aria-hidden="true">
                <img v-if="stick.art?.thumb && !failed.has(stick.art.thumb)" :src="stick.art.thumb" alt="" draggable="false" @error="failed.add($event.target.src)" />
                <i v-else></i>
              </span>
              <span class="picker-option-copy">
                <strong :class="{ 'long-name': stick.name.length > 4 }">{{ stick.name }}</strong>
                <span class="picker-sr-only">{{ stick.rarity.name }}</span>
                <small class="picker-spec">{{ stick.region }} · {{ stick.brand }}</small>
                <small class="picker-rule">{{ unlockLabel(stick) }}</small>
              </span>
              <i v-if="!available(stick)" class="picker-lock" aria-hidden="true"></i>
              <span v-else class="picker-option-check" aria-hidden="true"></span>
            </span>
          </label>
        </fieldset>
      </div>
    </div>
  </section>
</template>

<style scoped>
.stick-picker {
  --picker-light: #edf5ed;
  --picker-muted: #b1c1b8;
  --picker-line: #334740;
  --picker-gold: #f2ca91;
  width: min(100% - 48px, 1120px);
  min-width: 0;
  margin: 0 auto;
  padding: clamp(38px, 7.5vh, 84px) 0 76px;
  color: var(--picker-light);
}

.picker-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 clamp(24px, 4vw, 40px); }
.picker-heading h1, .picker-caption h2 { font-family: Georgia, "Noto Serif SC", "Songti SC", SimSun, serif; }
.picker-heading h1 { margin: 0; font-size: clamp(2.35rem, 5.5vw, 4.6rem); font-weight: 600; line-height: 1.03; letter-spacing: -.035em; }
.picker-heading button, .picker-heading small { font-size: clamp(.72rem, 2.9vw, .9rem); color: var(--picker-muted); }
.picker-heading button { background: transparent; border: 0; padding: 8px 0 8px 6px; color: var(--picker-gold); }
.picker-layout { display: grid; grid-template-columns: minmax(270px, .9fr) minmax(0, 1.6fr); gap: clamp(20px, 3.4vw, 42px); align-items: start; }

.picker-preview {
  position: sticky;
  top: 18px;
  min-width: 0;
  isolation: isolate;
  border: 1px solid var(--picker-line);
  border-radius: 17px;
  background: #172522;
  box-shadow: 0 21px 60px #07100c66;
}

.picker-art {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  min-width: 0;
  min-height: clamp(240px, 36vh, 328px);
  aspect-ratio: 1.52;
  overflow: hidden;
  border-radius: 16px 16px 0 0;
  border-bottom: 1px solid #647e6927;
  background: radial-gradient(ellipse at 52% 42%, #446456 0%, #243b34 45%, #152521 82%);
}

.picker-art::before {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(90deg, transparent 0 21px, #b4d1ad0d 21px 22px), repeating-linear-gradient(0deg, transparent 0 21px, #b4d1ad0d 21px 22px);
  mask-image: radial-gradient(ellipse at center, #000 30%, transparent 82%);
  content: '';
}

.picker-art-orbit { position: absolute; width: 62%; aspect-ratio: 1; border: 1px solid #a8ccab44; border-radius: 50%; }
.picker-art-orbit::before, .picker-art-orbit::after { position: absolute; border-radius: 50%; content: ''; }
.picker-art-orbit::before { inset: 9%; border: 1px dashed #b5d7ba32; }
.picker-art-orbit::after { inset: -8%; border: 1px solid #b5d7ba20; }
.picker-art-floor { position: absolute; width: 54%; height: 10%; bottom: 10%; border-radius: 50%; background: #050e094d; filter: blur(9px); transform: rotate(-5deg); }

.pack-preview {
  background: radial-gradient(ellipse at 47% 43%, #456487, #20394c 47%, #112223 86%);
  background: radial-gradient(ellipse at 47% 43%, color-mix(in srgb, var(--pack-ink) 59%, #9ebbc5), color-mix(in srgb, var(--pack-ink) 40%, #24373b) 47%, #112223 86%);
}
.pack-images {
  position: absolute;
  top: 50%;
  left: 50%;
  height: 88%;
  aspect-ratio: .8;
  transform: translate(-50%, -50%);
  pointer-events: none;
  filter: drop-shadow(3px 7px 7px #01081466);
}
.pack-images img { position: absolute; left: 39%; width: auto; transform: translateX(-50%); }
.pack-closed, .pack-placeholder { height: 100%; bottom: 0; }
.pack-images .pack-stick { height: 89%; bottom: 2.3%; left: 90%; }

.picker-render { position: relative; width: 49%; max-width: 222px; height: 75%; transform: translate(-2%, -1%) rotate(-9deg); }
.picker-box, .picker-box-depth { position: absolute; inset: 5% 23% 4% 8%; border-radius: 5px; }
.picker-box-depth {
  inset: 4% 17% 5% 12%;
  background: linear-gradient(135deg, var(--pack-accent) 0 16%, var(--pack-filter) 29%, var(--pack-ink) 76%);
  box-shadow: 9px 13px 18px #09141190;
  transform: skewY(-8deg);
}

.picker-box {
  display: block;
  overflow: hidden;
  border: 1px solid #f7fff170;
  background: linear-gradient(126deg, #fff5 0%, transparent 47%, #0a18173b 100%), var(--pack-ink);
  box-shadow: inset 0 0 0 2px #07312b22, inset 0 -8px 14px #080e114e;
}

.picker-box-lid { position: absolute; inset: 0 0 auto; height: 30%; background: linear-gradient(145deg, var(--pack-paper), var(--pack-accent)); border-bottom: 2px solid #122722b0; }
.picker-box-lid::after { position: absolute; inset: auto 0 4px; border-bottom: 1px solid #fff8; content: ''; }
.picker-box-frame {
  position: absolute;
  inset: 37% 12% 15%;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--pack-accent);
  background: var(--picker-motif, radial-gradient(ellipse at center, #fff5 0 9%, transparent 11%) 0 0 / 16px 10px), linear-gradient(150deg, var(--pack-filter), var(--pack-ink));
  box-shadow: inset 0 0 0 3px var(--pack-ink);
}

.picker-box-insignia { width: 45%; aspect-ratio: 1; border: 1px solid var(--pack-paper); border-radius: 50%; background: var(--pack-ink); box-shadow: 0 0 0 4px #0a171968; transform: rotate(11deg); }
.picker-box-insignia::after { position: absolute; inset: 25%; background: var(--pack-accent); clip-path: polygon(50% 0, 58% 36%, 100% 50%, 58% 60%, 50% 100%, 41% 60%, 0 50%, 41% 36%); content: ''; }
.picker-box-edge { position: absolute; bottom: 7%; left: 17%; right: 17%; height: 3%; border-block: 1px solid var(--pack-accent); opacity: .6; }
.picker-art-stick {
  position: absolute;
  right: 4%;
  bottom: 4%;
  width: 13%;
  height: 70%;
  border-radius: 34% 32% 33% 32% / 7% 7% 5% 5%;
  background: linear-gradient(90deg, #04151949, #fff9 43%, #06202040 95%), linear-gradient(180deg, var(--pack-paper) 0 70%, var(--pack-accent) 70% 74%, var(--pack-filter) 74%);
  box-shadow: 3px 6px 10px #08151596;
  transform: rotate(27deg);
}

[data-pattern="tide"], [data-pattern="strata"] { --picker-motif: repeating-linear-gradient(157deg, transparent 0 5px, #ffffff41 6px 7px, transparent 8px 13px); }
[data-pattern="vines"] { --picker-motif: repeating-radial-gradient(ellipse at 13% 77%, transparent 0 4px, #d7ffce42 5px 6px, transparent 7px 11px); }
[data-pattern="dots"], [data-pattern="stars"], [data-pattern="sparks"] { --picker-motif: radial-gradient(circle, #fffbd37a 9%, transparent 14%) 0 0 / 11px 12px, radial-gradient(circle, #ffffff52 10%, transparent 15%) 5px 7px / 11px 12px; }
[data-pattern="grid"], [data-pattern="circuits"] { --picker-motif: repeating-linear-gradient(0deg, #d3ffe153 0 1px, transparent 1px 10px), repeating-linear-gradient(90deg, #d3ffe136 0 1px, transparent 1px 10px); }
[data-pattern="stripes"] { --picker-motif: repeating-linear-gradient(128deg, #fff6 0 2px, transparent 2px 10px, #fff3 10px 12px, transparent 12px 16px); }
[data-pattern="diamonds"] { --picker-motif: repeating-linear-gradient(45deg, #fbe5ff52 0 1px, transparent 1px 10px), repeating-linear-gradient(-45deg, #fbe5ff52 0 1px, transparent 1px 10px); }
[data-pattern="phases"] { --picker-motif: repeating-radial-gradient(ellipse at 65% 45%, #fff5 0 2px, transparent 2px 10px); }

.picker-caption { padding: 20px 22px 0; min-width: 0; }
.picker-tier {
  display: inline-block;
  font-size: .78rem;
  font-weight: 600;
  color: var(--rarity);
  padding: 2px 6px;
  border-radius: 4px;
  line-height: 1.3;
  background: color-mix(in srgb, var(--rarity) 11%, transparent);
}
.picker-caption h2, .picker-option-copy strong, .picker-confirm-summary strong { color: var(--rarity); }
.picker-rate { color: var(--picker-gold); font-size: 1rem; font-variant-numeric: tabular-nums; }
.picker-caption h2 { margin: .55rem 0; font-size: clamp(1.65rem, 3.5vw, 2.35rem); line-height: 1.1; font-weight: 600; }
.picker-confirm { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 22px 22px; }
.picker-confirm-summary { display: none; }
.picker-confirm button {
  display: flex;
  width: 100%;
  justify-content: space-between;
  align-items: center;
  border: 1px solid #f2cf9c;
  border-radius: 9px;
  background: var(--picker-gold);
  color: #242017;
  padding: 11px 15px;
  min-height: 46px;
  font-weight: 750;
}
.picker-confirm button:hover { background: #ffdfad; }
.picker-confirm button:disabled { opacity: 1; justify-content: center; gap: 9px; cursor: default; border-color: #53685f; color: #c8d6cf; background: #263833; }
.picker-confirm button span { margin-inline-start: 13px; font-size: 1.08em; }

.picker-catalog, .picker-options { min-width: 0; }
.picker-links { display: flex; gap: 12px; align-items: center; white-space: nowrap; }
.picker-heading .picker-album { border: 1px solid #645940; border-radius: 9px; background: #28281d; padding: 9px 13px; font-weight: 600; }
.picker-rules {
  margin: 0 0 18px;
  padding: 16px;
  border: 1px solid var(--picker-line);
  border-radius: 12px;
  background: #14231f;
  color: var(--picker-muted);
  font-size: .86rem;
  line-height: 1.6;
}
.picker-rules p { margin: 0; }
.picker-rules strong { margin-right: .65em; color: var(--picker-gold); }
.picker-rules ul { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin: 12px 0; padding: 0; }
.picker-rules li { display: grid; gap: 2px; text-align: center; background: #0e1a17; padding: 8px 0; border-radius: 6px; }
.picker-rules li span { font-size: .77rem; font-variant-numeric: tabular-nums; }
.picker-calendar { min-width: 0; }
.calendar-heading { display: flex; align-items: baseline; justify-content: space-between; }
.calendar-heading span { color: var(--picker-gold); font-size: .84rem; }
.picker-calendar p { color: var(--picker-muted); font-size: .87rem; margin: 9px 0 16px; line-height: 1.5; }
.calendar-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.calendar-grid button {
  display: grid;
  align-content: center;
  gap: 4px;
  min-height: 65px;
  padding: 4px;
  border: 1px solid var(--picker-line);
  border-radius: 9px;
  background: #14221f;
  color: var(--rarity);
}
.calendar-grid strong { font-size: .94rem; }
.calendar-grid .long-name { font-size: .8rem; }
.calendar-grid small { color: #a2b6ad; font-size: .72rem; font-variant-numeric: tabular-nums; }
.calendar-grid .collected { background: #233832; }
.calendar-grid .collected small { color: #a9e3c5; }
.calendar-grid button:hover, .calendar-grid button[aria-pressed="true"] { border-color: var(--rarity); }
.calendar-grid button[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--rarity); background: #2c433b; }
.picker-journey { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 0 0 16px; }
.picker-journey button {
  --track: #a1d5bf;
  background: linear-gradient(120deg,#203a31,#152520);
  border: 1px solid var(--picker-line);
  color: var(--picker-light);
  border-radius: 10px;
  display: grid;
  text-align: left;
  gap: 10px;
  padding: 15px;
  font-size: .9rem;
  font-variant-numeric: tabular-nums;
}
.picker-journey button + button { --track: var(--picker-gold); background: linear-gradient(120deg,#302b20,#1c231e); border-color: #4a4333; }
.picker-journey button:enabled:hover { border-color: var(--track); }
.picker-journey button:disabled { opacity: 1; }
.picker-journey span { display: flex; justify-content: space-between; align-items: baseline; }
.picker-journey b { color: var(--track); }
.picker-journey i, .picker-journey em { display: block; height: 4px; border-radius: 3px; background: #ffffff21; }
.picker-journey em { background: var(--track); }
.picker-journey small { color: var(--picker-muted); font-size: .8rem; white-space: nowrap; }
.picker-tools, .picker-pages { display: flex; align-items: center; gap: 8px; font-size: .82rem; color: var(--picker-muted); }
.picker-tools { margin-bottom: 12px; white-space: nowrap; }
.picker-tools select { min-width: 0; text-overflow: ellipsis; }
.picker-tools select:first-child { width: 104px; }
.picker-tools select:nth-child(2) { width: 115px; }
.picker-tools button:disabled { opacity: .5; }
.picker-tools select option { background: #12201c; color: var(--picker-light); }
.picker-tools > :last-child { margin-left: auto; }
.picker-tools button, .picker-tools select { border: 1px solid var(--picker-line); border-radius: 8px; background: #12201c; color: var(--picker-light); min-height: 36px; font: inherit; padding: 0 10px; }
.picker-tools button[aria-pressed="true"], .picker-tools select:focus { border-color: #99cdb3; color: #b4ebcf; background: #294238; }
.picker-pages button { font-size: 1.3rem; min-width: 36px; padding: 0; line-height: 1; }
.picker-pages span { font-variant-numeric: tabular-nums; }
.picker-lock {
  display: inline-block;
  position: relative;
  width: 11px;
  height: 9px;
  margin-top: 4px;
  color: var(--picker-muted);
  border: 1.4px solid currentColor;
  border-radius: 2px;
  flex-shrink: 0;
}
.picker-lock::before { content: ''; position: absolute; width: 7px; height: 5px; left: 50%; bottom: 100%; transform: translateX(-50%); border: 1.4px solid currentColor; border-bottom: none; border-radius: 5px 5px 0 0; }
.picker-radio:checked + .picker-option-content .picker-lock { color: var(--rarity); }
.picker-series { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 7px; margin: 0 0 16px; }
.picker-series button {
  --rarity: #b4decc;
  min-height: 44px;
  padding: 0;
  border-radius: 9px;
  border: 1px solid var(--picker-line);
  background: #162420;
  color: var(--rarity);
  font-size: .9rem;
  line-height: 1.1;
  font-weight: 680;
  white-space: nowrap;
}
.picker-series button:hover { border-color: var(--rarity); }
.picker-series button:disabled { opacity: .45; cursor: default; }
.picker-series button[aria-pressed="true"] {
  border-color: var(--rarity);
  background: #2a4338;
  background: color-mix(in srgb, var(--rarity) 15%, #14201c);
}

.picker-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; border: 0; padding: 0; margin: 0; }
.picker-option { position: relative; min-width: 0; cursor: pointer; }
.picker-sr-only { clip-path: inset(50%); clip: rect(0, 0, 0, 0); position: absolute; width: 1px; height: 1px; overflow: hidden; white-space: nowrap; }
.picker-option-content {
  min-width: 0;
  min-height: 61px;
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 12px;
  align-items: center;
  column-gap: 9px;
  padding: 7px 8px;
  border: 1px solid var(--picker-line);
  border-radius: 9px;
  background: #172522;
}
.picker-option:hover .picker-option-content { border-color: #729281; background: #20332b; }
.picker-radio:checked + .picker-option-content {
  border-color: var(--rarity);
  background: #253830;
  background: color-mix(in srgb, var(--rarity) 9%, #172522);
}
.picker-radio:focus-visible + .picker-option-content { outline: 2px solid var(--picker-gold); outline-offset: 2px; }
.picker-swatch { display: grid; height: 38px; place-items: center; background: #101e1a; border-radius: 5px; }
.picker-swatch img { height: 36px; width: 24px; object-fit: contain; }
.picker-swatch i {
  width: 14px;
  height: 24px;
  transform: rotate(-10deg);
  border: 1px solid #dfebd96b;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--pack-paper) 0 29%, var(--pack-accent) 30% 36%, transparent 37%), var(--picker-motif, linear-gradient(125deg, #ffffff40, transparent)), linear-gradient(130deg, var(--pack-filter), var(--pack-ink));
  box-shadow: 2px 2px 0 var(--pack-filter);
}
.picker-option-copy { min-width: 0; display: grid; gap: 2px; }
.picker-option-copy strong { overflow-wrap: anywhere; line-height: 1.24; font-size: .85rem; font-weight: 670; }
.picker-option-copy small { color: var(--picker-muted); font-size: .69rem; line-height: 1.15; }
.picker-option-copy .picker-rule { color: #cddbd3; font-variant-numeric: tabular-nums; }
.picker-option-check { position: relative; width: 12px; height: 12px; border: 1px solid #657b6d; border-radius: 50%; }
.picker-radio:checked + .picker-option-content .picker-option-check { border-color: var(--rarity); background: var(--rarity); }
.picker-radio:checked + .picker-option-content .picker-option-check::after { position: absolute; width: 5px; height: 3px; top: 2px; left: 2px; border-left: 1px solid #29251a; border-bottom: 1px solid #29251a; transform: rotate(-45deg); content: ''; }

@media (min-width: 851px) {
  .picker-option-content { min-height: 106px; grid-template-columns: 45px minmax(0, 1fr) 12px; padding: 12px; }
  .picker-swatch { height: 74px; }
  .picker-swatch img { width: 45px; height: 68px; }
  .picker-option-copy { gap: 6px; }
  .picker-option-copy strong { font-size: 1rem; }
  .picker-option-copy small { font-size: .78rem; }
}

@media (min-width: 1000px) {
  .picker-option-content { min-height: 120px; padding-inline: 9px; column-gap: 7px; }
}

@media (max-width: 999px) {
  .show-all .picker-option-content { display: flex; flex-direction: column; gap: 3px; padding: 5px 0; height: 100%; justify-content: center; }
  .show-all .picker-swatch { display: block; height: 52px; background: transparent; }
  .show-all .picker-swatch img { height: 100%; width: auto; }
  .show-all .picker-option-check, .show-all .picker-lock { position: absolute; right: 7px; top: 7px; }
  .show-all .picker-option-copy { text-align: center; }
}

@media (min-width: 641px) and (max-width: 850px) {
  .stick-picker { width: 100%; }
  .picker-layout { grid-template-columns: 245px minmax(0, 1fr); gap: 16px; }
  .picker-confirm { padding-inline: 10px; gap: 6px; }
  .picker-confirm button { padding-inline: 6px; font-size: .85rem; }
}

@media (max-width: 850px) {
  .picker-rules { font-size: .78rem; padding: 11px; margin-bottom: 12px; }
  .picker-rules ul { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; margin: 8px 0; }
  .picker-rules li { padding: 5px 0; gap: 0; }
  .picker-rules li span { font-size: .69rem; }
  .picker-option-copy .picker-spec { display: none; }
  .calendar-grid { gap: 6px; }
  .calendar-grid button { font-size: .86rem; min-height: clamp(39px, 6.7vh, 61px); padding: 2px; gap: 1px; }
  .calendar-grid small { font-size: .66rem; }
  .calendar-heading { font-size: .91rem; }
  .calendar-heading span { font-size: .76rem; }
  .picker-calendar p { font-size: .72rem; margin: 6px 0 8px; }
  .picker-heading .picker-album { padding: 8px 10px; }
  .picker-options { gap: 7px; }
  .picker-option-content { min-height: 56px; }
  .picker-series { gap: 5px; }
  .picker-series button { font-size: .8rem; }
  .picker-journey { gap: 7px; margin-bottom: 10px; }
  .picker-journey button { font-size: .79rem; padding: 9px; gap: 6px; }
  .picker-journey small { font-size: .71rem; }
  .picker-tools, .picker-pages { font-size: .74rem; gap: 6px; }
  .picker-tools { margin-bottom: 9px; }
  .picker-tools button, .picker-tools select { min-height: 34px; padding-inline: 6px; }
  .picker-pages button { min-width: 34px; font-size: 1.2rem; }
}

@media (max-width: 640px) {
  .picker-links { gap: 10px; }
  .picker-heading button { padding-inline: 0; }
  .picker-heading h1 { white-space: nowrap; }
  .stick-picker { width: min(100%, 475px); padding: 18px 0 0; }
  .picker-heading { margin-bottom: 14px; }
  .picker-heading h1 { font-size: clamp(1.95rem, 9vw, 2.9rem); }
  .picker-layout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .picker-preview { position: static; isolation: auto; display: grid; grid-template-columns: minmax(108px, .8fr) minmax(0, 1fr); border-radius: 12px; }
  .picker-art { min-height: clamp(150px, min(47vw, 20vh), 210px); aspect-ratio: auto; border: 0; border-right: 1px solid #647e6945; border-radius: 11px 0 0 11px; }
  .picker-art-orbit { width: 73%; }
  .picker-render { width: 59%; }
  .picker-caption { padding: 12px; align-self: center; text-align: center; }
  .picker-caption h2 { font-size: clamp(1.6rem, 7vw, 2.2rem); }
  .picker-tier { font-size: .74rem; }
  .picker-rate { font-size: .9rem; }
  .picker-confirm {
    position: fixed;
    z-index: 12;
    left: 0;
    right: 0;
    bottom: 0;
    min-width: 0;
    padding: 10px max(14px, calc((100vw - 475px) / 2)) calc(10px + env(safe-area-inset-bottom, 0px));
    background: #172522;
    border-top: 1px solid #566b5d;
    box-shadow: 0 -10px 24px #07120c58;
  }
  .picker-confirm-summary { display: grid; min-width: 0; gap: 3px; }
  .picker-confirm-summary small { color: var(--picker-muted); font-size: .66rem; }
  .picker-confirm-summary strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .92rem; }
  .picker-confirm button { width: clamp(124px, 42vw, 176px); gap: 0; flex-shrink: 0; font-size: .9rem; min-height: 44px; }
  .picker-confirm button:disabled { width: clamp(148px, 47vw, 196px); padding-inline: 6px; font-size: .8rem; }
  .picker-series { margin-bottom: 10px; }
  .show-all .picker-swatch { height: clamp(30px, calc(20vh - 131px - env(safe-area-inset-bottom, 0px) / 3), 52px); }
  .show-all .picker-option-copy strong { font-size: .87rem; }
  .show-all .picker-option-copy small { font-size: .66rem; }
}

@media (max-width: 640px) and (max-height: 830px) {
  .calendar-grid { gap: 4px; }
  .calendar-grid button { min-height: clamp(36px, calc(9vh - 22px), 52px); }
  .stick-picker { padding-block: 14px 0; }
  .picker-heading { margin-bottom: 12px; }
  .picker-heading h1 { font-size: 1.6rem; }
  .picker-layout { gap: 10px; }
  .picker-art { min-height: clamp(125px, 19vh, 155px); }
  .picker-series { margin-bottom: 7px; }
  .picker-journey, .picker-tools { margin-bottom: 7px; }
  .picker-journey button { padding: 7px 9px; gap: 5px; }
  .picker-options { gap: 6px; }
  .picker-option-content { padding-block: 4px; min-height: 51px; }
  .show-all .picker-option-content { padding: 4px 0; }
  .show-all .picker-option-copy strong { font-size: .8rem; }
  .show-all .picker-swatch { height: clamp(28px, calc(17vh - 98px - env(safe-area-inset-bottom, 0px) / 3), 42px); }
}

@media (max-width: 360px) {
  .picker-heading h1 { font-size: 1.5rem; }
  .picker-links { gap: 7px; }
  .picker-heading .picker-album { padding-inline: 6px; }
  .picker-rules li span { font-size: .63rem; }
  .picker-series { gap: 4px; }
  .picker-series button { font-size: .75rem; }
  .picker-option-content { padding-inline: 6px; column-gap: 5px; }
  .picker-option-copy small { font-size: .62rem; }
}

@media (max-width: 640px) and (max-height: 755px) {
  .stick-picker { padding-top: 9px; }
  .picker-heading { margin-bottom: 8px; }
  .picker-art { min-height: clamp(107px, 17vh, 130px); }
  .picker-caption { padding: 8px; }
  .picker-options { gap: 5px; }
  .picker-option-content { min-height: 46px; padding-block: 3px; }
}

@media (max-width: 640px) and (max-height: 705px) {
  .calendar-grid { gap: 3px; }
  .calendar-grid button { min-height: 34px; font-size: .75rem; line-height: 1.08; }
  .calendar-grid small { font-size: .58rem; }
  .calendar-heading { font-size: .8rem; }
  .picker-calendar p { font-size: .67rem; margin: 3px 0 5px; line-height: 1.2; }
  .show-all .picker-option-content { min-height: 50px; gap: 1px; padding: 3px 0; }
  .show-all .picker-swatch { height: 26px; }
  .show-all .picker-option-copy { gap: 1px; }
  .show-all .picker-option-copy strong { font-size: .78rem; }
  .show-all .picker-option-copy .picker-rule { font-size: .62rem; }
  .picker-journey button { padding-block: 5px; gap: 4px; font-size: .72rem; }
  .picker-series button { min-height: 35px; }
  .picker-layout { gap: 7px; }
  .picker-tools, .picker-pages { gap: 4px; font-size: .69rem; }
  .picker-pages button { min-width: 30px; font-size: 1.15rem; }
  .picker-art { min-height: clamp(96px, 18vh, 120px); }
}

@media (max-width: 640px) and (max-height: 650px) {
  .stick-picker { padding-top: 4px; }
  .picker-heading { margin-bottom: 5px; }
  .picker-art { min-height: clamp(66px, calc(32vh - 96px), 112px); }
  .picker-caption h2 { margin: 4px 0; }
  .picker-journey i { display: none; }
  .show-all .picker-option-content { flex-direction: row; min-height: 44px; padding: 3px; }
  .show-all .picker-swatch { height: 32px; }
  .show-all .picker-option-check { display: none; }
  .show-all .picker-lock { top: 0; right: 3px; transform: scale(.7); }
  .show-all .picker-option-copy .picker-rule { white-space: normal; }
  .picker-confirm { padding-block: 6px calc(6px + env(safe-area-inset-bottom, 0px)); }
}

@media (max-width: 640px) and (max-height: 570px) {
  .picker-caption { display: grid; grid-template-columns: auto auto; align-items: center; justify-content: center; gap: 5px 8px; padding: 5px; }
  .picker-caption h2 { grid-column: 1 / -1; grid-row: 1; margin: 0; }
}

@media (max-width: 1050px) {
  .picker-tools > button span { display: none; }
  .picker-tools select { flex: 0 1 auto; }
  .picker-tools > button { flex: none; }
  .picker-pages { flex: none; }
}
@media (max-width: 640px) {
  .picker-tools { gap: 4px; }
  .picker-tools select:first-child { width: 84px; }
  .picker-tools select:nth-child(2) { width: 96px; }
  .picker-tools select, .picker-tools > button { padding-inline: 4px; }
  .picker-pages { gap: 3px; }
  .picker-pages button { min-width: 30px; }
  .picker-pages span { font-size: .67rem; }
  .calendar-grid strong { font-size: clamp(.72rem, 3.3vw, .9rem); line-height: 1.1; }
  .calendar-grid .long-name { font-size: clamp(.59rem, 2.7vw, .8rem); letter-spacing: -.04em; }
  .picker-caption h2 { font-size: clamp(1.28rem, 6vw, 2rem); }
  .picker-option-copy .picker-rule { white-space: nowrap; }
}
@media (max-width: 360px) {
  .picker-tools { gap: 3px; }
  .picker-tools > button, .picker-tools select { font-size: .66rem; padding-inline: 2px; }
  .picker-pages { gap: 1px; }
  .picker-pages button { min-width: 26px; }
  .picker-option-copy .picker-rule { letter-spacing: -.04em; }
}
.picker-confirm .picker-dice {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: auto;
  gap: 6px;
  padding: 0 14px;
  background: #20372f;
  color: #edcf99;
  border: 1px solid #536c61;
  font-size: .86rem;
}
.picker-confirm .picker-dice:hover { background: #2c4a3e; }
.picker-dice svg { transform: rotate(-12deg); }
.picker-tools select:disabled { opacity: 1; appearance: none; text-align: center; color: var(--picker-muted); }
.picker-heading .picker-links { flex-shrink: 0; }
@media (prefers-reduced-motion: no-preference) {
  .pack-images { animation: preview-in .26s ease-out; }
  @keyframes preview-in {
    from { opacity: .35; transform: translate(-50%, -46%) rotate(-3deg); }
  }
}
@media (max-width: 640px) {
  .picker-confirm { gap: 8px; }
  .picker-confirm-summary { flex: 1 1 auto; }
  .picker-confirm .picker-dice { padding-inline: 10px; font-size: .79rem; }
  .picker-tools select:first-child { width: 75px; }
  .picker-tools select:nth-child(2) { width: 90px; }
  .picker-rules li span { font-size: clamp(.58rem, 2.7vw, .7rem); }
  .picker-spec { max-width: 100%; }
}
@media (max-width: 360px) {
  .picker-confirm { gap: 6px; padding-inline: 10px; }
  .picker-confirm .picker-dice { padding-inline: 6px; gap: 3px; }
  .picker-confirm-summary strong { font-size: .8rem; }
  .picker-heading h1 { font-size: 1.38rem; }
  .picker-heading .picker-links { gap: 5px; }
  .picker-rules { padding-inline: 6px; }
}
@media (forced-colors: active) {
  .picker-radio:checked + .picker-option-content, .picker-series button[aria-pressed="true"] { border-color: Highlight; }
}
</style>
