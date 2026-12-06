import { test } from 'node:test';
import assert from 'node:assert/strict';

import { blankWindow } from './dom.js';
import { renderSettings } from '../src/settings-panel.js';

const SCENES = [
  { id: 'tavern', label: 'Кръчма', icon: '🍺', playlistUri: 'spotify:playlist:A' },
  { id: 'travel', label: 'Пътуване', icon: '🧭', playlistUri: 'spotify:playlist:LINK' },
  { id: 'mine', label: 'Моя', icon: '⭐', playlistUri: '', custom: true },
];
const PLAYLISTS = [
  { id: 'A', name: 'Плейлист А', uri: 'spotify:playlist:A' },
  { id: 'B', name: 'Плейлист Б', uri: 'spotify:playlist:B' },
];

function setup(overrides = {}) {
  const window = blankWindow();
  const dialog = window.document.createElement('dialog');
  window.document.body.append(dialog);
  const calls = [];
  const rec = (name) => (...args) => calls.push([name, ...args]);
  const props = {
    scenes: SCENES,
    playlists: PLAYLISTS,
    onAssign: rec('assign'),
    onAddScene: rec('add'),
    onRemoveScene: rec('remove'),
    onReset: rec('reset'),
    onLogout: rec('logout'),
    onClose: rec('close'),
    ...overrides,
  };
  const q = (id) => dialog.querySelector(`[data-testid="${id}"]`);
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  return { window, dialog, calls, props, q, fire };
}

test('ред за всяка сцена с option-и и selected', () => {
  const { dialog, props, q } = setup();
  renderSettings(dialog, props);
  assert.equal(dialog.querySelector('h2').textContent, 'Настройки');
  assert.equal(dialog.querySelectorAll('.settings__list > li').length, 3);
  const sel = q('assign-tavern');
  const opts = [...sel.options];
  assert.deepEqual(opts.map((o) => o.value), ['', 'spotify:playlist:A', 'spotify:playlist:B']);
  assert.equal(opts[0].textContent, '— няма —');
  assert.equal(opts[1].textContent, 'Плейлист А');
  assert.equal(sel.value, 'spotify:playlist:A');
  assert.equal(q('assign-mine').value, '');
  assert.equal(q('paste-tavern').placeholder, '…или пусни линк/URI');
});

test('непознат uri → option „(линк)" селектирана', () => {
  const { dialog, props, q } = setup();
  renderSettings(dialog, props);
  const sel = q('assign-travel');
  const link = [...sel.options].find((o) => o.value === 'spotify:playlist:LINK');
  assert.ok(link);
  assert.equal(link.textContent, '(линк)');
  assert.equal(sel.value, 'spotify:playlist:LINK');
});

test('change на select → onAssign(id, uri) и \'\' → null', () => {
  const { dialog, props, calls, q, fire } = setup();
  renderSettings(dialog, props);
  const sel = q('assign-tavern');
  sel.value = 'spotify:playlist:B';
  fire(sel, 'change');
  sel.value = '';
  fire(sel, 'change');
  assert.deepEqual(calls, [
    ['assign', 'tavern', 'spotify:playlist:B'],
    ['assign', 'tavern', null],
  ]);
});

test('change на input → onAssign(id, текст) и полето се чисти', () => {
  const { dialog, props, calls, q, fire } = setup();
  renderSettings(dialog, props);
  const input = q('paste-mine');
  input.value = 'https://open.spotify.com/playlist/XYZ';
  fire(input, 'change');
  assert.deepEqual(calls, [['assign', 'mine', 'https://open.spotify.com/playlist/XYZ']]);
  assert.equal(input.value, '');
});

test('бутоните reset / logout / close викат callback-ите си', () => {
  const { dialog, props, calls, q } = setup();
  renderSettings(dialog, props);
  q('settings-reset').click();
  q('settings-logout').click();
  q('settings-close').click();
  assert.deepEqual(calls, [['reset'], ['logout'], ['close']]);
});

test('двоен рендер → един listener и без дублиране', () => {
  const { dialog, props, calls, q, fire } = setup();
  renderSettings(dialog, props);
  renderSettings(dialog, props);
  assert.equal(dialog.querySelectorAll('.settings__list > li').length, 3);
  q('settings-close').click();
  const sel = q('assign-tavern');
  sel.value = 'spotify:playlist:B';
  fire(sel, 'change');
  assert.equal(calls.filter((c) => c[0] === 'close').length, 1);
  assert.equal(calls.filter((c) => c[0] === 'assign').length, 1);
});

test('повторен рендер ползва последните props', () => {
  const { dialog, props, calls, q } = setup();
  renderSettings(dialog, props);
  renderSettings(dialog, { ...props, onClose: () => calls.push(['close2']) });
  q('settings-close').click();
  assert.deepEqual(calls, [['close2']]);
});

test('remove бутон само при custom сцени и вика onRemoveScene(id)', () => {
  const { dialog, props, calls, q } = setup();
  renderSettings(dialog, props);
  assert.equal(q('remove-tavern'), null);
  assert.equal(q('remove-travel'), null);
  assert.equal(q('remove-mine').textContent, '✕');
  q('remove-mine').click();
  assert.deepEqual(calls, [['remove', 'mine']]);
});

test('формата „Нова сцена": празно име не вика, с име вика и чисти', () => {
  const { dialog, props, calls, q } = setup();
  renderSettings(dialog, props);
  assert.ok(dialog.querySelector('form.settings__new'));
  const label = q('new-scene-label');
  const icon = q('new-scene-icon');
  assert.equal(label.maxLength, 24);
  assert.equal(icon.maxLength, 4);
  label.value = '   ';
  icon.value = '🔥';
  q('new-scene-add').click();
  assert.deepEqual(calls, []);
  label.value = 'Пещера';
  q('new-scene-add').click();
  assert.deepEqual(calls, [['add', { label: 'Пещера', icon: '🔥' }]]);
  assert.equal(label.value, '');
  assert.equal(icon.value, '');
});
