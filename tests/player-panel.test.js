import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blankWindow } from './dom.js';
import { renderDevices, renderNowPlaying, renderTransport } from '../src/player-panel.js';

function setup() {
  const window = blankWindow();
  const container = window.document.createElement('div');
  window.document.body.append(container);
  return { window, container };
}

const DEVICES = [
  { id: 'd1', name: 'Телефон', type: 'Smartphone', isActive: false, volumePercent: 40 },
  { id: 'd2', name: 'Лаптоп', type: 'Computer', isActive: true, volumePercent: 60 },
];

test('renderDevices: рисува select с опции „име · тип“ и избира активното', () => {
  const { container } = setup();
  renderDevices(container, { devices: DEVICES, selectedId: null, onSelect() {}, onRefresh() {} });
  const select = container.querySelector('[data-testid="device-select"]');
  assert.equal(select.options.length, 2);
  assert.equal(select.options[0].textContent, 'Телефон · Smartphone');
  assert.equal(select.value, 'd2');
  renderDevices(container, { devices: DEVICES, selectedId: 'd1', onSelect() {}, onRefresh() {} });
  assert.equal(container.querySelector('[data-testid="device-select"]').value, 'd1');
  assert.ok(container.querySelector('[data-testid="device-refresh"]'));
});

test('renderDevices: change вика onSelect, refresh вика onRefresh', () => {
  const { window, container } = setup();
  const calls = [];
  renderDevices(container, {
    devices: DEVICES, selectedId: 'd2',
    onSelect: (id) => calls.push(['select', id]), onRefresh: () => calls.push(['refresh']),
  });
  const select = container.querySelector('[data-testid="device-select"]');
  select.value = 'd1';
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
  container.querySelector('[data-testid="device-refresh"]').click();
  assert.deepEqual(calls, [['select', 'd1'], ['refresh']]);
});

test('renderDevices: празен списък показва подсказка и бутон за опресняване; двоен рендер = един listener', () => {
  const { container } = setup();
  let refreshes = 0;
  const props = { devices: [], selectedId: null, onSelect() {}, onRefresh: () => refreshes++ };
  renderDevices(container, props);
  renderDevices(container, props);
  assert.match(container.textContent, /Отвори Spotify на някое устройство/);
  assert.equal(container.querySelector('[data-testid="device-select"]'), null);
  container.querySelector('[data-testid="device-refresh"]').click();
  assert.equal(refreshes, 1);
});

test('renderNowPlaying: рисува корицата, заглавието, изпълнителите и прогреса', () => {
  const { container } = setup();
  const state = {
    isPlaying: true, progressMs: 1000, durationMs: 5000, contextUri: null, deviceId: 'd1', volumePercent: 50,
    track: { name: 'Песен', artists: ['А', 'Б'], albumArt: 'https://img/x.jpg' },
  };
  renderNowPlaying(container, { state });
  assert.equal(container.querySelector('[data-testid="np-track"]').textContent, 'Песен');
  assert.equal(container.querySelector('[data-testid="np-artists"]').textContent, 'А, Б');
  assert.equal(container.querySelector('img.np__art').getAttribute('src'), 'https://img/x.jpg');
  const progress = container.querySelector('[data-testid="np-progress"]');
  assert.equal(progress.max, 5000);
  assert.equal(progress.value, 1000);
});

test('renderNowPlaying: null състояние и без корица; повторният рендер подменя съдържанието', () => {
  const { container } = setup();
  renderNowPlaying(container, { state: null });
  assert.equal(container.querySelector('.np__empty').textContent, 'Нищо не свири');
  renderNowPlaying(container, { state: { track: null } });
  assert.equal(container.querySelectorAll('.np__empty').length, 1);
  renderNowPlaying(container, {
    state: { progressMs: 0, durationMs: 10, track: { name: 'T', artists: ['X'], albumArt: null } },
  });
  assert.equal(container.querySelector('.np__art'), null);
  assert.equal(container.querySelector('.np__empty'), null);
  assert.equal(container.querySelectorAll('[data-testid="np-track"]').length, 1);
});

test('renderTransport: бутони, иконка според isPlaying и събития', () => {
  const { window, container } = setup();
  const calls = [];
  const props = {
    isPlaying: true, volume: 30,
    onPlayPause: () => calls.push('pp'), onNext: () => calls.push('next'), onVolume: (v) => calls.push(v),
  };
  renderTransport(container, props);
  renderTransport(container, props);
  assert.equal(container.querySelector('[data-testid="play-pause"]').textContent, '⏸');
  assert.equal(container.querySelector('[data-testid="next"]').textContent, '⏭');
  container.querySelector('[data-testid="play-pause"]').click();
  container.querySelector('[data-testid="next"]').click();
  const volume = container.querySelector('[data-testid="volume"]');
  volume.value = '75';
  volume.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepEqual(calls, ['pp', 'next', 75]);
});

test('renderTransport: ▶ при пауза, volume null → disabled, иначе стойността е зададена', () => {
  const { container } = setup();
  const noop = () => {};
  renderTransport(container, { isPlaying: false, volume: null, onPlayPause: noop, onNext: noop, onVolume: noop });
  assert.equal(container.querySelector('[data-testid="play-pause"]').textContent, '▶');
  assert.equal(container.querySelector('[data-testid="volume"]').disabled, true);
  renderTransport(container, { isPlaying: false, volume: 20, onPlayPause: noop, onNext: noop, onVolume: noop });
  const volume = container.querySelector('[data-testid="volume"]');
  assert.equal(volume.disabled, false);
  assert.equal(volume.value, '20');
});
