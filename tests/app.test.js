import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadPage, fakeStorage } from './dom.js';
import { bootstrap } from '../src/app.js';
import { NO_SEED } from '../src/seed.js';

const PLAYLIST_ID = '37i9dQZF1DX8ymr6UES7vc';
const PLAYLIST_URI = `spotify:playlist:${PLAYLIST_ID}`;

const DEVICES = [
  { id: 'phone', name: 'Телефон', type: 'Smartphone', is_active: true, volume_percent: 40 },
  { id: 'laptop', name: 'Лаптоп', type: 'Computer', is_active: false, volume_percent: 70 },
];

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Фалшив fetch: маршрутизира по метод + път; `overrides['PUT /me/player/play']` подменя отговор. */
function fakeFetch(overrides = {}) {
  const calls = [];
  const routes = {
    'POST /api/token': () => json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600 }),
    'GET /v1/me/player/devices': () => json({ devices: DEVICES }),
    'GET /v1/me/playlists': () => json({
      items: [{ id: PLAYLIST_ID, name: 'Битки', uri: PLAYLIST_URI, images: [], tracks: { total: 10 } }],
      next: null,
    }),
    [`GET /v1/playlists/${PLAYLIST_ID}`]: () => json({ tracks: { total: 10 } }),
    'PUT /v1/me/player/shuffle': () => new Response(null, { status: 204 }),
    'PUT /v1/me/player/play': () => new Response(null, { status: 204 }),
    'GET /v1/me/player': () => new Response(null, { status: 204 }),
    ...overrides,
  };
  async function fetchImpl(input, init = {}) {
    const url = new URL(String(input));
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, url, body: init.body ? JSON.parse(init.body) : undefined });
    const key = `${method} ${url.pathname}`;
    const route = routes[key];
    if (!route) return json({ error: { status: 404, message: `няма маршрут ${key}` } }, 404);
    return route(calls.length);
  }
  return { fetchImpl, calls };
}

function sessionStorage(extra = {}) {
  return fakeStorage({
    'dnd-synth.auth': JSON.stringify({ access_token: 'tok', refresh_token: 'ref', expires_at: Date.now() + 3_600_000 }),
    'dnd-synth.scenes': JSON.stringify({ overrides: { combat: { playlistUri: PLAYLIST_URI } }, custom: [] }),
    ...extra,
  });
}

function fakeTimers() {
  const timers = [];
  return {
    timers,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimer: (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    /** Пуска всички неизчистени таймери с дадения интервал (еднократно). */
    run(ms) {
      for (const t of timers.filter((x) => x.ms === ms && !x.cleared && !x.done)) {
        t.done = true;
        t.fn();
      }
    },
  };
}

function fakeAudio() {
  const created = [];
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect: (d) => d, start() {}, stop() {}, ...extra });
  function createContext() {
    const ctx = {
      state: 'running',
      sampleRate: 8000,
      currentTime: 0,
      destination: {},
      createGain: () => node({ gain: param() }),
      createBiquadFilter: () => node({ frequency: param(), Q: param() }),
      createOscillator: () => node({ frequency: param(), detune: param() }),
      createBufferSource: () => node({ buffer: null, loop: false }),
      createBuffer: (_c, length) => {
        const data = new Float32Array(length);
        return { getChannelData: () => data };
      },
    };
    created.push(ctx);
    return ctx;
  }
  return { created, createContext };
}

async function start({ storage = sessionStorage(), routes } = {}) {
  const document = loadPage();
  const { fetchImpl, calls } = fakeFetch(routes);
  const timers = fakeTimers();
  const audio = fakeAudio();
  const app = await bootstrap({
    document,
    seed: NO_SEED,
    storage,
    fetchImpl,
    cryptoImpl: globalThis.crypto,
    locationImpl: { search: '', origin: 'https://kalojandg.github.io', pathname: '/dnd-synth/', assign() {} },
    historyImpl: { replaceState() {} },
    createContext: audio.createContext,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    random: () => 0.5,
  });
  const $ = (testid) => document.querySelector(`[data-testid="${testid}"]`);
  const click = (el) => el.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
  return { document, app, calls, storage, timers, audio, $, click };
}

