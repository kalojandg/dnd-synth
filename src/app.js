/**
 * Входната точка: сглобява модулите и държи състоянието на страницата.
 * Собственик: таск „integration". Потокът е по synth-structure.md «Потокът на една сцена».
 *
 *   bootstrap(deps = {}) → Promise<{ render(), settled(): Promise<void>, state }>
 *     deps (всички по избор, браузърните API-та се инжектират — rules/code-rules.md §6):
 *       document, storage (обвивка около localStorage с try/catch), fetchImpl, cryptoImpl,
 *       locationImpl, historyImpl, createContext (() => new AudioContext()),
 *       pollIntervalMs (POLL_INTERVAL_MS), setTimer/clearTimer, random (Math.random)
 *     settled() изчаква всички текущи асинхронни действия (клик, poll, toggle) — за тестовете.
 *
 * Устройства: Sonos и други локални Spotify Connect устройства често липсват от
 * /me/player/devices, но /me/player ги връща като активно устройство. Такова устройство
 * се добавя в списъка (най-отгоре), а командите към него вървят БЕЗ device_id —
 * Spotify ги изпраща към активното устройство.
 *
 * Собствени storage ключове: STORAGE_PREFIX + 'device' → "<deviceId>",
 *                            STORAGE_PREFIX + 'ambience' → JSON { [layerId]: 0..1 }.
 */
import { CLIENT_ID, SCOPES, STORAGE_PREFIX, POLL_INTERVAL_MS, redirectUri } from './config.js';
import { createAuth } from './auth.js';
import { createSpotify } from './spotify.js';
import { createSceneStore, parsePlaylistRef } from './scenes.js';
import { SEED } from './seed.js';
import { renderSceneGrid } from './scene-grid.js';
import { renderDevices, renderNowPlaying, renderTransport } from './player-panel.js';
import { renderSettings } from './settings-panel.js';
import { LAYERS, createAmbience } from './ambience-engine.js';
import { renderAmbience } from './ambience-panel.js';

const DEVICE_KEY = STORAGE_PREFIX + 'device';
const AMBIENCE_KEY = STORAGE_PREFIX + 'ambience';
const TOAST_MS = 3000;
const VOLUME_DEBOUNCE_MS = 200;
const VOLUME_HOLD_MS = 1500; // след PUT-а Spotify отразява новата сила с ~1 s закъснение
const DEFAULT_LEVELS = { rain: 0.5, wind: 0.3, fire: 0, drone: 0 };
const SPOTIFY_PANELS = ['devices', 'scenes', 'now-playing', 'transport'];
const ACTIVE_DEVICE_ID = 'active'; // за активно устройство, за което Spotify не дава id

/** localStorage, увит в try/catch (частен прозорец хвърля при достъп). */
function safeStorage(getStore) {
  const call = (fn, fallback) => {
    try {
      return fn(getStore());
    } catch {
      return fallback;
    }
  };
  return {
    getItem: (k) => call((s) => s.getItem(k), null),
    setItem: (k, v) => call((s) => s.setItem(k, v), undefined),
    removeItem: (k) => call((s) => s.removeItem(k), undefined),
  };
}

function readJson(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeStorage(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // частен прозорец / пълен storage — стойността живее само в паметта
  }
}

