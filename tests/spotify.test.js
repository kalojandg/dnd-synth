import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSpotify, SpotifyError } from '../src/spotify.js';

const BASE = 'https://api.test/v1';

/** Фалшив fetch: записва [url, init] и връща Response-и по опашка. Никаква мрежа. */
function fakeFetch(...responses) {
  const calls = [];
  const queue = [...responses];
  const fetchImpl = async (url, init = {}) => {
    calls.push([String(url), init]);
    const next = queue.shift();
    if (!next) throw new Error(`неочаквана заявка: ${url}`);
    return typeof next === 'function' ? next() : next;
  };
  return { fetchImpl, calls };
}

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const empty = (status = 204) => new Response(null, { status });

function tokenStub(...tokens) {
  const seen = [];
  const fn = async (opts) => {
    seen.push(opts);
    return tokens.length > 1 ? tokens.shift() : tokens[0];
  };
  fn.seen = seen;
  return fn;
}

function client(fetchImpl, extra = {}) {
  return createSpotify({ getAccessToken: tokenStub('tok-1'), fetchImpl, apiBase: BASE, ...extra });
}

test('(а) getDevices мапва устройствата и праща Bearer header', async () => {
  const { fetchImpl, calls } = fakeFetch(json({
    devices: [
      { id: 'd1', name: 'Phone', type: 'Smartphone', is_active: true, volume_percent: 70, is_restricted: false },
      { id: 'd2', name: 'PC', type: 'Computer', is_active: false, volume_percent: null },
    ],
  }));
  const devices = await client(fetchImpl).getDevices();
  assert.deepEqual(devices, [
    { id: 'd1', name: 'Phone', type: 'Smartphone', isActive: true, volumePercent: 70 },
    { id: 'd2', name: 'PC', type: 'Computer', isActive: false, volumePercent: null },
  ]);
  const [url, init] = calls[0];
  assert.equal(url, `${BASE}/me/player/devices`);
  assert.equal(init.method, 'GET');
  assert.equal(init.headers.Authorization, 'Bearer tok-1');
});

test('(б) playContext → PUT с device_id в query и body {context_uri, offset:{position}}', async () => {
  const { fetchImpl, calls } = fakeFetch(empty());
  const res = await client(fetchImpl).playContext({
    contextUri: 'spotify:playlist:PL1', deviceId: 'dev 1', offsetPosition: 7,
  });
  assert.equal(res, undefined);
  const [url, init] = calls[0];
  assert.equal(url, `${BASE}/me/player/play?device_id=dev+1`);
  assert.equal(init.method, 'PUT');
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(init.body), { context_uri: 'spotify:playlist:PL1', offset: { position: 7 } });
});

test('(б2) playContext без deviceId не подава device_id', async () => {
  const { fetchImpl, calls } = fakeFetch(empty());
  await client(fetchImpl).playContext({ contextUri: 'spotify:playlist:PL1', offsetPosition: 0 });
  assert.equal(calls[0][0], `${BASE}/me/player/play`);
});

test('(в) setShuffle → state=true в query (+ device_id само ако е подаден)', async () => {
  const { fetchImpl, calls } = fakeFetch(empty(), empty());
  const sp = client(fetchImpl);
  await sp.setShuffle(true, 'd1');
  await sp.setShuffle(false);
  assert.equal(calls[0][0], `${BASE}/me/player/shuffle?state=true&device_id=d1`);
  assert.equal(calls[0][1].method, 'PUT');
  assert.equal(calls[1][0], `${BASE}/me/player/shuffle?state=false`);
});

test('(г) getPlaybackState: 204 → null; 200 → мапинг; item null → track null', async () => {
  const full = {
    is_playing: true,
    progress_ms: 1234,
    item: {
      name: 'Tavern Song', duration_ms: 200000,
      artists: [{ name: 'Bard' }, { name: 'Lute' }],
      album: { images: [{ url: 'https://img/1.jpg' }, { url: 'https://img/2.jpg' }] },
    },
    context: { uri: 'spotify:playlist:PL1' },
    device: { id: 'd1', name: 'Living Room + 1', type: 'Speaker', volume_percent: 55 },
  };
  const { fetchImpl, calls } = fakeFetch(
    empty(204),
    json(full),
    json({ is_playing: false, progress_ms: 0, item: null, context: null, device: null }),
  );
  const sp = client(fetchImpl);
  assert.equal(await sp.getPlaybackState(), null);
  assert.equal(calls[0][0], `${BASE}/me/player`);
  assert.deepEqual(await sp.getPlaybackState(), {
    isPlaying: true, progressMs: 1234, durationMs: 200000,
    track: { name: 'Tavern Song', artists: ['Bard', 'Lute'], albumArt: 'https://img/1.jpg' },
    contextUri: 'spotify:playlist:PL1', deviceId: 'd1', volumePercent: 55,
    deviceName: 'Living Room + 1', deviceType: 'Speaker',
  });
  const noItem = await sp.getPlaybackState();
  assert.equal(noItem.track, null);
  assert.equal(noItem.isPlaying, false);
  assert.equal(noItem.contextUri, null);
  assert.equal(noItem.deviceId, null);
  assert.equal(noItem.volumePercent, null);
  assert.equal(noItem.deviceName, null);
  assert.equal(noItem.deviceType, null);
});