test('(а) без сесия: само „Влез в Spotify", панелите са скрити', async () => {
  const { document, calls } = await start({ storage: fakeStorage() });
  assert.equal(document.getElementById('login').hidden, false);
  assert.equal(document.getElementById('auth-status').textContent, '');
  for (const id of ['devices', 'scenes', 'now-playing', 'transport']) {
    assert.equal(document.getElementById(id).hidden, true, `#${id} трябва да е скрит`);
  }
  assert.equal(calls.length, 0, 'без сесия не се говори със Spotify');
  assert.ok(!document.getElementById('scenes').textContent.includes('скелет'));
});

test('(б) със сесия: 9 сцени, устройствата в select-а, статус и poll', async () => {
  const { document, $, timers } = await start();
  assert.equal(document.getElementById('login').hidden, true);
  assert.equal(document.getElementById('auth-status').textContent, 'Spotify ✓');
  assert.equal(document.querySelectorAll('#scenes button.scene').length, 9);
  const select = $('device-select');
  assert.deepEqual([...select.options].map((o) => o.value), ['phone', 'laptop']);
  assert.equal(select.value, 'phone');
  assert.equal(document.getElementById('scenes').hidden, false);
  assert.ok(timers.timers.some((t) => t.ms === 5000), 'poll е насрочен на POLL_INTERVAL_MS');
  assert.equal($('assign-combat').value, PLAYLIST_URI, 'настройките знаят плейлистите');
});

test('(в) клик на вързана сцена: shuffle → play с context_uri и device_id, aria-pressed', async () => {
  const { app, calls, $, click } = await start();
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  const order = calls.map((c) => `${c.method} ${c.path}`);
  const shuffle = order.indexOf('PUT /v1/me/player/shuffle');
  const play = order.indexOf('PUT /v1/me/player/play');
  assert.ok(shuffle >= 0 && play > shuffle, `shuffle преди play: ${order.join(', ')}`);
  const playCall = calls[play];
  assert.equal(playCall.url.searchParams.get('device_id'), 'phone');
  assert.equal(calls[shuffle].url.searchParams.get('device_id'), 'phone');
  assert.equal(playCall.body.context_uri, PLAYLIST_URI);
  assert.equal(playCall.body.offset.position, 5);
  assert.ok(order.lastIndexOf('GET /v1/me/player') > play, 'веднага след play се чете състоянието');
  assert.equal($('scene-combat').getAttribute('aria-pressed'), 'true');
  assert.equal($('scene-tavern').getAttribute('aria-pressed'), 'false');
});

test('(в2) избраното устройство печели пред активното и се пази в storage', async () => {
  const { document, app, calls, storage, $, click } = await start();
  const select = $('device-select');
  select.value = 'laptop';
  select.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  assert.equal(storage.getItem('dnd-synth.device'), 'laptop');
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  const play = calls.find((c) => c.method === 'PUT' && c.path === '/v1/me/player/play');
  assert.equal(play.url.searchParams.get('device_id'), 'laptop');
});

test('(г) клик на невързана сцена: toast, play НЕ се вика', async () => {
  const { app, calls, $, click } = await start();
  calls.length = 0;
  click($('scene-tavern'));
  await app.settled();
  assert.equal($('toast').hidden, false);
  assert.equal($('toast').textContent, 'Сцената няма плейлист');
  assert.ok(!calls.some((c) => c.path === '/v1/me/player/play'));
});

test('(д) NO_ACTIVE_DEVICE от play: toast и повторно зареждане на устройствата', async () => {
  const { app, calls, $, click } = await start({
    routes: {
      'PUT /v1/me/player/play': () =>
        json({ error: { status: 404, message: 'Player command failed: No active device found', reason: 'NO_ACTIVE_DEVICE' } }, 404),
    },
  });
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  const play = calls.findIndex((c) => c.path === '/v1/me/player/play');
  assert.ok(play >= 0);
  assert.ok(calls.slice(play + 1).some((c) => c.method === 'GET' && c.path === '/v1/me/player/devices'));
  assert.equal($('toast').hidden, false);
  assert.ok($('toast').textContent.length > 0);
  assert.equal($('scene-combat').getAttribute('aria-pressed'), 'false');
  assert.ok(!$('scene-combat').classList.contains('scene--busy'));
});

