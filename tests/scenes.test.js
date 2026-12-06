import assert from 'node:assert/strict';
import { test } from 'node:test';

import { STORAGE_PREFIX } from '../src/config.js';
import { DEFAULT_SCENES, createSceneStore, parsePlaylistRef } from '../src/scenes.js';
import { fakeStorage } from './dom.js';

const KEY = `${STORAGE_PREFIX}scenes`;
const ID = '37i9dQZF1DXcBWIGoYBM5M';
const URI = `spotify:playlist:${ID}`;

test('list() връща 9 дефолтни с празен playlistUri и копия, не DEFAULT_SCENES', () => {
  const store = createSceneStore({ storage: fakeStorage() });
  const list = store.list();
  assert.equal(list.length, 9);
  assert.ok(list.every((s) => s.playlistUri === '' && !s.custom));
  list.forEach((s, i) => assert.notEqual(s, DEFAULT_SCENES[i]));
  list[0].playlistUri = 'x';
  list[0].label = 'x';
  assert.equal(DEFAULT_SCENES[0].playlistUri, '');
  assert.notEqual(DEFAULT_SCENES[0].label, 'x');
  assert.equal(store.list()[0].playlistUri, '');
});

test('parsePlaylistRef приема четирите форми', () => {
  assert.equal(parsePlaylistRef(URI), URI);
  assert.equal(parsePlaylistRef(`https://open.spotify.com/playlist/${ID}`), URI);
  assert.equal(parsePlaylistRef(`https://open.spotify.com/playlist/${ID}?si=abc123&x=1`), URI);
  assert.equal(parsePlaylistRef(`https://open.spotify.com/intl-bg/playlist/${ID}?si=abc`), URI);
  assert.equal(parsePlaylistRef(ID), URI);
  assert.equal(parsePlaylistRef(`  ${ID}\n`), URI);
});

test('parsePlaylistRef отхвърля боклук', () => {
  for (const bad of ['', '   ', null, undefined, 42, 'hello', ID.slice(1), `${ID}x`, 'spotify:track:' + ID,
    'spotify:playlist:short', 'https://open.spotify.com/track/' + ID, 'https://example.com/playlist/' + ID]) {
    assert.equal(parsePlaylistRef(bad), null, String(bad));
  }
});

test('setPlaylist се пази и се чете от нов store върху същия storage', () => {
  const storage = fakeStorage();
  createSceneStore({ storage }).setPlaylist('boss', URI);
  const again = createSceneStore({ storage });
  assert.equal(again.get('boss').playlistUri, URI);
  assert.equal(again.list().find((s) => s.id === 'boss').playlistUri, URI);
  assert.equal(again.get('tavern').playlistUri, '');
  assert.deepEqual(JSON.parse(storage.getItem(KEY)).overrides, { boss: { playlistUri: URI } });
});

test('setPlaylist на непозната сцена хвърля', () => {
  const store = createSceneStore({ storage: fakeStorage() });
  assert.throws(() => store.setPlaylist('nope', URI));
});

test('setPlaylist(null) и \'\' развързват', () => {
  const storage = fakeStorage();
  const store = createSceneStore({ storage });
  store.setPlaylist('camp', URI);
  store.setPlaylist('camp', null);
  assert.equal(createSceneStore({ storage }).get('camp').playlistUri, '');
  store.setPlaylist('camp', URI);
  store.setPlaylist('camp', '');
  assert.equal(createSceneStore({ storage }).get('camp').playlistUri, '');
});

test('addScene генерира уникални id-та, custom: true и се пази', () => {
  const storage = fakeStorage();
  const store = createSceneStore({ storage });
  const a = store.addScene({ label: '  Пазар ', icon: '🛒' });
  const b = store.addScene({ label: 'Пазар', icon: '🛒' });
  assert.match(a.id, /^custom-/);
  assert.notEqual(a.id, b.id);
  assert.equal(a.custom, true);
  assert.equal(a.label, 'Пазар');
  assert.equal(a.playlistUri, '');
  assert.equal(store.addScene({ label: 'x' }).icon, '🎵');
  assert.equal(store.addScene({ label: 'y', icon: '' }).icon, '🎵');

  const again = createSceneStore({ storage });
  assert.equal(again.list().length, 9 + 4);
  assert.deepEqual(again.get(a.id), a);
  again.setPlaylist(a.id, URI);
  assert.equal(createSceneStore({ storage }).get(a.id).playlistUri, URI);
});

test('addScene с празен label хвърля', () => {
  const store = createSceneStore({ storage: fakeStorage() });
  assert.throws(() => store.addScene({ label: '   ', icon: '🛒' }));
  assert.throws(() => store.addScene({ label: '' }));
  assert.throws(() => store.addScene({}));
  assert.equal(store.list().length, 9);
});

test('removeScene: дефолтна/непозната хвърля; потребителска се маха с override-а', () => {
  const storage = fakeStorage();
  const store = createSceneStore({ storage });
  assert.throws(() => store.removeScene('tavern'));
  assert.throws(() => store.removeScene('nope'));
  const s = store.addScene({ label: 'Пазар' });
  store.setPlaylist(s.id, URI);
  store.removeScene(s.id);
  assert.equal(store.get(s.id), undefined);
  const stored = JSON.parse(storage.getItem(KEY));
  assert.deepEqual(stored.custom, []);
  assert.equal(stored.overrides[s.id], undefined);
  assert.equal(createSceneStore({ storage }).list().length, 9);
});

test('reset() чисти ключа, вкл. потребителските сцени', () => {
  const storage = fakeStorage();
  const store = createSceneStore({ storage });
  store.setPlaylist('boss', URI);
  store.addScene({ label: 'Пазар' });
  store.reset();
  assert.equal(storage.getItem(KEY), null);
  assert.equal(store.list().length, 9);
  assert.equal(store.get('boss').playlistUri, '');
});

test('storage, който хвърля → list() пак работи (в паметта за сесията)', () => {
  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  const store = createSceneStore({ storage: broken });
  assert.equal(store.list().length, 9);
  store.setPlaylist('boss', URI);
  assert.equal(store.get('boss').playlistUri, URI);
  const s = store.addScene({ label: 'Пазар' });
  assert.equal(store.list().length, 10);
  store.removeScene(s.id);
  store.reset();
  assert.equal(store.list().length, 9);
});

test('повреден JSON в storage не чупи list()', () => {
  const store = createSceneStore({ storage: fakeStorage({ [KEY]: '{not json' }) });
  assert.equal(store.list().length, 9);
});
