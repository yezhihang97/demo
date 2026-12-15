<script setup>
import { computed, ref, useId, watch } from 'vue';

const props = defineProps({
  sticks: { type: Array, required: true },
  initialId: { type: String, default: '' },
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['select']);
const unitId = useId();
const chosenId = ref('');
const activeSeries = ref('');
const series = computed(() => [...new Set(props.sticks.map(stick => stick.series).filter(Boolean))]);
const visibleSticks = computed(() => activeSeries.value ? props.sticks.filter(stick => stick.series === activeSeries.value) : props.sticks);
const selected = computed(() => props.sticks.find(stick => stick.id === chosenId.value)
  ?? props.sticks.find(stick => stick.id === props.initialId) ?? props.sticks[0]);
const packOpen = ref(false);
const missingArt = ref(new Set());
const previewArt = computed(() => !missingArt.value.has(selected.value?.id) && selected.value?.art);
watch(() => selected.value?.id, () => { packOpen.value = false; });

function palette(stick) {
  return {
    '--pack-paper': stick.paper,
    '--pack-accent': stick.accent,
    '--pack-filter': stick.filter,
    '--pack-ink': stick.ink,
  };
}

function confirmSelection() {
  if (selected.value && !props.busy) emit('select', selected.value);
}
</script>

<template>
  <section class="stick-picker" :aria-labelledby="`${unitId}-title`">
    <header class="picker-heading">
      <h1 :id="`${unitId}-title`">选一款烟支</h1>
      <p>{{ sticks.length }} 款外观，均可直接使用。</p>
    </header>

    <div class="picker-layout">
      <aside v-if="selected" class="picker-preview" aria-label="所选款式">
        <div v-if="previewArt" class="picker-art pack-preview">
          <span class="picker-art-orbit" aria-hidden="true"></span>
          <button type="button" :class="{ opened: packOpen }" @click="packOpen = !packOpen">
            <span class="pack-images" aria-hidden="true" @error.capture="missingArt.add(selected.id)">
              <img class="pack-closed" :src="previewArt.closed" alt="" draggable="false" />
              <img class="pack-open" :src="previewArt.open" alt="" draggable="false" />
              <img class="pack-stick" :src="previewArt.stick" alt="" draggable="false" />
            </span>
            <span class="pack-toggle">{{ packOpen ? '合上烟盒' : '开盒预览' }}</span>
          </button>
        </div>
        <div v-else class="picker-art" aria-hidden="true" :style="palette(selected)" :data-pattern="selected.pattern">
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
          <span class="picker-caption-series">{{ selected.series }}</span>
          <h2>{{ selected.name }}</h2>
          <p>{{ selected.description }}</p>
        </div>
        <div class="picker-confirm">
          <span class="picker-confirm-summary"><small>已选款式</small><strong>{{ selected.name }}</strong></span>
          <button type="button" :disabled="busy" @click="confirmSelection">{{ busy ? '正在进入' : '使用这款' }}<span aria-hidden="true">→</span></button>
        </div>
      </aside>

      <div class="picker-catalog">
        <nav v-if="series.length > 1" class="picker-series" aria-label="按系列筛选烟支">
          <button type="button" :aria-pressed="activeSeries === ''" @click="activeSeries = ''">全部</button>
          <button v-for="name in series" :key="name" type="button" :aria-pressed="activeSeries === name" @click="activeSeries = name">{{ name }}</button>
        </nav>
        <fieldset class="picker-options">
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
                <img v-if="stick.art && !missingArt.has(stick.id)" :src="stick.art.closed" alt="" draggable="false" @error="missingArt.add(stick.id)" />
                <i v-else></i>
              </span>
              <span class="picker-option-copy"><strong>{{ stick.name }}</strong><small>{{ stick.series }}</small></span>
              <span class="picker-option-check" aria-hidden="true"></span>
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

.picker-heading { margin: 0 0 clamp(24px, 4vw, 40px); }
.picker-heading h1, .picker-caption h2 { font-family: Georgia, "Noto Serif SC", "Songti SC", SimSun, serif; }
.picker-heading h1 { margin: 0; font-size: clamp(2.35rem, 5.5vw, 4.6rem); font-weight: 600; line-height: 1.03; letter-spacing: -.035em; }
.picker-heading p { margin: .85rem 0 0; color: var(--picker-muted); font-size: clamp(.88rem, 1.5vw, 1.02rem); line-height: 1.7; }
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

.pack-preview { background: radial-gradient(ellipse at 47% 43%, #456487, #20394c 47%, #112223 86%); }
.pack-preview button { position: absolute; inset: 0; width: 100%; padding: 0; border: 0; background: transparent; }
.pack-preview button:focus-visible { outline-offset: -4px; }
.pack-images {
  position: absolute;
  top: 5%;
  bottom: 38px;
  left: 50%;
  aspect-ratio: .8;
  transform: translateX(-50%);
  pointer-events: none;
  filter: drop-shadow(3px 7px 7px #01081466);
}
.pack-images img { position: absolute; left: 39%; width: auto; transform: translateX(-50%); }
/* Align the visible bases and widths despite the different transparent margins. */
.pack-closed { height: 100%; bottom: -6.2%; }
.pack-open { height: 109%; bottom: -5.3%; opacity: 0; }
.pack-images .pack-stick { height: 89%; bottom: -3.9%; left: 90%; }
.opened .pack-closed { opacity: 0; }
.opened .pack-open { opacity: 1; }
.pack-toggle {
  position: absolute;
  bottom: 7px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  padding: 4px 12px;
  font-size: .75rem;
  line-height: 1.25;
  color: #ecf6ff;
  background: #0a1d2abf;
  border: 1px solid #abcee355;
  border-radius: 20px;
}
.pack-preview button:hover .pack-toggle { border-color: #abcee3; }
@media (prefers-reduced-motion: no-preference) {
  .pack-images img { transition: opacity .16s ease-out; }
}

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
.picker-caption-series { color: var(--picker-gold); font-size: .77rem; font-weight: 700; letter-spacing: .16em; }
.picker-caption h2 { margin: .34rem 0 .54rem; font-size: clamp(1.65rem, 3.5vw, 2.35rem); line-height: 1.1; font-weight: 600; }
.picker-caption p { color: var(--picker-muted); margin: 0; overflow-wrap: anywhere; font-size: .9rem; line-height: 1.6; }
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
.picker-confirm button:disabled { cursor: wait; opacity: .7; }
.picker-confirm button span { margin-inline-start: 13px; font-size: 1.08em; }

.picker-catalog, .picker-options { min-width: 0; }
.picker-series { display: flex; gap: 7px; flex-wrap: wrap; margin: 0 0 14px; }
.picker-series button { min-height: 44px; padding: 0 13px; border-radius: 8px; border: 1px solid var(--picker-line); background: #162420; color: var(--picker-muted); font-size: .85rem; }
.picker-series button:hover { color: var(--picker-light); border-color: #688373; }
.picker-series button[aria-pressed="true"] { color: #e0efdf; background: #2a4338; border-color: #749583; }

.picker-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; border: 0; padding: 0; margin: 0; }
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
.picker-radio:checked + .picker-option-content { border-color: #bcac80; background: #253830; }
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
.picker-option-check { position: relative; width: 12px; height: 12px; border: 1px solid #657b6d; border-radius: 50%; }
.picker-radio:checked + .picker-option-content .picker-option-check { border-color: var(--picker-gold); background: var(--picker-gold); }
.picker-radio:checked + .picker-option-content .picker-option-check::after { position: absolute; width: 5px; height: 3px; top: 2px; left: 2px; border-left: 1px solid #29251a; border-bottom: 1px solid #29251a; transform: rotate(-45deg); content: ''; }

@media (max-width: 850px) {
  .picker-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .stick-picker { width: min(100%, 475px); padding: 28px 0 calc(112px + env(safe-area-inset-bottom, 0px)); }
  .picker-heading { margin-bottom: 20px; }
  .picker-heading h1 { font-size: clamp(1.95rem, 9vw, 2.9rem); }
  .picker-heading p { margin-top: .62rem; }
  .picker-layout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .picker-preview { position: static; isolation: auto; display: grid; grid-template-columns: minmax(108px, .8fr) minmax(0, 1fr); border-radius: 12px; }
  .picker-art { min-height: clamp(156px, 52vw, 218px); aspect-ratio: auto; border: 0; border-right: 1px solid #647e6945; border-radius: 11px 0 0 11px; }
  .picker-art-orbit { width: 73%; }
  .picker-render { width: 59%; }
  .picker-caption { padding: 13px 12px 14px; align-self: center; }
  .picker-caption h2 { margin: .3rem 0 .4rem; font-size: clamp(1.28rem, 5vw, 1.7rem); }
  .picker-caption p { font-size: .77rem; line-height: 1.5; }
  .picker-caption-series { font-size: .69rem; }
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
  .picker-series { margin-bottom: 10px; }
  .picker-series button { padding-inline: 12px; }
}

@media (max-width: 360px) {
  .picker-series { gap: 5px; }
  .picker-series button { padding-inline: 10px; }
}

@media (forced-colors: active) {
  .picker-radio:checked + .picker-option-content, .picker-series button[aria-pressed="true"] { border-color: Highlight; }
}
</style>
