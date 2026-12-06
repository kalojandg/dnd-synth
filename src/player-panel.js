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
const propsByContainer = new WeakMap();

/** Закача ЕДИН делегиран listener per контейнер и тип събитие; handler-ът чете последните props. */
function bind(container, key, type, handler) {
  propsByContainer.set(container, handler.props);
  if (container.dataset[key]) return;
  container.dataset[key] = '1';
  container.addEventListener(type, (event) => handler.run(event, propsByContainer.get(container)));
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderDevices(container, props) {
  const doc = container.ownerDocument;
  const { devices, selectedId } = props;
  const nodes = [];
  if (devices.length === 0) {
    nodes.push(el(doc, 'p', 'devices__empty', 'Отвори Spotify на някое устройство'));
  } else {
    const select = el(doc, 'select', 'devices__select');
    select.dataset.testid = 'device-select';
    for (const d of devices) {
      const option = el(doc, 'option', '', `${d.name} · ${d.type}`);
      option.value = d.id;
      select.append(option);
    }
    const chosen = devices.find((d) => d.id === selectedId) ?? devices.find((d) => d.isActive);
    if (chosen) select.value = chosen.id;
    nodes.push(select);
  }
  const refresh = el(doc, 'button', 'devices__refresh', '🔄 Опресни');
  refresh.type = 'button';
  refresh.dataset.testid = 'device-refresh';
  nodes.push(refresh);
  container.replaceChildren(...nodes);
  bind(container, 'devicesBound', 'change', {
    props,
    run(event, p) {
      if (event.target.matches?.('[data-testid="device-select"]')) p.onSelect(event.target.value);
    },
  });
  bindClick(container, 'devicesClickBound', props, (target, p) => {
    if (target.closest('[data-testid="device-refresh"]')) p.onRefresh();
  });
}

function bindClick(container, key, props, fn) {
  bind(container, key, 'click', { props, run: (event, p) => fn(event.target, p) });
}

export function renderNowPlaying(container, { state }) {
  const doc = container.ownerDocument;
  if (!state || !state.track) {
    container.replaceChildren(el(doc, 'p', 'np__empty', 'Нищо не свири'));
    return;
  }
  const { track, durationMs, progressMs } = state;
  const nodes = [];
  if (track.albumArt) {
    const img = el(doc, 'img', 'np__art');
    img.src = track.albumArt;
    img.alt = '';
    nodes.push(img);
  }
  const title = el(doc, 'strong', 'np__track', track.name);
  title.dataset.testid = 'np-track';
  const artists = el(doc, 'span', 'np__artists', track.artists.join(', '));
  artists.dataset.testid = 'np-artists';
  const progress = el(doc, 'progress', 'np__progress');
  progress.dataset.testid = 'np-progress';
  progress.max = durationMs;
  progress.value = progressMs;
  nodes.push(title, artists, progress);
  container.replaceChildren(...nodes);
}

export function renderTransport(container, props) {
  const doc = container.ownerDocument;
  const playPause = el(doc, 'button', 'transport__btn', props.isPlaying ? '⏸' : '▶');
  playPause.type = 'button';
  playPause.dataset.testid = 'play-pause';
  const next = el(doc, 'button', 'transport__btn', '⏭');
  next.type = 'button';
  next.dataset.testid = 'next';
  const volume = el(doc, 'input', 'transport__volume');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.dataset.testid = 'volume';
  if (props.volume === null || props.volume === undefined) volume.disabled = true;
  else volume.value = String(props.volume);
  container.replaceChildren(playPause, next, volume);
  bindClick(container, 'transportClickBound', props, (target, p) => {
    if (target.closest('[data-testid="play-pause"]')) p.onPlayPause();
    else if (target.closest('[data-testid="next"]')) p.onNext();
  });
  bind(container, 'transportInputBound', 'input', {
    props,
    run(event, p) {
      if (event.target.matches?.('[data-testid="volume"]')) p.onVolume(Number(event.target.value));
    },
  });
}
