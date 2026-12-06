import { test } from 'node:test';
import assert from 'node:assert/strict';

import { blankWindow } from './dom.js';
import { renderAmbience } from '../src/ambience-panel.js';
import { LAYERS } from '../src/ambience-engine.js';

function setup() {
  const window = blankWindow();
  const container = window.document.createElement('section');
  window.document.body.append(container);
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const input = (el, value) => {
    el.value = String(value);
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  return { container, click, input };
}

const props = (over = {}) => ({
  layers: LAYERS, levels: {}, running: false, onLevel() {}, onToggle() {}, ...over,
});
const toggle = (c) => c.querySelector('[data-testid="ambience-toggle"]');
const slider = (c, id) => c.querySelector(`[data-testid="ambience-${id}"]`);

test('toggle: текст и aria-pressed според running', () => {
  const { container } = setup();
  renderAmbience(container, props({ running: false }));
  assert.equal(toggle(container).textContent, 'Атмосфера: изкл');
  assert.equal(toggle(container).getAttribute('aria-pressed'), 'false');
  assert.equal(toggle(container).type, 'button');
  assert.equal(toggle(container).className, 'ambience__toggle');
  renderAmbience(container, props({ running: true }));
  assert.equal(toggle(container).textContent, 'Атмосфера: вкл');
  assert.equal(toggle(container).getAttribute('aria-pressed'), 'true');
});

test('range per слой със стойност; липсващ level → 0', () => {
  const { container } = setup();
  renderAmbience(container, props({ levels: { rain: 0.42, wind: 1 } }));
  const labels = container.querySelectorAll('.ambience__layers > label.ambience__layer');
  assert.equal(labels.length, LAYERS.length);
  LAYERS.forEach((l, i) => assert.equal(labels[i].querySelector('span').textContent, l.label));
  const r = slider(container, 'rain');
  assert.equal(r.type, 'range');
  assert.equal(r.min, '0');
  assert.equal(r.max, '100');
  assert.equal(r.step, '1');
  assert.equal(r.value, '42');
  assert.equal(slider(container, 'wind').value, '100');
  assert.equal(slider(container, 'fire').value, '0');
  assert.equal(slider(container, 'drone').value, '0');
});

test('input на range → onLevel(id, value/100)', () => {
  const { container, input } = setup();
  const calls = [];
  renderAmbience(container, props({ onLevel: (id, v) => calls.push([id, v]) }));
  input(slider(container, 'rain'), 42);
  assert.deepEqual(calls, [['rain', 0.42]]);
});

test('клик на toggle → onToggle()', () => {
  const { container, click } = setup();
  let n = 0;
  renderAmbience(container, props({ onToggle: () => n++ }));
  click(toggle(container));
  assert.equal(n, 1);
});

test('двоен рендер → един listener и без дублиране', () => {
  const { container, click, input } = setup();
  let toggles = 0;
  const levels = [];
  const p = props({ onToggle: () => toggles++, onLevel: (id, v) => levels.push([id, v]) });
  renderAmbience(container, p);
  renderAmbience(container, p);
  assert.equal(container.querySelectorAll('button').length, 1);
  assert.equal(container.querySelectorAll('input').length, LAYERS.length);
  click(toggle(container));
  input(slider(container, 'fire'), 7);
  assert.equal(toggles, 1);
  assert.deepEqual(levels, [['fire', 0.07]]);
});