test('(е) атмосфера: toggle създава контекста веднъж, нивото отива в storage', async () => {
  const { document, app, storage, audio, $, click } = await start();
  click($('ambience-toggle'));
  await app.settled();
  assert.equal(audio.created.length, 1);
  assert.equal($('ambience-toggle').getAttribute('aria-pressed'), 'true');
  click($('ambience-toggle'));
  await app.settled();
  click($('ambience-toggle'));
  await app.settled();
  assert.equal(audio.created.length, 1, 'контекстът се създава само веднъж');

  const range = $('ambience-rain');
  range.value = '80';
  range.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.equal(JSON.parse(storage.getItem('dnd-synth.ambience')).rain, 0.8);
});

test('настройки: невалиден линк → toast; добавена сцена се появява в грида', async () => {
  const { document, app, $ } = await start();
  const fire = (el, type) => el.dispatchEvent(new document.defaultView.Event(type, { bubbles: true }));
  const paste = $('paste-tavern');
  paste.value = 'боклук';
  fire(paste, 'change');
  await app.settled();
  assert.equal($('toast').textContent, 'Не е валиден плейлист');

  $('new-scene-label').value = 'Пазар';
  $('new-scene-icon').value = '🛒';
  $('new-scene-add').dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
  await app.settled();
  assert.equal(document.querySelectorAll('#scenes button.scene').length, 10);
});

test('изход: сесията се трие, login се показва', async () => {
  const { document, app, storage, $ } = await start();
  $('settings-logout').dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
  await app.settled();
  assert.equal(storage.getItem('dnd-synth.auth'), null);
  assert.equal(document.getElementById('login').hidden, false);
  assert.equal(document.getElementById('scenes').hidden, true);
});

const NO_CONTENT = () => new Response(null, { status: 204 });
const PLAYING = () => json({
  is_playing: true, progress_ms: 1000,
  item: { name: 'Песен', duration_ms: 200000, artists: [{ name: 'Бард' }], album: { images: [] } },
  context: { uri: PLAYLIST_URI }, device: { id: 'phone', volume_percent: 40 },
});

test('единствено неактивно устройство: сцената тръгва на него с device_id', async () => {
  const { app, calls, $, click } = await start({
    routes: {
      'GET /v1/me/player/devices': () =>
        json({ devices: [{ id: 'speaker', name: 'Колонка', type: 'Speaker', is_active: false, volume_percent: 50 }] }),
    },
  });
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  const play = calls.find((c) => c.method === 'PUT' && c.path === '/v1/me/player/play');
  assert.ok(play, 'play е извикан');
  assert.equal(play.url.searchParams.get('device_id'), 'speaker');
  assert.equal($('scene-combat').getAttribute('aria-pressed'), 'true');
});

test('транспорт: пауза и следваща пращат device_id', async () => {
  const { app, calls, $, click } = await start({
    routes: {
      'GET /v1/me/player': PLAYING,
      'PUT /v1/me/player/pause': NO_CONTENT,
      'POST /v1/me/player/next': NO_CONTENT,
    },
  });
  assert.equal($('play-pause').textContent, '⏸');
  calls.length = 0;
  click($('play-pause'));
  await app.settled();
  const pause = calls.find((c) => c.method === 'PUT' && c.path === '/v1/me/player/pause');
  assert.ok(pause, 'при is_playing клик праща pause');
  assert.equal(pause.url.searchParams.get('device_id'), 'phone');
  click($('next'));
  await app.settled();
  const next = calls.find((c) => c.method === 'POST' && c.path === '/v1/me/player/next');
  assert.equal(next.url.searchParams.get('device_id'), 'phone');
});