export async function bootstrap(deps = {}) {
  const {
    document: doc = globalThis.document,
    storage = safeStorage(() => globalThis.localStorage),
    fetchImpl = (...args) => globalThis.fetch(...args),
    cryptoImpl = globalThis.crypto,
    locationImpl = globalThis.location,
    historyImpl = globalThis.history,
    createContext = () => new globalThis.AudioContext(),
    pollIntervalMs = POLL_INTERVAL_MS,
    setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimer = (id) => globalThis.clearTimeout(id),
    random = Math.random,
    seed = SEED,
  } = deps;

  const $ = (id) => doc.getElementById(id);
  const ui = {
    login: $('login'),
    status: $('auth-status'),
    settingsToggle: $('settings-toggle'),
    devices: $('devices'),
    scenes: $('scenes'),
    nowPlaying: $('now-playing'),
    transport: $('transport'),
    ambience: $('ambience'),
    settings: $('settings'),
    toast: $('toast'),
  };

  const auth = createAuth({
    clientId: CLIENT_ID,
    scopes: SCOPES,
    redirectUri: redirectUri(locationImpl),
    storage,
    fetchImpl,
    cryptoImpl,
    locationImpl,
    historyImpl,
  });
  const spotify = createSpotify({ getAccessToken: (opts) => auth.getAccessToken(opts), fetchImpl });
  const sceneStore = createSceneStore({ storage, seed });
  const engine = createAmbience({ createContext, setTimer, clearTimer });

  const storedLevels = readJson(storage, AMBIENCE_KEY) || {};
  const ambienceLevels = {};
  for (const { id } of LAYERS) {
    const n = Number(storedLevels[id]);
    ambienceLevels[id] = Number.isFinite(n) ? n : DEFAULT_LEVELS[id] ?? 0;
    engine.setLevel(id, ambienceLevels[id]);
  }

  let storedDevice = null;
  try {
    storedDevice = storage.getItem(DEVICE_KEY);
  } catch {
    storedDevice = null;
  }

  const state = {
    loggedIn: false,
    devices: [],
    selectedDeviceId: storedDevice || null,
    scenes: sceneStore.list(),
    activeSceneId: null,
    busySceneId: null,
    playback: null,
    playlists: [],
    ambienceLevels,
    ambienceRunning: false,
  };

  const trackTotals = new Map(); // playlistUri → брой песни
  const pending = new Set();
  let pollTimer = null;
  let toastTimer = null;
  let volumeTimer = null;
  let volumeHoldTimer = null;
  let pendingVolume = null; // силата от плъзгача, докато Spotify не я е отразил

  /** Пуска асинхронно действие и го пази, за да може settled() да го изчака. */
  function track(promise) {
    const p = Promise.resolve(promise).catch(reportError);
    pending.add(p);
    p.finally(() => pending.delete(p));
    return p;
  }

  async function settled() {
    while (pending.size) await Promise.all([...pending]);
  }

  // ---------- рендер ----------

  /* Всеки панел се прерисува само когато данните му са се променили — така poll-ът
     не трие наполовина въведен текст в настройките и не прекъсва влаченето на плъзгач. */
  const lastKey = {};
  const panelKeys = {
    devices: () => JSON.stringify([deviceOptions(), state.selectedDeviceId]),
    scenes: () => JSON.stringify([state.scenes, state.activeSceneId, state.busySceneId]),
    nowPlaying: () => JSON.stringify(state.playback),
    transport: () => JSON.stringify([Boolean(state.playback?.isPlaying), currentVolume()]),
    settings: () => JSON.stringify([state.scenes, state.playlists]),
    ambience: () => JSON.stringify([state.ambienceRunning, state.ambienceLevels]),
  };
  const remember = (name) => { lastKey[name] = panelKeys[name](); };

  function paint(name, fn) {
    const key = panelKeys[name]();
    if (lastKey[name] === key) return;
    lastKey[name] = key;
    fn();
  }

  function render() {
    ui.login.hidden = state.loggedIn;
    ui.status.textContent = state.loggedIn ? 'Spotify ✓' : '';
    ui.settingsToggle.hidden = !state.loggedIn;
    for (const id of SPOTIFY_PANELS) $(id).hidden = !state.loggedIn;

    paint('ambience', () => renderAmbience(ui.ambience, {
      layers: LAYERS,
      levels: state.ambienceLevels,
      running: state.ambienceRunning,
      onLevel: (id, level) => {
        state.ambienceLevels[id] = level;
        writeStorage(storage, AMBIENCE_KEY, JSON.stringify(state.ambienceLevels));
        engine.setLevel(id, level);
        remember('ambience'); // плъзгачът вече показва стойността — без прерисуване насред влаченето
      },
      onToggle: () => track(toggleAmbience()),
    }));

    if (!state.loggedIn) return;

    paint('devices', () => renderDevices(ui.devices, {
      devices: deviceOptions(),
      selectedId: state.selectedDeviceId,
      onSelect: (deviceId) => {
        state.selectedDeviceId = deviceId;
        writeStorage(storage, DEVICE_KEY, deviceId);
        render();
      },
      onRefresh: () => track(loadDevices().then(render)),
    }));
    paint('scenes', () => renderSceneGrid(ui.scenes, {
      scenes: state.scenes,
      activeId: state.activeSceneId,
      busyId: state.busySceneId,
      onSelect: (scene) => track(selectScene(scene)),
    }));
    paint('nowPlaying', () => renderNowPlaying(ui.nowPlaying, { state: state.playback }));
    paint('transport', () => renderTransport(ui.transport, {
      isPlaying: Boolean(state.playback?.isPlaying),
      volume: currentVolume(),
      onPlayPause: () => track(playPause()),
      onNext: () => track(nextTrack()),
      onVolume: (percent) => queueVolume(percent),
    }));
    paint('settings', () => renderSettings(ui.settings, {
      scenes: state.scenes,
      playlists: state.playlists,
      onAssign: assignPlaylist,
      onAddScene: ({ label, icon }) => {
        try {
          sceneStore.addScene({ label, icon });
        } catch (err) {
          toast(err.message);
          return;
        }
        refreshScenes();
      },
      onRemoveScene: (id) => {
        sceneStore.removeScene(id);
        if (state.activeSceneId === id) state.activeSceneId = null;
        refreshScenes();
      },
      onReset: () => {
        sceneStore.reset();
        refreshScenes();
      },
      onLogout: logout,
      onClose: () => ui.settings.close?.(),
    }));
  }

  function refreshScenes() {
    state.scenes = sceneStore.list();
    render();
  }

  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    if (toastTimer !== null) clearTimer(toastTimer);
    toastTimer = setTimer(() => {
      toastTimer = null;
      ui.toast.hidden = true;
    }, TOAST_MS);
  }

  function openSettings() {
    if (typeof ui.settings.showModal === 'function' && !ui.settings.open) ui.settings.showModal();
  }

  // ---------- Spotify ----------

  function currentVolume() {
    if (pendingVolume !== null) return pendingVolume;
    if (state.playback && state.playback.volumePercent !== null && state.playback.volumePercent !== undefined) {
      return state.playback.volumePercent;
    }
    const device = deviceOptions().find((d) => d.id === pickDevice());
    return device?.volumePercent ?? null;
  }

  /** Устройствата от /me/player/devices + активното от /me/player, ако липсва в тях. */
  function deviceOptions() {
    const pb = state.playback;
    if (!pb || (!pb.deviceId && !pb.deviceName)) return state.devices;
    const id = pb.deviceId ?? ACTIVE_DEVICE_ID;
    if (state.devices.some((d) => d.id === id)) return state.devices;
    const active = {
      id, name: pb.deviceName ?? 'Активното устройство', type: pb.deviceType ?? '',
      isActive: true, volumePercent: pb.volumePercent ?? null, viaPlayback: true,
    };
    return [active, ...state.devices.map((d) => ({ ...d, isActive: false }))];
  }

  /** device_id за заявката: устройство извън списъка → undefined (Spotify ползва активното). */
  function target(deviceId) {
    const device = deviceOptions().find((d) => d.id === deviceId);
    return device?.viaPlayback ? undefined : deviceId;
  }

  /** Избраното устройство (ако е налично), иначе активното, иначе първото в списъка
      (select-ът го показва като избрано, а при една опция change никога не идва), иначе null. */
  function pickDevice() {
    const options = deviceOptions();
    const chosen = options.find((d) => d.id === state.selectedDeviceId);
    if (chosen) return chosen.id;
    return (options.find((d) => d.isActive) ?? options[0])?.id ?? null;
  }

  async function loadDevices() {
    state.devices = await spotify.getDevices();
  }

  async function loadPlaylists() {
    state.playlists = await spotify.getMyPlaylists();
  }

  async function refreshPlayback() {
    state.playback = await spotify.getPlaybackState();
  }

  async function trackTotal(uri) {
    if (!trackTotals.has(uri)) {
      trackTotals.set(uri, await spotify.getPlaylistTrackTotal(uri.split(':').pop()));
    }
    return trackTotals.get(uri);
  }

  async function selectScene(scene) {
    if (!scene.playlistUri) {
      toast('Сцената няма плейлист');
      openSettings();
      return;
    }
    if (state.busySceneId) return;
    state.busySceneId = scene.id;
    render();
    try {
      let deviceId = pickDevice();
      if (!deviceId) {
        await loadDevices(); // може Spotify да е отворен след зареждането на страницата
        deviceId = pickDevice();
      }
      if (!deviceId) {
        toast('Отвори Spotify на някое устройство');
        return;
      }
      await spotify.setShuffle(true, target(deviceId));
      const total = await trackTotal(scene.playlistUri);
      await spotify.playContext({
        contextUri: scene.playlistUri,
        deviceId: target(deviceId),
        offsetPosition: total > 0 ? Math.floor(random() * total) : undefined,
      });
      state.activeSceneId = scene.id;
      state.busySceneId = null;
      render();
      await refreshPlayback();
    } catch (err) {
      await handleError(err);
    } finally {
      state.busySceneId = null;
      render();
    }
  }

  async function playPause() {
    const deviceId = target(pickDevice());
    try {
      if (state.playback?.isPlaying) await spotify.pause(deviceId);
      else await spotify.resume(deviceId);
      await refreshPlayback();
    } catch (err) {
      await handleError(err);
    }
    render();
  }

  async function nextTrack() {
    try {
      await spotify.next(target(pickDevice()));
      await refreshPlayback();
    } catch (err) {
      await handleError(err);
    }
    render();
  }

  /** Влаченето дава десетки input-а в секунда — към Spotify отива само последната стойност. */
  function queueVolume(percent) {
    pendingVolume = percent; // poll-ът със старата сила не бива да подменя плъзгача
    remember('transport'); // плъзгачът вече е там — не го сменяй насред влаченето
    if (volumeTimer !== null) clearTimer(volumeTimer);
    if (volumeHoldTimer !== null) clearTimer(volumeHoldTimer);
    volumeHoldTimer = null;
    volumeTimer = setTimer(() => {
      volumeTimer = null;
      track(changeVolume(percent).finally(holdVolume));
    }, VOLUME_DEBOUNCE_MS);
  }

  /** Пази чакащата сила още малко след PUT-а, после пак се вярва на Spotify. */
  function holdVolume() {
    if (volumeTimer !== null) return; // ново влачене вече тече
    volumeHoldTimer = setTimer(() => {
      volumeHoldTimer = null;
      pendingVolume = null;
      render();
    }, VOLUME_HOLD_MS);
  }

  async function changeVolume(percent) {
    try {
      await spotify.setVolume(percent, target(pickDevice()));
    } catch (err) {
      if (err?.status === 403 && err.reason !== 'PREMIUM_REQUIRED') {
        toast('Устройството не поддържа сила на звука');
      } else {
        await handleError(err);
      }
    }
  }

  function assignPlaylist(sceneId, value) {
    if (value === null || value === '') {
      sceneStore.setPlaylist(sceneId, null);
    } else {
      const uri = parsePlaylistRef(value);
      if (!uri) {
        toast('Не е валиден плейлист');
        return;
      }
      sceneStore.setPlaylist(sceneId, uri);
    }
    refreshScenes();
  }

  /** synth-structure.md «Потокът на една сцена» т.5. */
  async function handleError(err) {
    const reason = err?.reason;
    if (reason === 'NOT_LOGGED_IN') {
      goLoggedOut();
      toast('Влез отново в Spotify');
    } else if (reason === 'NO_ACTIVE_DEVICE') {
      try {
        await loadDevices();
      } catch {
        // остава старият списък — toast-ът така или иначе казва какво да се направи
      }
      toast('Няма активно устройство — отвори Spotify и опитай пак');
    } else if (reason === 'PREMIUM_REQUIRED') {
      toast('Нужен е Spotify Premium');
    } else {
      reportError(err);
    }
    render();
  }

  function reportError(err) {
    toast(err?.message || 'Нещо се обърка');
    console.error(err);
  }

  // ---------- poll и сесия ----------

  function schedulePoll() {
    if (pollTimer !== null) clearTimer(pollTimer);
    pollTimer = setTimer(() => {
      pollTimer = null;
      track(poll());
    }, pollIntervalMs);
  }

  async function poll() {
    if (!state.loggedIn) return;
    try {
      await refreshPlayback();
    } catch (err) {
      // тихо: toast на всеки 5 с би бил шум; само изтеклата сесия се показва
      if (err?.reason === 'NOT_LOGGED_IN') {
        goLoggedOut();
        render();
        return;
      }
    }
    render();
    if (state.loggedIn) schedulePoll();
  }

  function stopPoll() {
    if (pollTimer !== null) clearTimer(pollTimer);
    pollTimer = null;
  }

  function goLoggedOut() {
    stopPoll();
    if (volumeTimer !== null) clearTimer(volumeTimer);
    volumeTimer = null;
    if (volumeHoldTimer !== null) clearTimer(volumeHoldTimer);
    volumeHoldTimer = null;
    pendingVolume = null;
    state.loggedIn = false;
    state.playback = null;
    state.devices = [];
    state.activeSceneId = null;
  }

  function logout() {
    auth.logout();
    goLoggedOut();
    ui.settings.close?.();
    render();
  }

  async function startSession() {
    state.loggedIn = true;
    render();
    const results = await Promise.allSettled([loadDevices(), loadPlaylists()]);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) await handleError(failed.reason);
    if (!state.loggedIn) return;
    try {
      await refreshPlayback();
    } catch {
      // „сега свири" ще дойде със следващия poll
    }
    render();
    schedulePoll();
  }

  async function toggleAmbience() {
    try {
      if (engine.isRunning()) engine.stop();
      else await engine.start();
    } catch (err) {
      reportError(err);
    }
    state.ambienceRunning = engine.isRunning();
    render();
  }

  // ---------- старт ----------

  ui.login.addEventListener('click', () => track(auth.login()));
  ui.settingsToggle.addEventListener('click', openSettings);

  try {
    await auth.handleRedirect();
  } catch (err) {
    reportError(err);
  }

  if (auth.isLoggedIn()) await startSession();
  else render();

  return { render, settled, state };
}

if (typeof document !== 'undefined' && document.getElementById('scenes')) {
  bootstrap().catch((err) => console.error(err));
}
