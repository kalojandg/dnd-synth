/**
 * Настройките в <dialog id="settings">: коя сцена → кой плейлист. Собственик: таск „settings".
 * ДОГОВОР:
 *
 *   renderSettings(dialog, { scenes, playlists, onAssign, onAddScene, onRemoveScene, onReset, onLogout, onClose })
 *     — за всяка сцена ред с етикета ѝ, <select data-testid="assign-<sceneId>"> от playlists
 *       (option value = uri, selected = scene.playlistUri, първа option „— няма —" value '')
 *       и <input data-testid="paste-<sceneId>" placeholder="…или пусни линк/URI">;
 *       change на select → onAssign(sceneId, value || null);
 *       change/paste на input → onAssign(sceneId, текстът както е — app го минава през parsePlaylistRef);
 *       ПОТРЕБИТЕЛСКА сцена (scene.custom === true) носи и бутон data-testid="remove-<sceneId>" → onRemoveScene(sceneId);
 *       под списъка форма „Нова сцена": <input data-testid="new-scene-label" placeholder="Име">,
 *       <input data-testid="new-scene-icon" placeholder="Емоджи"> и бутон data-testid="new-scene-add"
 *       → onAddScene({ label, icon }) (само ако label.trim() не е празен; после полетата се чистят);
 *       бутони data-testid="settings-reset" → onReset(), data-testid="settings-logout" → onLogout(),
 *       data-testid="settings-close" → onClose(). Идемпотентен рендер.
 *       Scene формата е тази от scenes.js: { id, label, icon, playlistUri, custom? }.
 */
export function renderSettings(dialog, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