test('сила: влаченето праща само последната стойност след debounce', async () => {
  const { document, app, calls, timers, $ } = await start({
    routes: { 'PUT /v1/me/player/volume': NO_CONTENT },
  });
  calls.length = 0;
  const range = $('volume');
  for (const v of ['10', '20', '30']) {
    range.value = v;
    range.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  }
  assert.equal(calls.filter((c) => c.path === '/v1/me/player/volume').length, 0, 'нищо преди debounce-а');
  timers.run(200);
  await app.settled();
  const vols = calls.filter((c) => c.path === '/v1/me/player/volume');
  assert.equal(vols.length, 1);
  assert.equal(vols[0].url.searchParams.get('volume_percent'), '30');
  assert.equal(vols[0].url.searchParams.get('device_id'), 'phone');
});

test('сила: poll със стара стойност не подменя плъзгача по време на влаченето и след PUT-а', async () => {
  const { document, app, timers, $ } = await start({
    routes: { 'GET /v1/me/player': PLAYING, 'PUT /v1/me/player/volume': NO_CONTENT },
  });
  const range = $('volume');
  range.value = '80';
  range.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  timers.run(5000); // poll по време на debounce-а връща старите 40
  await app.settled();
  assert.equal($('volume'), range, 'плъзгачът не е подменен насред влаченето');
  assert.equal(range.value, '80');
  timers.run(200);
  await app.settled();
  timers.run(5000); // poll веднага след PUT-а — Spotify още не го е отразил
  await app.settled();
  assert.equal($('volume'), range, 'плъзгачът не е подменен след PUT-а');
  assert.equal(range.value, '80');
  timers.run(1500); // задържането изтича → отново се вярва на Spotify
  timers.run(5000);
  await app.settled();
  assert.equal($('volume').value, '40');
});

test('сила: 403 без PREMIUM_REQUIRED → „Устройството не поддържа сила на звука"', async () => {
  const { document, app, timers, $ } = await start({
    routes: {
      'PUT /v1/me/player/volume': () =>
        json({ error: { status: 403, message: 'Cannot control device volume', reason: 'VOLUME_CONTROL_DISALLOW' } }, 403),
    },
  });
  const range = $('volume');
  range.value = '55';
  range.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  timers.run(200);
  await app.settled();
  assert.equal($('toast').hidden, false);
  assert.equal($('toast').textContent, 'Устройството не поддържа сила на звука');
});

test('PREMIUM_REQUIRED от play → toast „Нужен е Spotify Premium"', async () => {
  const { app, $, click } = await start({
    routes: {
      'PUT /v1/me/player/play': () =>
        json({ error: { status: 403, message: 'Premium required', reason: 'PREMIUM_REQUIRED' } }, 403),
    },
  });
  click($('scene-combat'));
  await app.settled();
  assert.equal($('toast').textContent, 'Нужен е Spotify Premium');
  assert.equal($('scene-combat').getAttribute('aria-pressed'), 'false');
});

test('poll с изтекла сесия (NOT_LOGGED_IN) → login се показва, панелите се скриват, poll спира', async () => {
  const { document, app, storage, timers } = await start();
  storage.removeItem('dnd-synth.auth');
  const pollsBefore = timers.timers.filter((t) => t.ms === 5000).length;
  timers.run(5000);
  await app.settled();
  assert.equal(app.state.loggedIn, false);
  assert.equal(document.getElementById('login').hidden, false);
  assert.equal(document.getElementById('scenes').hidden, true);
  assert.equal(timers.timers.filter((t) => t.ms === 5000).length, pollsBefore, 'нов poll не се насрочва');
});

test('изтекла сесия при клик на сцена → „Влез отново в Spotify" и изход', async () => {
  const { document, app, storage, $, click } = await start();
  storage.removeItem('dnd-synth.auth');
  click($('scene-combat'));
  await app.settled();
  assert.equal($('toast').textContent, 'Влез отново в Spotify');
  assert.equal(document.getElementById('login').hidden, false);
  assert.equal(document.getElementById('transport').hidden, true);
});

