/**
 * Процедурна атмосфера през Web Audio — синтезирана, без аудио файлове. Собственик: таск „ambience-engine".
 * ДОГОВОР:
 *
 *   LAYERS: [{ id, label }] — rain „Дъжд", wind „Вятър", fire „Огън", drone „Напрежение"
 *   createAmbience({ createContext })   // createContext() → AudioContext (или фалшив в тестовете)
 *     → {
 *         start():             Promise<void> — създава контекста при ПЪРВО извикване (iOS иска жест),
 *                                              resume() ако е suspended, пуска всички слоеве на текущите нива
 *         stop():              void          — гаси слоевете (gain → 0), контекстът остава
 *         setLevel(id, level): void          — 0..1, важи и докато не е стартирано (пази се)
 *         getLevel(id):        number
 *         isRunning():         boolean
 *       }
 *
 * Нищо тук не пипа DOM-а и не пипа storage — нивата ги помни app.js (STORAGE_PREFIX + 'ambience').
 */
export const LAYERS = [
  { id: 'rain',  label: 'Дъжд' },
  { id: 'wind',  label: 'Вятър' },
  { id: 'fire',  label: 'Огън' },
  { id: 'drone', label: 'Напрежение' },
];

export function createAmbience(options = {}) {
  const {
    createContext,
    setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimer = (id) => globalThis.clearTimeout(id),
  } = options;

  const levels = Object.fromEntries(LAYERS.map((l) => [l.id, 0]));
  const masters = {};
  const timers = new Set();
  let ctx = null;
  let built = false;
  let running = false;
  let starting = null;

  function assertLayer(id) {
    if (!Object.prototype.hasOwnProperty.call(levels, id)) {
      throw new Error(`непознат слой: ${id}`);
    }
  }

  // drone е гръмък — половин сила.
  const gainFor = (id) => (id === 'drone' ? levels[id] * 0.5 : levels[id]);

  function ramp(id, value) {
    const m = masters[id];
    if (m) m.gain.setTargetAtTime(value, ctx.currentTime, 0.3);
  }

  function noiseBuffer(brown) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 2));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let x = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        x = (x + 0.02 * white) / 1.02;
        data[i] = x * 3.5;
      } else {
        data[i] = white;
      }
    }
    return buf;
  }

  function loopSource(buffer) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  function filter(type, frequency, q) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    if (q !== undefined) f.Q.value = q;
    return f;
  }

  function lfo(rate, depth, param) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = rate;
    const amount = ctx.createGain();
    amount.gain.value = depth;
    osc.connect(amount);
    amount.connect(param);
    osc.start();
    return osc;
  }

  function chain(...nodes) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  }

  // Кратък шумов импулс с обвивка (капка дъжд / пукане на огън).
  function burst(master, white, type, frequency, peak, duration) {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = white;
    const f = filter(type, frequency, type === 'bandpass' ? 1.5 : undefined);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + duration * 0.2);
    env.gain.linearRampToValueAtTime(0, t + duration);
    chain(src, f, env, master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + duration + 0.02);
  }

  function every(minMs, maxMs, id, fire) {
    const tick = () => {
      if (!running) return;
      const handle = setTimer(() => {
        timers.delete(handle);
        if (!running) return;
        if (levels[id] > 0) fire();
        tick();
      }, minMs + Math.random() * (maxMs - minMs));
      timers.add(handle);
    };
    tick();
  }

  function build() {
    const white = noiseBuffer(false);
    const brown = noiseBuffer(true);
    for (const { id } of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(ctx.destination);
      masters[id] = g;
    }

    // rain: бял шум → bandpass 2500 → highpass 800
    chain(loopSource(white), filter('bandpass', 2500, 0.5), filter('highpass', 800), masters.rain);

    // wind: brown шум → lowpass 500, модулиран от LFO 0.08 Hz (±300)
    const windLp = filter('lowpass', 500, 1);
    chain(loopSource(brown), windLp, masters.wind);
    lfo(0.08, 300, windLp.frequency);

    // fire: brown шум → lowpass 400
    chain(loopSource(brown), filter('lowpass', 400), masters.fire);

    // drone: sawtooth 55 + triangle 82.41 → lowpass 240 с LFO 0.05 Hz (±120)
    const droneLp = filter('lowpass', 240, 2);
    for (const [type, freq, detune] of [['sawtooth', 55, -6], ['triangle', 82.41, 6]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(droneLp);
      osc.start();
    }
    droneLp.connect(masters.drone);
    lfo(0.05, 120, droneLp.frequency);

    built = true;
    return white;
  }

  let whiteBuffer = null;

  function startSchedulers() {
    every(120, 400, 'rain', () =>
      burst(masters.rain, whiteBuffer, 'bandpass', 4000 + Math.random() * 4000, 0.4, 0.03));
    every(60, 300, 'fire', () =>
      burst(masters.fire, whiteBuffer, 'highpass', 3000, 0.2 + Math.random() * 0.4, 0.015));
  }

  function clearSchedulers() {
    for (const handle of timers) clearTimer(handle);
    timers.clear();
  }

  async function doStart() {
    if (!ctx) ctx = createContext();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') await ctx.resume();
    if (!built) whiteBuffer = build();
    if (running) return;
    running = true;
    for (const { id } of LAYERS) ramp(id, gainFor(id));
    startSchedulers();
  }

  return {
    start() {
      if (!starting) {
        starting = doStart().finally(() => { starting = null; });
      }
      return starting;
    },
    stop() {
      if (!running) return;
      running = false;
      clearSchedulers();
      for (const { id } of LAYERS) ramp(id, 0);
    },
    setLevel(id, level) {
      assertLayer(id);
      const n = Number(level);
      levels[id] = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
      if (running) ramp(id, gainFor(id));
    },
    getLevel(id) {
      assertLayer(id);
      return levels[id];
    },
    isRunning() {
      return running;
    },
  };
}
