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
const latest = new WeakMap();

function el(doc, tag, props = {}, testid) {
  const node = doc.createElement(tag);
  Object.assign(node, props);
  if (testid) node.setAttribute('data-testid', testid);
  return node;
}

function sceneRow(doc, scene, playlists) {
  const li = el(doc, 'li');
  li.dataset.scene = scene.id;
  const name = el(doc, 'span', { className: 'settings__name', textContent: `${scene.icon} ${scene.label}` });

  const select = el(doc, 'select', {}, `assign-${scene.id}`);
  select.dataset.scene = scene.id;
  select.append(el(doc, 'option', { value: '', textContent: '— няма —' }));
  for (const p of playlists) select.append(el(doc, 'option', { value: p.uri, textContent: p.name }));
  if (scene.playlistUri && !playlists.some((p) => p.uri === scene.playlistUri)) {
    select.append(el(doc, 'option', { value: scene.playlistUri, textContent: '(линк)' }));
  }
  select.value = scene.playlistUri || '';

  const paste = el(doc, 'input', { type: 'text', placeholder: '…или пусни линк/URI' }, `paste-${scene.id}`);
  paste.dataset.scene = scene.id;

  li.append(name, select, paste);
  if (scene.custom === true) {
    const rm = el(doc, 'button', { type: 'button', textContent: '✕', className: 'settings__remove' }, `remove-${scene.id}`);
    rm.dataset.remove = scene.id;
    rm.setAttribute('aria-label', `Премахни ${scene.label}`);
    li.append(rm);
  }
  return li;
}

export function renderSettings(dialog, props) {
  latest.set(dialog, props);
  const doc = dialog.ownerDocument;
  const { scenes, playlists } = props;

  const list = el(doc, 'ul', { className: 'settings__list' });
  list.append(...scenes.map((s) => sceneRow(doc, s, playlists)));

  const form = el(doc, 'form', { className: 'settings__new' });
  form.append(
    el(doc, 'h3', { textContent: 'Нова сцена' }),
    el(doc, 'input', { type: 'text', placeholder: 'Име', maxLength: 24 }, 'new-scene-label'),
    el(doc, 'input', { type: 'text', placeholder: 'Емоджи', maxLength: 4 }, 'new-scene-icon'),
    el(doc, 'button', { type: 'button', textContent: 'Добави сцена' }, 'new-scene-add'),
  );

  const actions = el(doc, 'div', { className: 'settings__actions' });
  actions.append(
    el(doc, 'button', { type: 'button', textContent: 'Нулирай сцените' }, 'settings-reset'),
    el(doc, 'button', { type: 'button', textContent: 'Излез от Spotify' }, 'settings-logout'),
    el(doc, 'button', { type: 'button', textContent: 'Готово' }, 'settings-close'),
  );

  dialog.replaceChildren(el(doc, 'h2', { textContent: 'Настройки' }), list, form, actions);

  if (dialog.dataset.settingsBound) return;
  dialog.dataset.settingsBound = 'true';

  dialog.addEventListener('change', (event) => {
    const target = event.target;
    const id = target.dataset && target.dataset.scene;
    if (!id) return;
    const cur = latest.get(dialog);
    if (target.tagName === 'SELECT') {
      cur.onAssign(id, target.value || null);
    } else if (target.tagName === 'INPUT') {
      const text = target.value;
      target.value = '';
      cur.onAssign(id, text);
    }
  });

  dialog.addEventListener('click', (event) => {
    const btn = event.target.closest('button');
    if (!btn || !dialog.contains(btn)) return;
    const cur = latest.get(dialog);
    if (btn.dataset.remove) return cur.onRemoveScene(btn.dataset.remove);
    switch (btn.getAttribute('data-testid')) {
      case 'settings-reset': return cur.onReset();
      case 'settings-logout': return cur.onLogout();
      case 'settings-close': return cur.onClose();
      case 'new-scene-add': {
        const labelInput = dialog.querySelector('[data-testid="new-scene-label"]');
        const iconInput = dialog.querySelector('[data-testid="new-scene-icon"]');
        const label = labelInput.value.trim();
        if (!label) return;
        const icon = iconInput.value.trim();
        labelInput.value = '';
        iconInput.value = '';
        return cur.onAddScene({ label, icon });
      }
    }
  });
}
