import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadPage, readFile } from './dom.js';

/**
 * Зеленият под: страницата съществува, контейнерите за всеки модул са налице и
 * тестовата сглобка работи. Файлът НЕ се разширява — всеки таск носи свой спек.
 */
const CONTAINERS = ['devices', 'scenes', 'now-playing', 'transport', 'ambience', 'settings', 'toast'];

test('страницата се зарежда, има заглавие и зарежда app.js като модул', () => {
  const document = loadPage();
  assert.ok(document.title.length > 0, 'липсва <title>');
  const script = document.querySelector('script[type="module"]');
  assert.equal(script?.getAttribute('src'), 'src/app.js');
});

test('всеки модул има свой контейнер по id', () => {
  const document = loadPage();
  for (const id of CONTAINERS) {
    assert.ok(document.getElementById(id), `липсва контейнер #${id}`);
  }
});

test('манифестът и иконата са закачени и съществуват', () => {
  const document = loadPage();
  assert.equal(document.querySelector('link[rel="manifest"]')?.getAttribute('href'), 'manifest.webmanifest');
  const manifest = JSON.parse(readFile('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(readFile('assets/icon.svg').includes('<svg'));
});
