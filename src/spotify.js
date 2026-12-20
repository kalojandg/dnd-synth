/**
 * Тънък клиент към Spotify Web API (само нужното за масата). Собственик: таск „spotify".
 * ДОГОВОР:
 *
 *   createSpotify({ getAccessToken, fetchImpl, apiBase })
 *     → {
 *         getDevices():                                   Promise<Device[]>
 *         transferPlayback(deviceId, { play = true }):    Promise<void>
 *         setShuffle(on, deviceId):                       Promise<void>
 *         playContext({ contextUri, deviceId, offsetPosition }): Promise<void>
 *         pause(deviceId):                                Promise<void>
 *         resume(deviceId):                               Promise<void>
 *         next(deviceId):                                 Promise<void>
 *         setVolume(percent, deviceId):                   Promise<void>
 *         getPlaybackState():                             Promise<PlaybackState|null>   (204 → null)
 *         getMyPlaylists():                               Promise<Playlist[]>           (ВСИЧКИ страници)
 *         getPlaylistTrackTotal(playlistId):              Promise<number>
 *       }
 *
 *   Device        = { id, name, type, isActive, volumePercent }
 *   Playlist      = { id, name, uri, imageUrl|null, trackTotal }
 *   PlaybackState = { isPlaying, progressMs, durationMs, track: { name, artists: string[], albumArt|null },
 *                     contextUri|null, deviceId|null, volumePercent|null,
 *                     deviceName|null, deviceType|null }
 *
 * Грешки: хвърля SpotifyError { status, reason, message }; reason = body.error.reason, ако има
 * (NO_ACTIVE_DEVICE, PREMIUM_REQUIRED), иначе ''. 401 → ЕДИН повторен опит след
 * getAccessToken({ forceRefresh: true }). 429 → изчаква Retry-After секунди и повтаря ВЕДНЪЖ.
 */
import { API_BASE } from './config.js';

export class SpotifyError extends Error {
  constructor(status, reason, message) {
    super(message || `Spotify ${status} ${reason}`.trim());
    this.name = 'SpotifyError';
    this.status = status;
    this.reason = reason ?? '';
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Сглобява URL: относителен път → apiBase + path; абсолютен (напр. `next`) се ползва както е. */
function buildUrl(apiBase, path, query) {
  const url = new URL(/^https?:\/\//.test(path) ? path : apiBase + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function readBody(res) {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const mapDevice = (d) => ({
  id: d.id,
  name: d.name,
  type: d.type,
  isActive: d.is_active,
  volumePercent: d.volume_percent,
});

const mapPlaylist = (p) => ({
  id: p.id,
  name: p.name,
  uri: p.uri,
  imageUrl: p.images?.[0]?.url ?? null,
  trackTotal: p.tracks?.total,
});

function mapPlaybackState(s) {
  const item = s.item;
  return {
    isPlaying: s.is_playing,
    progressMs: s.progress_ms,
    durationMs: item?.duration_ms ?? null,
    track: item
      ? {
          name: item.name,
          artists: (item.artists ?? []).map((a) => a.name),
          albumArt: item.album?.images?.[0]?.url ?? null,
        }
      : null,
    contextUri: s.context?.uri ?? null,
    deviceId: s.device?.id ?? null,
    volumePercent: s.device?.volume_percent ?? null,
    deviceName: s.device?.name ?? null,
    deviceType: s.device?.type ?? null,
  };
}

/**
 * @param {object} options
 * @param {(opts?: { forceRefresh?: boolean }) => Promise<string|null>} options.getAccessToken
 * @param {typeof fetch} [options.fetchImpl]
 * @param {string} [options.apiBase]
 * @param {(ms: number) => Promise<void>} [options.sleepImpl]  адитивна: изчакването при 429
 */
export function createSpotify({
  getAccessToken,
  fetchImpl = (...args) => globalThis.fetch(...args),
  apiBase = API_BASE,
  sleepImpl = defaultSleep,
} = {}) {
  async function request(method, path, { query, body } = {}) {
    const url = buildUrl(apiBase, path, query);
    let forceRefresh = false;
    let retriedAuth = false;
    let retriedRate = false;

    for (;;) {
      const token = await getAccessToken(forceRefresh ? { forceRefresh: true } : undefined);
      if (!token) throw new SpotifyError(401, 'NOT_LOGGED_IN', 'Не си влязъл в Spotify');

      const headers = { Authorization: `Bearer ${token}` };
      const init = { method, headers };
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }

      const res = await fetchImpl(url, init);

      if (res.status === 401 && !retriedAuth) {
        retriedAuth = true;
        forceRefresh = true;
        continue;
      }
      if (res.status === 429 && !retriedRate) {
        retriedRate = true;
        forceRefresh = false;
        const seconds = Number(res.headers.get('Retry-After'));
        await sleepImpl((Number.isFinite(seconds) && seconds > 0 ? seconds : 1) * 1000);
        continue;
      }
      if (res.status === 204 || res.status === 202) return undefined;

      const data = await readBody(res);
      if (res.ok) return data;
      throw new SpotifyError(res.status, data?.error?.reason ?? '', data?.error?.message);
    }
  }

  const withDevice = (deviceId, query = {}) => (deviceId ? { ...query, device_id: deviceId } : query);

  return {
    async getDevices() {
      const data = await request('GET', '/me/player/devices');
      return (data?.devices ?? []).map(mapDevice);
    },

    async transferPlayback(deviceId, { play = true } = {}) {
      await request('PUT', '/me/player', { body: { device_ids: [deviceId], play } });
    },

    async setShuffle(on, deviceId) {
      await request('PUT', '/me/player/shuffle', { query: withDevice(deviceId, { state: Boolean(on) }) });
    },

    async playContext({ contextUri, deviceId, offsetPosition }) {
      const body = { context_uri: contextUri };
      if (offsetPosition !== undefined && offsetPosition !== null) body.offset = { position: offsetPosition };
      await request('PUT', '/me/player/play', { query: withDevice(deviceId), body });
    },

    async pause(deviceId) {
      await request('PUT', '/me/player/pause', { query: withDevice(deviceId) });
    },

    async resume(deviceId) {
      await request('PUT', '/me/player/play', { query: withDevice(deviceId) });
    },

    async next(deviceId) {
      await request('POST', '/me/player/next', { query: withDevice(deviceId) });
    },

    async setVolume(percent, deviceId) {
      await request('PUT', '/me/player/volume', {
        query: withDevice(deviceId, { volume_percent: Math.round(percent) }),
      });
    },

    async getPlaybackState() {
      const data = await request('GET', '/me/player');
      return data ? mapPlaybackState(data) : null;
    },

    async getMyPlaylists() {
      const all = [];
      let page = await request('GET', '/me/playlists', { query: { limit: 50 } });
      for (;;) {
        all.push(...(page?.items ?? []).filter(Boolean).map(mapPlaylist));
        if (!page?.next) return all;
        page = await request('GET', page.next);
      }
    },

    async getPlaylistTrackTotal(playlistId) {
      const data = await request('GET', `/playlists/${encodeURIComponent(playlistId)}`, {
        query: { fields: 'tracks.total' },
      });
      return data?.tracks?.total ?? 0;
    },
  };
}
