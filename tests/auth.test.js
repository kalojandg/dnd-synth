import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createAuth } from '../src/auth.js';
import { ACCOUNTS_BASE, STORAGE_PREFIX } from '../src/config.js';
import { fakeStorage } from './dom.js';

const CLIENT = 'client-123';
const SCOPES = ['user-read-playback-state', 'playlist-read-private'];
const REDIRECT = 'https://kalojandg.github.io/dnd-synth/';
const AUTH_KEY = STORAGE_PREFIX + 'auth';
const PKCE_KEY = STORAGE_PREFIX + 'pkce';
const NOW = 1_700_000_000_000;

/** Фалшив fetch: записва заявките, връща подадените отговори по ред. */
function fakeFetch(responses = []) {
  const calls = [];
  const queue = [...responses];
  const impl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method, headers: init.headers || {}, body: init.body });
    const r = queue.shift() || { status: 500, body: {} };
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => r.body,
      text: async () => JSON.stringify(r.body),
    };
  };
  impl.calls = calls;
  return impl;
}

function fakeLocation(search = '') {
  const loc = { search, assigned: [], assign(url) { loc.assigned.push(String(url)); } };
  return loc;
}

function fakeHistory() {
  const h = { calls: [], replaceState(...args) { h.calls.push(args); } };
  return h;
}

function setup({ search = '', responses = [], initial = {}, now = NOW } = {}) {
  const storage = fakeStorage(initial);
  const fetchImpl = fakeFetch(responses);
  const locationImpl = fakeLocation(search);
  const historyImpl = fakeHistory();
  const auth = createAuth({
    clientId: CLIENT,
    scopes: SCOPES,
    redirectUri: REDIRECT,
    storage,
    fetchImpl,
    cryptoImpl: globalThis.crypto,
    locationImpl,
    historyImpl,
    now: () => now,
  });
  return { auth, storage, fetchImpl, locationImpl, historyImpl };
}

function base64url(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function contentType(headers) {
  const h = headers instanceof Headers ? Object.fromEntries(headers) : headers;
  const key = Object.keys(h).find((k) => k.toLowerCase() === 'content-type');
  return key ? h[key] : undefined;
}

function session(overrides = {}) {
  return JSON.stringify({ access_token: 'acc-old', refresh_token: 'ref-old', expires_at: NOW + 3600_000, ...overrides });
}

test('(а) login() записва pkce и пренасочва към /authorize с всички параметри', async () => {
  const { auth, storage, locationImpl, fetchImpl } = setup();
  await auth.login();

  const pkce = JSON.parse(storage.getItem(PKCE_KEY));
  assert.match(pkce.verifier, /^[A-Za-z0-9\-._~]{64}$/);
  assert.match(pkce.state, /^[0-9a-f]{16}$/);

  assert.equal(locationImpl.assigned.length, 1);
  const url = new URL(locationImpl.assigned[0]);
  assert.equal(url.origin + url.pathname, ACCOUNTS_BASE + '/authorize');
  const p = url.searchParams;
  assert.equal(p.get('client_id'), CLIENT);
  assert.equal(p.get('response_type'), 'code');
  assert.equal(p.get('redirect_uri'), REDIRECT);
  assert.equal(p.get('scope'), SCOPES.join(' '));
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.equal(p.get('state'), pkce.state);

  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(pkce.verifier));
  const expected = base64url(new Uint8Array(digest));
  assert.equal(p.get('code_challenge'), expected);
  assert.ok(!p.get('code_challenge').includes('='));
  assert.equal(fetchImpl.calls.length, 0);
});

test('(а) два login-а дават различни verifier/state', async () => {
  const a = setup();
  const b = setup();
  await a.auth.login();
  await b.auth.login();
  const pa = JSON.parse(a.storage.getItem(PKCE_KEY));
  const pb = JSON.parse(b.storage.getItem(PKCE_KEY));
  assert.notEqual(pa.verifier, pb.verifier);
  assert.notEqual(pa.state, pb.state);
});

test('(б) handleRedirect без code → false, без заявка', async () => {
  const { auth, fetchImpl, historyImpl } = setup({ search: '' });
  assert.equal(await auth.handleRedirect(), false);
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(historyImpl.calls.length, 0);
});

test('(в) handleRedirect с code и съвпадащ state → разменя, пази сесията, чисти адреса', async () => {
  const { auth, storage, fetchImpl, historyImpl } = setup({
    search: '?code=the-code&state=abcdef0123456789',
    initial: { [PKCE_KEY]: JSON.stringify({ verifier: 'v'.repeat(64), state: 'abcdef0123456789' }) },
    responses: [{ status: 200, body: { access_token: 'acc-1', token_type: 'Bearer', expires_in: 3600, refresh_token: 'ref-1', scope: 'x' } }],
  });

  assert.equal(await auth.handleRedirect(), true);

  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, ACCOUNTS_BASE + '/api/token');
  assert.equal(call.method, 'POST');
  assert.equal(contentType(call.headers), 'application/x-www-form-urlencoded');
  const body = new URLSearchParams(String(call.body));
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'the-code');
  assert.equal(body.get('redirect_uri'), REDIRECT);
  assert.equal(body.get('client_id'), CLIENT);
  assert.equal(body.get('code_verifier'), 'v'.repeat(64));

  assert.deepEqual(JSON.parse(storage.getItem(AUTH_KEY)), {
    access_token: 'acc-1',
    refresh_token: 'ref-1',
    expires_at: NOW + 3600 * 1000,
  });
  assert.equal(storage.getItem(PKCE_KEY), null);
  assert.deepEqual(historyImpl.calls, [[null, '', REDIRECT]]);
  assert.equal(auth.isLoggedIn(), true);
});

