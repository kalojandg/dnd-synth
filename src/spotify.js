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
 *                     contextUri|null, deviceId|null, volumePercent|null }
 *
 * Грешки: хвърля SpotifyError { status, reason, message }; reason = body.error.reason, ако има
 * (NO_ACTIVE_DEVICE, PREMIUM_REQUIRED), иначе ''. 401 → ЕДИН повторен опит след
 * getAccessToken({ forceRefresh: true }). 429 → изчаква Retry-After секунди и повтаря ВЕДНЪЖ.
 */
export class SpotifyError extends Error {
  constructor(status, reason, message) {
    super(message || `Spotify ${status} ${reason}`.trim());
    this.name = 'SpotifyError';
    this.status = status;
    this.reason = reason ?? '';
  }
}

export function createSpotify(options) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