test('(д) getMyPlaylists обхожда next до null и обединява страниците', async () => {
  const p = (id, images = []) => ({ id, name: `N${id}`, uri: `spotify:playlist:${id}`, images, tracks: { total: 3 } });
  const { fetchImpl, calls } = fakeFetch(
    json({ items: [p('a', [{ url: 'https://img/a.jpg' }])], next: `${BASE}/me/playlists?offset=50&limit=50` }),
    json({ items: [p('b')], next: null }),
  );
  const lists = await client(fetchImpl).getMyPlaylists();
  assert.deepEqual(lists, [
    { id: 'a', name: 'Na', uri: 'spotify:playlist:a', imageUrl: 'https://img/a.jpg', trackTotal: 3 },
    { id: 'b', name: 'Nb', uri: 'spotify:playlist:b', imageUrl: null, trackTotal: 3 },
  ]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], `${BASE}/me/playlists?limit=50`);
  assert.equal(calls[1][0], `${BASE}/me/playlists?offset=50&limit=50`);
  assert.equal(calls[1][1].headers.Authorization, 'Bearer tok-1');
});

test('(е) 404 NO_ACTIVE_DEVICE → SpotifyError с reason и message', async () => {
  const { fetchImpl } = fakeFetch(json(
    { error: { status: 404, message: 'Player command failed: No active device found', reason: 'NO_ACTIVE_DEVICE' } },
    404,
  ));
  await assert.rejects(client(fetchImpl).pause('d1'), (err) => {
    assert.ok(err instanceof SpotifyError);
    assert.equal(err.status, 404);
    assert.equal(err.reason, 'NO_ACTIVE_DEVICE');
    assert.equal(err.message, 'Player command failed: No active device found');
    return true;
  });
});

test('(е2) грешка без reason → reason ""', async () => {
  const { fetchImpl } = fakeFetch(json({ error: { status: 500, message: 'Server error' } }, 500));
  await assert.rejects(client(fetchImpl).getDevices(), (err) => err instanceof SpotifyError && err.status === 500 && err.reason === '');
});

test('(ж) 401 → getAccessToken({forceRefresh:true}) и втори опит с новия токен', async () => {
  const getAccessToken = tokenStub('old', 'new');
  const { fetchImpl, calls } = fakeFetch(
    json({ error: { status: 401, message: 'The access token expired' } }, 401),
    json({ devices: [] }),
  );
  const sp = createSpotify({ getAccessToken, fetchImpl, apiBase: BASE });
  assert.deepEqual(await sp.getDevices(), []);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1].headers.Authorization, 'Bearer old');
  assert.equal(calls[1][1].headers.Authorization, 'Bearer new');
  assert.deepEqual(getAccessToken.seen[1], { forceRefresh: true });
});

test('(ж2) 401 два пъти → хвърля, без трети опит', async () => {
  const unauthorized = () => json({ error: { status: 401, message: 'expired' } }, 401);
  const { fetchImpl, calls } = fakeFetch(unauthorized, unauthorized);
  await assert.rejects(client(fetchImpl).getDevices(), (err) => err instanceof SpotifyError && err.status === 401);
  assert.equal(calls.length, 2);
});

test('(ж3) getAccessToken → null → SpotifyError(401, NOT_LOGGED_IN) без заявка', async () => {
  const { fetchImpl, calls } = fakeFetch();
  const sp = createSpotify({ getAccessToken: async () => null, fetchImpl, apiBase: BASE });
  await assert.rejects(sp.getDevices(), (err) => err instanceof SpotifyError && err.status === 401 && err.reason === 'NOT_LOGGED_IN');
  assert.equal(calls.length, 0);
});

test('(з) 429 с Retry-After:1 → sleepImpl(1000) и втори опит', async () => {
  const slept = [];
  const { fetchImpl, calls } = fakeFetch(
    json({ error: { status: 429, message: 'API rate limit exceeded' } }, 429, { 'Retry-After': '1' }),
    empty(),
  );
  await client(fetchImpl, { sleepImpl: async (ms) => void slept.push(ms) }).next('d1');
  assert.deepEqual(slept, [1000]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0], `${BASE}/me/player/next?device_id=d1`);
  assert.equal(calls[1][1].method, 'POST');
});

test('(и) getPlaylistTrackTotal → fields=tracks.total в query', async () => {
  const { fetchImpl, calls } = fakeFetch(json({ tracks: { total: 42 } }));
  assert.equal(await client(fetchImpl).getPlaylistTrackTotal('PL1'), 42);
  assert.equal(calls[0][0], `${BASE}/playlists/PL1?fields=tracks.total`);
  assert.equal(calls[0][1].method, 'GET');
});

test('останалите команди: transfer, pause, resume (без body), volume', async () => {
  const { fetchImpl, calls } = fakeFetch(empty(), empty(), empty(), empty());
  const sp = client(fetchImpl);
  await sp.transferPlayback('d1');
  await sp.pause('d1');
  await sp.resume('d1');
  await sp.setVolume(40, 'd1');
  assert.equal(calls[0][0], `${BASE}/me/player`);
  assert.equal(calls[0][1].method, 'PUT');
  assert.deepEqual(JSON.parse(calls[0][1].body), { device_ids: ['d1'], play: true });
  assert.equal(calls[1][0], `${BASE}/me/player/pause?device_id=d1`);
  assert.equal(calls[2][0], `${BASE}/me/player/play?device_id=d1`);
  assert.equal(calls[2][1].method, 'PUT');
  assert.equal(calls[2][1].body, undefined);
  assert.equal(calls[2][1].headers['Content-Type'], undefined);
  assert.equal(calls[3][0], `${BASE}/me/player/volume?volume_percent=40&device_id=d1`);
});