test('(г) handleRedirect с грешен state → хвърля, без заявка', async () => {
  const { auth, fetchImpl, storage } = setup({
    search: '?code=the-code&state=evil',
    initial: { [PKCE_KEY]: JSON.stringify({ verifier: 'v'.repeat(64), state: 'abcdef0123456789' }) },
  });
  await assert.rejects(() => auth.handleRedirect(), Error);
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(storage.getItem(AUTH_KEY), null);
});

test('(г) handleRedirect без записан pkce → хвърля', async () => {
  const { auth, fetchImpl } = setup({ search: '?code=the-code&state=abc' });
  await assert.rejects(() => auth.handleRedirect(), Error);
  assert.equal(fetchImpl.calls.length, 0);
});

test('(д) getAccessToken без сесия → null, без заявка', async () => {
  const { auth, fetchImpl } = setup();
  assert.equal(await auth.getAccessToken(), null);
  assert.equal(auth.isLoggedIn(), false);
  assert.equal(fetchImpl.calls.length, 0);
});

test('(д) getAccessToken при валиден токен → без заявка', async () => {
  const { auth, fetchImpl } = setup({ initial: { [AUTH_KEY]: session() } });
  assert.equal(await auth.getAccessToken(), 'acc-old');
  assert.equal(fetchImpl.calls.length, 0);
});

test('(д) getAccessToken при изтичащ токен → refresh, новият refresh_token е записан', async () => {
  const { auth, fetchImpl, storage } = setup({
    initial: { [AUTH_KEY]: session({ expires_at: NOW + 30_000 }) },
    responses: [{ status: 200, body: { access_token: 'acc-new', expires_in: 3600, refresh_token: 'ref-new' } }],
  });
  assert.equal(await auth.getAccessToken(), 'acc-new');

  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, ACCOUNTS_BASE + '/api/token');
  assert.equal(call.method, 'POST');
  assert.equal(contentType(call.headers), 'application/x-www-form-urlencoded');
  const body = new URLSearchParams(String(call.body));
  assert.equal(body.get('grant_type'), 'refresh_token');
  assert.equal(body.get('refresh_token'), 'ref-old');
  assert.equal(body.get('client_id'), CLIENT);

  assert.deepEqual(JSON.parse(storage.getItem(AUTH_KEY)), {
    access_token: 'acc-new',
    refresh_token: 'ref-new',
    expires_at: NOW + 3600 * 1000,
  });
});

test('(д) refresh без нов refresh_token → остава старият', async () => {
  const { auth, storage } = setup({
    initial: { [AUTH_KEY]: session({ expires_at: NOW - 1000 }) },
    responses: [{ status: 200, body: { access_token: 'acc-new', expires_in: 3600 } }],
  });
  assert.equal(await auth.getAccessToken(), 'acc-new');
  assert.equal(JSON.parse(storage.getItem(AUTH_KEY)).refresh_token, 'ref-old');
});

test('(д) forceRefresh обновява дори валиден токен', async () => {
  const { auth, fetchImpl } = setup({
    initial: { [AUTH_KEY]: session() },
    responses: [{ status: 200, body: { access_token: 'acc-forced', expires_in: 3600, refresh_token: 'ref-2' } }],
  });
  assert.equal(await auth.getAccessToken({ forceRefresh: true }), 'acc-forced');
  assert.equal(fetchImpl.calls.length, 1);
});

test('(д) refresh отговаря 400 → null и storage е чист', async () => {
  const { auth, storage } = setup({
    initial: { [AUTH_KEY]: session({ expires_at: NOW + 10_000 }), [PKCE_KEY]: '{"verifier":"x","state":"y"}' },
    responses: [{ status: 400, body: { error: 'invalid_grant', error_description: 'Refresh token revoked' } }],
  });
  assert.equal(await auth.getAccessToken(), null);
  assert.equal(storage.getItem(AUTH_KEY), null);
  assert.equal(storage.getItem(PKCE_KEY), null);
  assert.equal(auth.isLoggedIn(), false);
});

test('(е) logout чисти auth и pkce', () => {
  const { auth, storage } = setup({
    initial: { [AUTH_KEY]: session(), [PKCE_KEY]: '{"verifier":"x","state":"y"}' },
  });
  assert.equal(auth.isLoggedIn(), true);
  auth.logout();
  assert.equal(storage.getItem(AUTH_KEY), null);
  assert.equal(storage.getItem(PKCE_KEY), null);
  assert.equal(auth.isLoggedIn(), false);
});

test('счупен storage = „не си влязъл"', async () => {
  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  const auth = createAuth({
    clientId: CLIENT, scopes: SCOPES, redirectUri: REDIRECT, storage: broken,
    fetchImpl: fakeFetch(), cryptoImpl: globalThis.crypto, locationImpl: fakeLocation(), historyImpl: fakeHistory(),
  });
  assert.equal(auth.isLoggedIn(), false);
  assert.equal(await auth.getAccessToken(), null);
  assert.doesNotThrow(() => auth.logout());

  const corrupt = setup({ initial: { [AUTH_KEY]: '{not json' } });
  assert.equal(corrupt.auth.isLoggedIn(), false);
  assert.equal(await corrupt.auth.getAccessToken(), null);
});

test('(д) refresh отговаря 429 → временна грешка, сесията остава', async () => {
  const { auth, storage } = setup({
    initial: { [AUTH_KEY]: session({ expires_at: NOW + 10_000 }) },
    responses: [{ status: 429, body: { error: 'rate_limited' } }],
  });
  await assert.rejects(auth.getAccessToken(), /429/);
  assert.notEqual(storage.getItem(AUTH_KEY), null);
  assert.equal(auth.isLoggedIn(), true);
});
