import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYERS, createAmbience } from '../src/ambience-engine.js';

// ---- Фалшив AudioContext (записва възли, връзки и извиквания на параметрите) ----

function fakeParam(initial = 0) {
  const p = {
    value: initial,
    calls: [],
    setTargetAtTime(v, t, c) { p.calls.push(['setTargetAtTime', v, t, c]); p.value = v; return p; },
    linearRampToValueAtTime(v, t) { p.calls.push(['linearRampToValueAtTime', v, t]); return p; },
    setValueAtTime(v, t) { p.calls.push(['setValueAtTime', v, t]); p.value = v; return p; },
    exponentialRampToValueAtTime(v, t) { p.calls.push(['exponentialRampToValueAtTime', v, t]); return p; },
    cancelScheduledValues(t) { p.calls.push(['cancelScheduledValues', t]); return p; },
  };
  return p;
}

function fakeContext() {
  const destination = { kind: 'destination' };
  const nodes = [];
  const ctx = {
    state: 'suspended',
    sampleRate: 8000,
    currentTime: 0,
    destination,
    nodes,
    resumeCalls: 0,
    async resume() { ctx.resumeCalls += 1; ctx.state = 'running'; },
  };
  function node(kind, params = {}) {
    const n = {
      kind,
      out: [],
      started: 0,
      stopped: 0,
      connect(dest) { n.out.push(dest); return dest; },
      disconnect() { n.out.length = 0; },
      start() { n.started += 1; },
      stop() { n.stopped += 1; },
      ...params,
    };
    nodes.push(n);
    return n;
  }
  ctx.createGain = () => node('gain', { gain: fakeParam(1) });
  ctx.createBiquadFilter = () => node('biquad', {
    type: 'lowpass', frequency: fakeParam(350), Q: fakeParam(1), gain: fakeParam(0),
  });
  ctx.createOscillator = () => node('oscillator', {
    type: 'sine', frequency: fakeParam(440), detune: fakeParam(0),
  });
  ctx.createBufferSource = () => node('bufferSource', {
    buffer: null, loop: false, playbackRate: fakeParam(1),
  });
  ctx.createBuffer = (channels, length, sampleRate) => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate, getChannelData: (i) => data[i] };
  };
  return ctx;
}

function fakeTimers() {
  let nextId = 1;
  const pending = new Map();
  const t = {
    pending,
    set: 0,
    cleared: 0,
    setTimer(fn, ms) { t.set += 1; const id = nextId++; pending.set(id, { fn, ms }); return id; },
    clearTimer(id) { t.cleared += 1; pending.delete(id); },
  };
  return t;
}

