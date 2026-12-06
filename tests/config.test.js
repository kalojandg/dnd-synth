import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLIENT_ID, SCOPES, STORAGE_PREFIX, redirectUri } from '../src/config.js';

test('client id е наличен (32 знака)', () => {
  assert.match(CLIENT_ID, /^[0-9a-f]{32}$/);
});

test('scope-овете покриват плейбек и четене на плейлисти', () => {
  for (const s of ['user-modify-playback-state', 'user-read-playback-state', 'playlist-read-private']) {
    assert.ok(SCOPES.includes(s), `липсва scope ${s}`);
  }
  assert.ok(STORAGE_PREFIX.endsWith('.'));
});

test('redirectUri нормализира адреса до регистрираните стойности', () => {
  const at = (origin, pathname) => redirectUri({ origin, pathname });
  assert.equal(at('https://kalojandg.github.io', '/dnd-synth/'), 'https://kalojandg.github.io/dnd-synth/');
  assert.equal(at('https://kalojandg.github.io', '/dnd-synth/index.html'), 'https://kalojandg.github.io/dnd-synth/');
  assert.equal(at('https://kalojandg.github.io', '/dnd-synth'), 'https://kalojandg.github.io/dnd-synth/');
  assert.equal(at('http://127.0.0.1:45276', '/'), 'http://127.0.0.1:45276/');
  assert.equal(at('http://127.0.0.1:45276', '/index.html'), 'http://127.0.0.1:45276/');
});
