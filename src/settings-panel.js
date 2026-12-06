/**
 * Настройките в <dialog id="settings">: коя сцена → кой плейлист. Собственик: таск „settings".
 * ДОГОВОР:
 *
 *   renderSettings(dialog, { scenes, playlists, onAssign, onReset, onLogout, onClose })
 *     — за всяка сцена ред с етикета ѝ, <select data-testid="assign-<sceneId>"> от playlists
 *       (option value = uri, selected = scene.playlistUri, първа option „— няма —" value '')
 *       и <input data-testid="paste-<sceneId>" placeholder="…или пусни линк/URI">;
 *       change на select → onAssign(sceneId, value || null);
 *       change/paste на input → onAssign(sceneId, текстът както е — app го минава през parsePlaylistRef);
 *       бутони data-testid="settings-reset" → onReset(), data-testid="settings-logout" → onLogout(),
 *       data-testid="settings-close" → onClose(). Идемпотентен рендер.
 */
export function renderSettings(dialog, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