function setup() {
  const ctxs = [];
  const timers = fakeTimers();
  const amb = createAmbience({
    createContext: () => { const c = fakeContext(); ctxs.push(c); return c; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  return { amb, ctxs, timers };
}

// master gain-ът на слой = gain възел, свързан директно към destination.
function masters(ctx) {
  return ctx.nodes.filter((n) => n.kind === 'gain' && n.out.includes(ctx.destination));
}

function reaches(from, target, seen = new Set()) {
  if (from === target) return true;
  if (!from || seen.has(from) || !Array.isArray(from.out)) return false;
  seen.add(from);
  return from.out.some((d) => reaches(d, target, seen));
}

function lastTarget(param) {
  const c = param.calls.filter((x) => x[0] === 'setTargetAtTime');
  return c.length ? c[c.length - 1][1] : undefined;
}

// ---- Твърдения ----

test('LAYERS е договорът: rain, wind, fire, drone', () => {
  assert.deepEqual(LAYERS.map((l) => l.id), ['rain', 'wind', 'fire', 'drone']);
});

test('(а) преди start() контекст не се създава, setLevel/getLevel работят', () => {
  const { amb, ctxs } = setup();
  for (const l of LAYERS) assert.equal(amb.getLevel(l.id), 0);
  amb.setLevel('rain', 0.4);
  amb.setLevel('drone', 1);
  assert.equal(amb.getLevel('rain'), 0.4);
  assert.equal(amb.getLevel('drone'), 1);
  assert.equal(ctxs.length, 0);
  assert.equal(amb.isRunning(), false);
});

test('(б) start() създава контекста веднъж, вика resume(), isRunning', async () => {
  const { amb, ctxs } = setup();
  await amb.start();
  assert.equal(ctxs.length, 1);
  assert.equal(ctxs[0].resumeCalls, 1);
  assert.equal(amb.isRunning(), true);
  const nodeCount = ctxs[0].nodes.length;
  amb.stop();
  await amb.start();
  assert.equal(ctxs.length, 1, 'вторият start не създава нов контекст');
  assert.equal(ctxs[0].nodes.filter((n) => n.kind === 'gain' && n.out.includes(ctxs[0].destination)).length, 4);
  assert.ok(ctxs[0].nodes.length >= nodeCount);
  assert.equal(masters(ctxs[0]).length, 4, 'графът не се строи повторно');
  assert.equal(amb.isRunning(), true);
});

test('(в) всеки слой има източник с път до destination през своя master', async () => {
  const { amb, ctxs } = setup();
  await amb.start();
  const ctx = ctxs[0];
  const ms = masters(ctx);
  assert.equal(ms.length, LAYERS.length);
  for (const m of ms) {
    const sources = ctx.nodes.filter((n) => (n.kind === 'bufferSource' || n.kind === 'oscillator') && n.started > 0);
    assert.ok(sources.some((s) => reaches(s, m)), 'master без източник');
  }
  const looped = ctx.nodes.filter((n) => n.kind === 'bufferSource' && n.loop);
  assert.ok(looped.length >= 1, 'шумът е loop-нат буфер');
});

test('(г) нивата отиват към master gain-а на правилния слой', async () => {
  const { amb, ctxs } = setup();
  amb.setLevel('wind', 0.3);
  await amb.start();
  const ms = masters(ctxs[0]);
  // master-ите се създават по реда на LAYERS
  assert.equal(lastTarget(ms[1].gain), 0.3, 'start пуска wind на запазеното ниво');
  assert.equal(lastTarget(ms[0].gain) ?? ms[0].gain.value, 0, 'rain остава на 0');
  amb.setLevel('rain', 0.7);
  assert.equal(lastTarget(ms[0].gain), 0.7);
  amb.setLevel('drone', 0.8);
  assert.equal(lastTarget(ms[3].gain), 0.4, 'drone е половин сила');
  assert.equal(amb.getLevel('drone'), 0.8);
});

test('setLevel ограничава до 0..1', () => {
  const { amb } = setup();
  amb.setLevel('fire', 3);
  assert.equal(amb.getLevel('fire'), 1);
  amb.setLevel('fire', -1);
  assert.equal(amb.getLevel('fire'), 0);
});

test('(д) stop() → всички master gain към 0, таймерите изчистени, isRunning false', async () => {
  const { amb, ctxs, timers } = setup();
  for (const l of LAYERS) amb.setLevel(l.id, 0.6);
  await amb.start();
  assert.ok(timers.set >= 2, 'капки и пукане са планирани');
  // изпълни един цикъл, за да видим, че веригата се пренасрочва
  const [firstId, first] = [...timers.pending.entries()][0];
  timers.pending.delete(firstId);
  first.fn();
  assert.ok(timers.pending.size >= 2);
  amb.stop();
  assert.equal(timers.pending.size, 0, 'няма висящи таймери');
  assert.ok(timers.cleared >= 2);
  for (const m of masters(ctxs[0])) assert.equal(lastTarget(m.gain), 0);
  assert.equal(amb.isRunning(), false);
  // setLevel след stop само пази стойността
  amb.setLevel('rain', 0.9);
  assert.equal(lastTarget(masters(ctxs[0])[0].gain), 0);
  assert.equal(amb.getLevel('rain'), 0.9);
});

test('(е) непознат layer id хвърля', () => {
  const { amb } = setup();
  assert.throws(() => amb.setLevel('thunder', 0.5));
  assert.throws(() => amb.getLevel('thunder'));
});
