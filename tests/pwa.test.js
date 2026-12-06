import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { loadPage, readFile } from './dom.js';

/**
 * Инсталируемост: същото, което правят другите апове във флота — манифест с PNG икони
 * 192/512, apple-touch-icon и регистриран service worker, който кешира черупката.
 */
const ROOT = new URL('../', import.meta.url);

function pngSize(relativePath) {
  const bytes = readFileSync(fileURLToPath(new URL(relativePath, ROOT)));
  assert.equal(bytes.toString('latin1', 1, 4), 'PNG', `${relativePath} не е PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test('манифестът носи PNG икони 192 и 512, и те са с реалните размери на диска', () => {
  const manifest = JSON.parse(readFile('manifest.webmanifest'));
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((i) => i.sizes === `${size}x${size}` && i.type === 'image/png');
    assert.ok(icon, `липсва PNG икона ${size}`);
    assert.deepEqual(pngSize(icon.src), { width: size, height: size });
  }
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'), 'липсва maskable икона');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
});

test('страницата регистрира service worker и има apple-touch-icon', () => {
  const document = loadPage();
  const inline = [...document.querySelectorAll('script:not([src])')].map((s) => s.textContent).join('\n');
  assert.match(inline, /serviceWorker\.register\('\.\/sw\.js'\)/);
  assert.equal(document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'), 'assets/icon-192.png');
});

test('sw.js кешира всеки src модул и не пипа чужди домейни', () => {
  const sw = readFile('sw.js');
  const html = readFile('index.html');
  for (const file of ['src/styles.css', 'src/app.js', 'assets/icon-192.png', 'manifest.webmanifest']) {
    assert.ok(sw.includes(`'./${file}'`), `sw.js не кешира ${file}`);
  }
  const moduleSrc = html.match(/<script type="module" src="([^"]+)"/)[1];
  assert.ok(sw.includes(`'./${moduleSrc}'`));
  assert.match(sw, /url\.origin !== self\.location\.origin\) return/);
  assert.match(sw, /skipWaiting\(\)/);
});
