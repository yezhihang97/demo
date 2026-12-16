import { DEFAULT_CONFIG, sanitizeConfig } from './catalog.mjs';

const textures = {
  tide: { frequency: 420, rate: .24, depth: .019, level: .037 },
  rain: { frequency: 2750, rate: .75, depth: .007, level: .021 },
  mesa: { frequency: 340, rate: .14, depth: .013, level: .023 },
  aurora: { frequency: 530, rate: .11, depth: .010, level: .019 },
  orbit: { frequency: 195, rate: .08, depth: .005, level: .019 },
  garden: { frequency: 1200, rate: .57, depth: .010, level: .022 },
};

const Audio = () => globalThis.AudioContext || globalThis.webkitAudioContext;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function noiseBuffer(context, seconds) {
  const samples = Math.ceil(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, samples, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < samples; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

const breathUrl = new URL('./sounds/breaths.wav', import.meta.url).href;

// Two mixes stored in four equal slices: draw, release, draw, release.
function airflow(context, output, noise, recording, inward, take, duration, power, ended) {
  const start = context.currentTime;
  const end = start + duration;
  const gain = context.createGain();
  const envelope = gain.gain;
  const peak = inward ? 1.16 : .92 + .23 * power;
  const pause = inward ? 0 : Math.min(.035, duration * .09);
  const attack = Math.min(duration * .26, inward ? .044 : .085);
  const tail = inward ? .95 : .59;
  envelope.value = 0;
  envelope.setValueAtTime(0, start + pause);
  envelope.linearRampToValueAtTime(peak, start + attack);
  envelope.linearRampToValueAtTime(peak, start + duration * tail);
  envelope.linearRampToValueAtTime(0, end);
  gain.connect(output);

  const source = context.createBufferSource();
  let offset;
  if (recording && duration <= 2) {
    const slice = recording.duration / 4;
    // On short releases start nearer the first gust, without speeding up the voice.
    const skip = inward ? 0 : clamp((1.05 - duration) * .28, 0, .23);
    offset = (take * 2 + (inward ? 0 : 1)) * slice + skip;
    source.buffer = recording;
    source.playbackRate.value = .985 + Math.random() * .03;
    source.connect(gain);
  } else {
    // A filtered air stream keeps the gesture audible during loading or offline.
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.25;
    band.frequency.setValueAtTime(inward ? 950 : 730, start);
    band.frequency.exponentialRampToValueAtTime(inward ? 1540 : 395, end);
    const level = context.createGain();
    level.gain.value = inward ? .38 : .6;
    source.buffer = noise;
    source.loop = true;
    offset = Math.random() * noise.duration;
    source.connect(band).connect(level).connect(gain);
  }
  source.onended = ended;
  source.start(start, offset);
  source.stop(end);
  return () => {
    const now = context.currentTime;
    if (now >= end) return;
    const stop = context.state === 'running' ? Math.min(end, now + .025) : now;
    const value = envelope.value;
    envelope.cancelScheduledValues(now);
    envelope.setValueAtTime(value, now);
    envelope.linearRampToValueAtTime(0, stop);
    source.stop(stop);
  };
}

export function createAudio() {
  let config = DEFAULT_CONFIG;
  let context, ambientGain, effectsGain, ambientFilter, oscillator, modulation, noise;
  let destroyed = false;
  let recording;
  const takes = new Map();
  const samples = fetch(breathUrl, { priority: 'low' }).then(response => response.ok ? response.arrayBuffer() : null).catch(() => null);
  const breaths = new Map();

  function configure() {
    if (!context || !ambientGain) return;
    const now = context.currentTime;
    const texture = textures[config.scene];
    ambientGain.gain.setTargetAtTime(texture.level * config.ambient, now, .16);
    modulation.gain.setTargetAtTime(texture.depth * config.ambient, now, .18);
    oscillator.frequency.setTargetAtTime(texture.rate, now, .2);
    ambientFilter.frequency.setTargetAtTime(texture.frequency, now, .2);
    effectsGain.gain.setTargetAtTime(config.effects, now, .03);
  }

  const setConfig = (next) => {
    config = sanitizeConfig(next);
    configure();
  };

  async function resume() {
    const Constructor = Audio();
    if (!Constructor || destroyed) return false;
    try {
      if (!context) {
        context = new Constructor();
        noise = noiseBuffer(context, 2.4);
        samples.then(bytes => {
          if (bytes && !destroyed) return context.decodeAudioData(bytes);
        }).then(decoded => { if (!destroyed) recording = decoded; }).catch(() => {});
        ambientGain = context.createGain();
        ambientGain.gain.value = 0;
        effectsGain = context.createGain();
        effectsGain.gain.value = config.effects;
        ambientFilter = context.createBiquadFilter();
        ambientFilter.type = 'lowpass';
        const ambience = context.createBufferSource();
        ambience.buffer = noise;
        ambience.loop = true;
        ambience.connect(ambientFilter).connect(ambientGain).connect(context.destination);
        effectsGain.connect(context.destination);
        oscillator = context.createOscillator();
        modulation = context.createGain();
        modulation.gain.value = 0;
        oscillator.connect(modulation).connect(ambientGain.gain);
        ambience.start();
        oscillator.start();
        configure();
        globalThis.document?.addEventListener('visibilitychange', visibility);
      }
      if (context.state === 'suspended' || context.state === 'interrupted') await context.resume();
      return context.state === 'running';
    } catch {
      return false;
    }
  }

  function visibility() {
    if (!context || !globalThis.document.hidden) return;
    for (const channel of breaths.keys()) stopBreath(channel);
    context.suspend().catch(() => {});
  }

  function tone(frequency, endFrequency, duration, level, wave = 'sine', delay = 0) {
    const start = context.currentTime + delay;
    const source = context.createOscillator();
    const gain = context.createGain();
    source.type = wave;
    source.frequency.setValueAtTime(frequency, start);
    source.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(.025, duration * .35));
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(gain).connect(effectsGain);
    source.start(start);
    source.stop(start + duration + .01);
  }

  function rustle(frequency, duration, level, delay = 0) {
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(frequency * .55, start + duration);
    filter.Q.value = .55;
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(.030, duration * .45));
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.buffer = noise;
    const offset = Math.random() * 1.2;
    source.loop = offset + duration > noise.duration;
    source.connect(filter).connect(gain).connect(effectsGain);
    source.start(start, offset, duration);
    return source;
  }

  function stopBreath(channel = 'local') {
    const voice = breaths.get(channel);
    breaths.delete(channel);
    voice?.stop?.();
  }

  function startBreath(inward, data, channel) {
    stopBreath(channel);
    const duration = inward ? data.duration : data.exhaleDuration;
    const seconds = Number.isFinite(duration) && duration > 0 ? Math.min(4, duration) : .44;
    const power = Number.isFinite(data.power) ? clamp(data.power, 0, 1) : .6;
    const voice = {};
    breaths.set(channel, voice);
    const started = performance.now();
    const done = () => { if (breaths.get(channel) === voice) breaths.delete(channel); };
    function begin() {
      if (breaths.get(channel) !== voice) return;
      const remaining = seconds - (performance.now() - started) / 1000;
      if (remaining < .02 || context.state !== 'running') return done();
      if (inward) takes.set(channel, 1 - (takes.get(channel) ?? 1));
      voice.stop = airflow(context, effectsGain, noise, recording, inward, takes.get(channel) ?? 0, remaining, power, done);
    }
    // A touch can resume Web Audio after the first pointer event on mobile.
    if (context.state === 'running') begin();
    else resume().then(begin);
  }

  function play(type, data = {}, channel = 'local') {
    if (!context || config.effects === 0 || destroyed || globalThis.document?.hidden) return;
    if (type === 'inhale' || type === 'puff') return startBreath(type === 'inhale', data, channel);
    if (context.state !== 'running') return;
    switch (type) {
      case 'ignite':
        rustle(config.lighter === 'arc' ? 3300 : 1550, .15, .23);
        tone(config.lighter === 'arc' ? 490 : 202, 83, .11, .12, 'triangle');
        break;
      case 'ring':
        tone(280, 460, .23, .09, 'sine');
        tone(554, 655, .16, .045, 'sine', .045);
        break;
      case 'extinguish': rustle(560, .24, .09); break;
      case 'complete':
        tone(330, 340, .11, .065);
        tone(440, 455, .22, .063, 'sine', .105);
        break;
    }
  }

  function destroy() {
    destroyed = true;
    recording = null;
    for (const channel of breaths.keys()) stopBreath(channel);
    globalThis.document?.removeEventListener('visibilitychange', visibility);
    if (context?.state !== 'closed') context?.close().catch(() => {});
  }

  return { resume, setConfig, play, stopBreath, destroy };
}