/* Sonos и други локални Spotify Connect устройства често липсват от /me/player/devices,
   но /me/player ги връща като активно устройство. Командите към тях вървят без device_id. */
const SONOS_PLAYING = (id = 'sonos') => () => json({
  is_playing: true, progress_ms: 1000,
  item: { name: 'Tanz mit mir', duration_ms: 200000, artists: [{ name: 'Faun' }], album: { images: [] } },
  context: null,
  device: { id, name: 'Living Room + 1', type: 'Speaker', is_active: true, volume_percent: 30 },
});
const ONLY_DESKTOP = () => json({
  devices: [{ id: 'desktop', name: 'DESKTOP', type: 'Computer', is_active: false, volume_percent: 100 }],
});

test('активно устройство извън списъка: появява се в select-а и е избрано', async () => {
  const { $ } = await start({
    routes: { 'GET /v1/me/player/devices': ONLY_DESKTOP, 'GET /v1/me/player': SONOS_PLAYING() },
  });
  const select = $('device-select');
  assert.deepEqual([...select.options].map((o) => o.textContent), ['Living Room + 1 · Speaker', 'DESKTOP · Computer']);
  assert.equal(select.value, 'sonos');
});

test('активно устройство извън списъка: сцена, пауза, следваща и сила вървят БЕЗ device_id', async () => {
  const { app, calls, timers, $, click } = await start({
    routes: {
      'GET /v1/me/player/devices': ONLY_DESKTOP,
      'GET /v1/me/player': SONOS_PLAYING(),
      'PUT /v1/me/player/pause': NO_CONTENT,
      'POST /v1/me/player/next': NO_CONTENT,
      'PUT /v1/me/player/volume': NO_CONTENT,
    },
  });
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  click($('play-pause'));
  await app.settled();
  click($('next'));
  await app.settled();
  const volume = $('volume');
  volume.value = '25';
  volume.dispatchEvent(new volume.ownerDocument.defaultView.Event('input', { bubbles: true }));
  timers.run(200);
  await app.settled();
  const commands = calls.filter((c) => c.method !== 'GET' && c.path.startsWith('/v1/me/player'));
  assert.deepEqual(commands.map((c) => `${c.method} ${c.path}`), [
    'PUT /v1/me/player/shuffle', 'PUT /v1/me/player/play', 'PUT /v1/me/player/pause',
    'POST /v1/me/player/next', 'PUT /v1/me/player/volume',
  ]);
  for (const c of commands) assert.equal(c.url.searchParams.has('device_id'), false, `${c.path} без device_id`);
});

test('активно устройство извън списъка: изборът се пази, а запазен компютър не го измества сам', async () => {
  const storage = sessionStorage({ 'dnd-synth.device': 'desktop' });
  const { document, app, calls, $, click } = await start({
    storage,
    routes: { 'GET /v1/me/player/devices': ONLY_DESKTOP, 'GET /v1/me/player': SONOS_PLAYING() },
  });
  const select = $('device-select');
  assert.equal(select.value, 'desktop', 'изричният избор от миналия път се уважава');
  select.value = 'sonos';
  select.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  assert.equal(storage.getItem('dnd-synth.device'), 'sonos');
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  const play = calls.find((c) => c.method === 'PUT' && c.path === '/v1/me/player/play');
  assert.equal(play.url.searchParams.has('device_id'), false);
});

test('активно устройство без id от Spotify: пак е в списъка и командите са без device_id', async () => {
  const { app, calls, $, click } = await start({
    routes: { 'GET /v1/me/player/devices': ONLY_DESKTOP, 'GET /v1/me/player': SONOS_PLAYING(null) },
  });
  assert.equal($('device-select').options[0].textContent, 'Living Room + 1 · Speaker');
  calls.length = 0;
  click($('scene-combat'));
  await app.settled();
  const play = calls.find((c) => c.method === 'PUT' && c.path === '/v1/me/player/play');
  assert.equal(play.url.searchParams.has('device_id'), false);
});
