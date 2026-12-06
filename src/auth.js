/**
 * Spotify Authorization Code + PKCE, изцяло в браузъра (без secret, без сървър).
 * Собственик: таск „auth". ДОГОВОР (сигнатурите са замразени — консуматорите ги мокват):
 *
 *   createAuth({ clientId, scopes, redirectUri, storage, fetchImpl, cryptoImpl, locationImpl })
 *     → {
 *         login():            Promise<void>    — генерира verifier/state, пази ги, пренасочва към /authorize
 *         handleRedirect():   Promise<boolean> — ако URL-ът носи ?code= (и state съвпада): разменя за токени,
 *                                                чисти query-то от адреса (history.replaceState), връща true
 *         getAccessToken({ forceRefresh } = {}): Promise<string|null>
 *                                              — валиден access token; обновява го през refresh_token,
 *                                                ако изтича до 60 с (или forceRefresh); null = не си влязъл
 *         isLoggedIn():       boolean
 *         logout():           void             — трие сесията от storage
 *       }
 *
 * storage = обект с getItem/setItem/removeItem (localStorage в живота, Map-обвивка в тестовете).
 * Ключове: STORAGE_PREFIX + 'auth' → JSON { access_token, refresh_token, expires_at(ms epoch) }
 *          STORAGE_PREFIX + 'pkce' → JSON { verifier, state } (живее само между login и handleRedirect)
 */
import { ACCOUNTS_BASE, STORAGE_PREFIX } from './config.js';

const AUTH_KEY = STORAGE_PREFIX + 'auth';
const PKCE_KEY = STORAGE_PREFIX + 'pkce';
const VERIFIER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
const VERIFIER_LENGTH = 64;
const STATE_BYTES = 8; // 16 hex знака
const REFRESH_MARGIN_MS = 60_000;

/*
 * Адитивни опции (не чупят договора): historyImpl (по подразбиране globalThis.history) за
 * чистенето на адреса и now (по подразбиране Date.now) за изтичането на токена.
 */
export function createAuth(options) {
  const {
    clientId,
    scopes,
    redirectUri,
    storage,
    fetchImpl,
    cryptoImpl,
    locationImpl,
    historyImpl = globalThis.history,
    now = Date.now,
  } = options;

  let refreshing = null;

  function read(key) {
    try {
      const raw = storage.getItem(key);
      return raw == null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function write(key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      // частен прозорец / пълен storage — сесията просто няма да оцелее
    }
  }

  function remove(key) {
    try {
      storage.removeItem(key);
    } catch {
      // нищо за чистене
    }
  }

  function readSession() {
    const s = read(AUTH_KEY);
    return s && typeof s.access_token === 'string' && typeof s.refresh_token === 'string' ? s : null;
  }

  function randomVerifier() {
    // rejection sampling: без отместване към първите знаци
    const limit = 256 - (256 % VERIFIER_CHARS.length);
    let out = '';
    while (out.length < VERIFIER_LENGTH) {
      const bytes = cryptoImpl.getRandomValues(new Uint8Array(VERIFIER_LENGTH));
      for (const b of bytes) {
        if (b < limit && out.length < VERIFIER_LENGTH) out += VERIFIER_CHARS[b % VERIFIER_CHARS.length];
      }
    }
    return out;
  }

  function randomHex(byteCount) {
    const bytes = cryptoImpl.getRandomValues(new Uint8Array(byteCount));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function sha256(text) {
    const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return new Uint8Array(digest);
  }

  function base64url(bytes) {
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function postToken(params) {
    return fetchImpl(ACCOUNTS_BASE + '/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
  }

  function saveSession(data, previousRefreshToken) {
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || previousRefreshToken,
      expires_at: now() + Number(data.expires_in) * 1000,
    };
    write(AUTH_KEY, session);
    return session;
  }

  async function login() {
    const verifier = randomVerifier();
    const state = randomHex(STATE_BYTES);
    const challenge = base64url(await sha256(verifier));
    write(PKCE_KEY, { verifier, state });
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: scopes.join(' '),
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
    });
    locationImpl.assign(ACCOUNTS_BASE + '/authorize?' + params.toString());
  }

  async function handleRedirect() {
    const query = new URLSearchParams(locationImpl.search || '');
    const code = query.get('code');
    if (!code) return false;

    const pkce = read(PKCE_KEY);
    if (!pkce || !pkce.verifier || !pkce.state || query.get('state') !== pkce.state) {
      throw new Error('Spotify входът не съвпада (state) — опитай отново');
    }

    const res = await postToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: pkce.verifier,
    });
    if (!res.ok) throw new Error(`Spotify отказа входа (${res.status})`);
    const data = await res.json();

    saveSession(data);
    remove(PKCE_KEY);
    historyImpl?.replaceState(null, '', redirectUri);
    return true;
  }

  async function refresh(session) {
    const res = await postToken({
      grant_type: 'refresh_token',
      refresh_token: session.refresh_token,
      client_id: clientId,
    });
    // мъртъв refresh token = 400 invalid_grant / 401; 429, 408 и т.н. са временни → хвърля по-долу
    if (res.status === 400 || res.status === 401) {
      logout();
      return null;
    }
    if (!res.ok) throw new Error(`Spotify не обнови сесията (${res.status})`);
    const data = await res.json();
    return saveSession(data, session.refresh_token).access_token;
  }

  async function getAccessToken({ forceRefresh = false } = {}) {
    const session = readSession();
    if (!session) return null;
    if (!forceRefresh && Number(session.expires_at) - now() > REFRESH_MARGIN_MS) {
      return session.access_token;
    }
    // едновременните викащи споделят една refresh заявка (ротацията убива стария refresh_token)
    if (!refreshing) {
      refreshing = refresh(session).finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  }

  function isLoggedIn() {
    return readSession() !== null;
  }

  function logout() {
    remove(AUTH_KEY);
    remove(PKCE_KEY);
  }

  return { login, handleRedirect, getAccessToken, isLoggedIn, logout };
}