export function createBreathMonitor({ onBreath, onLevel, onError } = {}) {
  let stream, context, frame, active = false, generation = 0, sensitivity = 1;
  let startedAt = 0;

  function stop() {
    generation += 1;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    globalThis.document?.removeEventListener('visibilitychange', visibility);
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    if (context?.state !== 'closed') context?.close().catch(() => {});
    context = undefined;
    if (active) onBreath?.(false);
    active = false;
    onLevel?.(0);
  }

  function visibility() {
    if (globalThis.document.hidden) stop();
  }

  function setSensitivity(value) {
    sensitivity = clamp(typeof value === 'number' && Number.isFinite(value) ? value : 1, .6, 2);
  }

  async function start({ sensitivity: inputSensitivity = 1 } = {}) {
    stop();
    setSensitivity(inputSensitivity);
    const version = generation;
    const Constructor = Audio();
    try {
      if (!Constructor || !globalThis.navigator?.mediaDevices?.getUserMedia) {
        throw new Error('此浏览器无法访问麦克风，请使用触控。');
      }
      context = new Constructor();
      const resumeResult = context.resume().then(() => null, (error) => error);
      const incoming = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
      if (version !== generation) {
        incoming.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = incoming;
      for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => {
        if (version !== generation) return;
        stop();
        onError?.(new Error('麦克风已断开，可以继续触屏。'));
      });
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const waveform = new Float32Array(analyser.fftSize);
      const audioError = await resumeResult;
      if (version !== generation) return;
      if (audioError) throw audioError;
      startedAt = performance.now();
      let floor = .005, smooth = .005, aboveSince = 0, belowSince = 0;
      globalThis.document?.addEventListener('visibilitychange', visibility);

      function sample(now) {
        analyser.getFloatTimeDomainData(waveform);
        let squared = 0;
        for (const value of waveform) squared += value * value;
        smooth = smooth * .73 + Math.sqrt(squared / waveform.length) * .27;
        const calibrated = now - startedAt > 630;
        const threshold = Math.max(.015 / sensitivity, floor * (1.75 + .22 / sensitivity));
        const strongEnough = smooth > threshold;
        if (!calibrated || (!active && !strongEnough)) floor = floor * .96 + smooth * .04;
        onLevel?.(clamp((smooth - floor) * 11 * sensitivity, 0, 1));

        if (calibrated && strongEnough) {
          aboveSince ||= now;
          belowSince = 0;
          if (!active && now - aboveSince > 100) {
            active = true;
            onBreath?.(true);
          }
        } else {
          belowSince ||= now;
          aboveSince = 0;
          if (active && now - belowSince > 170) {
            active = false;
            onBreath?.(false);
          }
        }
        if (version === generation) frame = requestAnimationFrame(sample);
      }
      frame = requestAnimationFrame(sample);
    } catch (error) {
      if (version === generation) {
        stop();
        onError?.(error);
        throw error;
      }
    }
  }

  return { start, stop, setSensitivity };
}
