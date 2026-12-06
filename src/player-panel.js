/**
 * Панелите на плейъра: #devices, #now-playing, #transport. Собственик: таск „player".
 * ДОГОВОР (всяка функция е идемпотентен рендер в подадения контейнер):
 *
 *   renderDevices(container, { devices, selectedId, onSelect, onRefresh })
 *     — <select data-testid="device-select"> с option per Device (name + тип), selected = selectedId;
 *       празен списък → текст „Отвори Spotify на някое устройство" + бутон data-testid="device-refresh";
 *       change → onSelect(deviceId); refresh → onRefresh()
 *   renderNowPlaying(container, { state })
 *     — state null → „Нищо не свири"; иначе <img class="np__art"> (ако има albumArt),
 *       <strong data-testid="np-track">, <span data-testid="np-artists"> (join ', '),
 *       <progress data-testid="np-progress" max=durationMs value=progressMs>
 *   renderTransport(container, { isPlaying, volume, onPlayPause, onNext, onVolume })
 *     — бутони data-testid="play-pause" (текст ⏸ при isPlaying, ▶ иначе) и data-testid="next";
 *       <input type="range" data-testid="volume" min=0 max=100 value=volume>; input → onVolume(Number)
 *       volume null → range-ът е disabled (устройството не поддържа сила на звука, напр. iPhone)
 */
export function renderDevices(container, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}

export function renderNowPlaying(container, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}

export function renderTransport(container, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
