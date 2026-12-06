import { test } from 'node:test';
import assert from 'node:assert/strict';

import { blankWindow } from './dom.js';
import { renderSceneGrid } from '../src/scene-grid.js';
import { DEFAULT_SCENES } from '../src/scenes.js';

function setup() {
  const window = blankWindow();
  const container = window.document.createElement('section');
  window.document.body.append(container);
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return { window, container, click };
}

const buttons = (c) => [...c.querySelectorAll('button')];

test('рисува 9 бутона с data-scene, data-testid и текст', () => {
  const { container } = setup();
  renderSceneGrid(container, { scenes: DEFAULT_SCENES, activeId: null, busyId: null, onSelect() {} });
  const btns = buttons(container);
  assert.equal(btns.length, 9);
  btns.forEach((b, i) => {
    const s = DEFAULT_SCENES[i];
    assert.equal(b.className.split(' ').includes('scene'), true);
    assert.equal(b.type, 'button');
    assert.equal(b.dataset.scene, s.id);
    assert.equal(b.getAttribute('data-testid'), `scene-${s.id}`);
    assert.equal(b.querySelector('.scene__icon').textContent, s.icon);
    assert.equal(b.querySelector('.scene__label').textContent, s.label);
  });
});

test('aria-pressed="true" само на activeId', () => {
  const { container } = setup();
  renderSceneGrid(container, { scenes: DEFAULT_SCENES, activeId: 'boss', busyId: null, onSelect() {} });
  for (const b of buttons(container)) {
    assert.equal(b.getAttribute('aria-pressed'), b.dataset.scene === 'boss' ? 'true' : 'false');
  }
});

test('scene--busy на busyId и scene--unmapped при празен playlistUri', () => {
  const { container } = setup();
  const scenes = DEFAULT_SCENES.map((s) => (s.id === 'camp' ? { ...s, playlistUri: 'spotify:playlist:abc' } : s));
  renderSceneGrid(container, { scenes, activeId: null, busyId: 'combat', onSelect() {} });
  const by = (id) => container.querySelector(`[data-scene="${id}"]`);
  assert.ok(by('combat').classList.contains('scene--busy'));
  assert.ok(!by('boss').classList.contains('scene--busy'));
  assert.ok(by('boss').classList.contains('scene--unmapped'));
  assert.ok(!by('camp').classList.contains('scene--unmapped'));
});

test('клик → onSelect със сцената (обекта)', () => {
  const { container, click } = setup();
  const calls = [];
  renderSceneGrid(container, { scenes: DEFAULT_SCENES, activeId: null, busyId: null, onSelect: (s) => calls.push(s) });
  click(container.querySelector('[data-scene="victory"]'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0], DEFAULT_SCENES.find((s) => s.id === 'victory'));
});

test('повторен рендер: пак 9 бутона и само едно извикване на onSelect', () => {
  const { container, click } = setup();
  let a = 0;
  let b = 0;
  renderSceneGrid(container, { scenes: DEFAULT_SCENES, activeId: null, busyId: null, onSelect: () => a++ });
  renderSceneGrid(container, { scenes: DEFAULT_SCENES, activeId: 'sad', busyId: null, onSelect: () => b++ });
  assert.equal(buttons(container).length, 9);
  click(container.querySelector('[data-scene="tavern"]'));
  assert.equal(a, 0);
  assert.equal(b, 1);
});

test('клик върху span вътре в бутона също работи', () => {
  const { container, click } = setup();
  const calls = [];
  renderSceneGrid(container, { scenes: DEFAULT_SCENES, activeId: null, busyId: null, onSelect: (s) => calls.push(s.id) });
  click(container.querySelector('[data-scene="camp"] .scene__icon'));
  click(container.querySelector('[data-scene="travel"] .scene__label'));
  assert.deepEqual(calls, ['camp', 'travel']);
});
