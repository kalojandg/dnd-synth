/**
 * Конфигурация. ClientID-то на Spotify приложението е ПУБЛИЧНО по дизайн (PKCE няма secret —
 * то се вижда във всеки authorize URL), затова стои в репото.
 */
export const CLIENT_ID = '77ff3f10c98244d7b003e5a48a890e9b';

export const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'playlist-read-collaborative',
];

export const ACCOUNTS_BASE = 'https://accounts.spotify.com';
export const API_BASE = 'https://api.spotify.com/v1';

/** Префикс на ВСИЧКИ localStorage ключове — виж synth-structure.md «Персистенция». */
export const STORAGE_PREFIX = 'dnd-synth.';

/** Колко често се опреснява „сега свири" (ms). */
export const POLL_INTERVAL_MS = 5000;

/**
 * Redirect URI-то за Spotify = адресът на страницата, нормализиран: без query/hash, без
 * завършващо index.html, винаги със завършваща наклонена черта. ТОЧНО тези стойности
 * трябва да са регистрирани в Spotify Developer Dashboard (съвпадението е дословно):
 *   https://kalojandg.github.io/dnd-synth/
 *   http://127.0.0.1:45276/
 */
export function redirectUri(location) {
  const path = location.pathname.replace(/index\.html$/, '');
  return location.origin + (path.endsWith('/') ? path : path + '/');
}
